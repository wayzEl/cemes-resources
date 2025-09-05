// Cloudflare Worker Cron Trigger for Auto-Updates
// This will run every 15 minutes automatically on Cloudflare

import { Pool } from 'pg';
import { validateForInsertion } from "../_shared/validation";

interface ScheduledEvent {
  cron: string;
  scheduledTime: number;
}

interface Environment {
  POSTGRES_URL: string;
}

class CloudflareAutoUpdater {
  private pool: Pool;
  private userId: number | null = null;

  constructor(env: Environment) {
    this.pool = new Pool({ connectionString: env.POSTGRES_URL });
  }

  async run(): Promise<{ success: boolean; processed: any; message: string }> {
    const startTime = Date.now();
    console.log(`🕐 [${new Date().toISOString()}] Cloudflare auto-update starting`);
    
    try {
      const processed = { collections: 0, disbursements: 0, withdrawals: 0, snapshots: 0 };
      
      // Update today's data
      await this.updateTodaysData(processed);
      
      // Generate snapshots if we have new data
      if (processed.collections > 0 || processed.disbursements > 0 || processed.withdrawals > 0) {
        await this.updateDailySnapshots(processed);
      }
      
      const duration = (Date.now() - startTime) / 1000;
      const message = `✅ Cloudflare auto-update completed in ${duration}s. Processed: ${processed.collections} collections, ${processed.disbursements} disbursements, ${processed.withdrawals} withdrawals, ${processed.snapshots} snapshots`;
      
      console.log(message);
      return { success: true, processed, message };
      
    } catch (error: any) {
      console.error('❌ Cloudflare auto-update failed:', error);
      return { 
        success: false, 
        processed: { collections: 0, disbursements: 0, withdrawals: 0, snapshots: 0 },
        message: `Failed: ${error.message}` 
      };
    } finally {
      await this.pool.end();
    }
  }

  async updateTodaysData(processed: any) {
    const today = new Date().toISOString().split('T')[0];
    console.log(`📅 Fetching data for ${today}...`);
    
    const [collectionsData, disbursementsData, withdrawalsData] = await Promise.all([
      this.fetchCemesData('collections', today),
      this.fetchCemesData('disbursements', today),
      this.fetchCemesData('withdrawals', today)
    ]);

    console.log(`📊 API returned: ${collectionsData.length} collections, ${disbursementsData.length} disbursements, ${withdrawalsData.length} withdrawals`);

    if (collectionsData.length > 0) {
      processed.collections = await this.upsertCollections(collectionsData);
    }
    if (disbursementsData.length > 0) {
      processed.disbursements = await this.upsertDisbursements(disbursementsData);
    }
    if (withdrawalsData.length > 0) {
      processed.withdrawals = await this.upsertWithdrawals(withdrawalsData);
    }
  }

  async fetchCemesData(type: string, dateStr: string): Promise<any[]> {
    if (!this.userId) {
      await this.loginToCemes();
    }

    const endpoints = {
      collections: 'CollectionsToday',
      disbursements: 'DisbursementsToday', 
      withdrawals: 'InvestorWithdrawalsDaily'
    };

    const queryParams = new URLSearchParams({
      investorId: this.userId!.toString(),
      startDate: dateStr,
      endDate: dateStr
    });

    try {
      const response = await fetch(`https://api.cemesportal.com/api/Franchise/${endpoints[type]}?${queryParams}`, {
        method: 'POST',
        headers: {
          'Accept': '*/*',
          'Content-Type': 'application/json',
        },
        body: '',
        signal: AbortSignal.timeout(30000),
      });

      if (!response.ok) {
        console.log(`⚠️ API returned ${response.status} for ${type} on ${dateStr}`);
        return [];
      }

      const data = await response.json();
      return Array.isArray(data) ? data : [];
    } catch (error: any) {
      console.log(`⚠️ API error for ${type} on ${dateStr}: ${error.message}`);
      return [];
    }
  }

  async loginToCemes() {
    console.log('🔐 Logging into CEMES API...');
    try {
      const response = await fetch('https://api.cemesportal.com/api/Franchise/User/Login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: JSON.stringify({ username: "TestInvestor", password: "@Cemes2030." }),
      });

      const data = await response.json();
      if (data.statusCode === 200) {
        this.userId = data.userDataViewModel.userId;
        console.log(`✅ Login successful, userId: ${this.userId}`);
        return;
      }
      throw new Error(`Login failed: ${data.message}`);
    } catch (error: any) {
      console.error('❌ CEMES login failed:', error.message);
      throw error;
    }
  }

  async upsertCollections(collections: any[]): Promise<number> {
    if (collections.length === 0) return 0;

    const branchMap = this.getBranchMap();
    const values: any[] = [];
    const placeholders: string[] = [];
    let validCount = 0;

    collections.forEach((trx) => {
      const entityUnit = branchMap.get(trx.branchName);
      if (!entityUnit) return;

      const baseIndex = validCount * 8;
      placeholders.push(`($${baseIndex + 1}, $${baseIndex + 2}, $${baseIndex + 3}, $${baseIndex + 4}, $${baseIndex + 5}, $${baseIndex + 6}, $${baseIndex + 7}, $${baseIndex + 8})`);
      
      values.push(
        entityUnit,
        trx.ro || null,
        trx.branchName,
        trx.transAmount || 0,
        new Date(trx.transTime || new Date()),
        trx.loanId || null,
        new Date(),
        trx.id || `collection_${entityUnit}_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`
      );
      validCount++;
    });

    if (values.length === 0) return 0;

    const query = `
      INSERT INTO collections (entity_unit, ro, branch_name, trans_amount, trans_time, loan_id, date_stored, api_sync_id)
      VALUES ${placeholders.join(', ')}
      ON CONFLICT (api_sync_id) DO UPDATE SET
        trans_amount = EXCLUDED.trans_amount,
        trans_time = EXCLUDED.trans_time,
        date_stored = EXCLUDED.date_stored
      RETURNING api_sync_id
    `;

    const result = await this.pool.query(query, values);
    console.log(`✅ Upserted ${result.rowCount} collections`);
    return result.rowCount || 0;
  }

  async upsertDisbursements(disbursements: any[]): Promise<number> {
    if (disbursements.length === 0) return 0;

    const branchMap = this.getBranchMap();
    const values: any[] = [];
    const placeholders: string[] = [];
    let validCount = 0;

    disbursements.forEach((trx) => {
      const entityUnit = branchMap.get(trx.branchName);
      if (!entityUnit) return;

      const baseIndex = validCount * 10;
      placeholders.push(`($${baseIndex + 1}, $${baseIndex + 2}, $${baseIndex + 3}, $${baseIndex + 4}, $${baseIndex + 5}, $${baseIndex + 6}, $${baseIndex + 7}, $${baseIndex + 8}, $${baseIndex + 9}, $${baseIndex + 10})`);
      
      values.push(
        entityUnit,
        trx.ro || null,
        trx.branchName,
        trx.transAmount || 0,
        new Date(trx.transTime || new Date()),
        trx.loanId || null,
        trx.disbursedAmount || trx.transAmount || 0,
        trx.mpesaCharges || 0,
        new Date(),
        trx.id || `disbursement_${entityUnit}_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`
      );
      validCount++;
    });

    if (values.length === 0) return 0;

    const query = `
      INSERT INTO disbursements (entity_unit, ro, branch_name, trans_amount, trans_time, loan_id, disbursed_amount, mpesa_charges, date_stored, api_sync_id)
      VALUES ${placeholders.join(', ')}
      ON CONFLICT (api_sync_id) DO UPDATE SET
        trans_amount = EXCLUDED.trans_amount,
        disbursed_amount = EXCLUDED.disbursed_amount,
        trans_time = EXCLUDED.trans_time,
        date_stored = EXCLUDED.date_stored
      RETURNING api_sync_id
    `;

    const result = await this.pool.query(query, values);
    console.log(`✅ Upserted ${result.rowCount} disbursements`);
    return result.rowCount || 0;
  }

  async upsertWithdrawals(withdrawals: any[]): Promise<number> {
    if (withdrawals.length === 0) return 0;

    const branchMap = this.getBranchMap();
    const values: any[] = [];
    const placeholders: string[] = [];
    let validCount = 0;

    withdrawals.forEach((trx) => {
      const entityUnit = branchMap.get(trx.branchName);
      if (!entityUnit) return;

      const baseIndex = validCount * 8;
      placeholders.push(`($${baseIndex + 1}, $${baseIndex + 2}, $${baseIndex + 3}, $${baseIndex + 4}, $${baseIndex + 5}, $${baseIndex + 6}, $${baseIndex + 7}, $${baseIndex + 8})`);
      
      values.push(
        entityUnit,
        trx.branchName,
        trx.investorId || 33906,
        trx.amount || 0,
        trx.mpesaCharges || 0,
        new Date(trx.transTime || trx.createdAt || trx.createDate || new Date()),
        new Date(),
        trx.id || `withdrawal_${entityUnit}_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`
      );
      validCount++;
    });

    if (values.length === 0) return 0;

    const query = `
      INSERT INTO withdrawals (entity_unit, branch_name, investor_id, amount, mpesa_charges, create_date, date_stored, api_sync_id)
      VALUES ${placeholders.join(', ')}
      ON CONFLICT (api_sync_id) DO UPDATE SET
        amount = EXCLUDED.amount,
        mpesa_charges = EXCLUDED.mpesa_charges,
        create_date = EXCLUDED.create_date,
        date_stored = EXCLUDED.date_stored
      RETURNING api_sync_id
    `;

    const result = await this.pool.query(query, values);
    console.log(`✅ Upserted ${result.rowCount} withdrawals`);
    return result.rowCount || 0;
  }

  async updateDailySnapshots(processed: any) {
    console.log('📊 Updating daily snapshots...');
    
    const today = new Date().toISOString().split('T')[0];
    
    // Get live branches from API instead of hardcoded map
    let branches: Array<{name: string, entityUnit: number}> = [];
    try {
      const branchesResp = await fetch('https://mybranch.cemesportal.com/api/branches/cemes-branches');
      if (branchesResp.ok) {
        const branchesData = await branchesResp.json();
        branches = branchesData.branches || [];
        console.log(`🏢 Fetched ${branches.length} branches from API`);
      } else {
        console.warn('⚠️ API fetch failed, using fallback branch map');
        branches = Array.from(this.getBranchMap().entries()).map(([name, entityUnit]) => ({name, entityUnit}));
      }
    } catch (error) {
      console.error('❌ Error fetching branches from API:', error);
      branches = Array.from(this.getBranchMap().entries()).map(([name, entityUnit]) => ({name, entityUnit}));
    }
    
    const snapshots: any[] = [];
    const seenKeys = new Set();
    
    for (const branch of branches) {
      const key = `${today}-${branch.entityUnit}`;
      if (seenKeys.has(key)) {
        console.warn(`⚠️ Skipping duplicate entity unit ${branch.entityUnit} for ${branch.name}`);
        continue;
      }
      seenKeys.add(key);
      
      try {
        const snapshot = await this.calculateSnapshotForBranch(branch.name, branch.entityUnit, today);
        if (snapshot) {
          // Apply validation and corrections before insertion
          const validatedSnapshot = validateForInsertion(snapshot);
          snapshots.push(validatedSnapshot);
        }
      } catch (validationError) {
        console.error(`❌ Validation failed for ${branch.name}:`, (validationError as Error).message);
        // Skip this snapshot rather than fail entire batch
      }
    }

    if (snapshots.length > 0) {
      await this.upsertSnapshots(snapshots);
      processed.snapshots = snapshots.length;
      console.log(`✅ Updated ${snapshots.length} daily snapshots with validation`);
    }
  }

  async calculateSnapshotForBranch(branchName: string, entityUnit: number, dateStr: string) {
    const targetDate = new Date(dateStr);
    
    // Get opening balance (yesterday's closing or admin-set)
    const openingBalance = await this.calculateDynamicOpeningBalance(branchName, entityUnit, targetDate);
    
    console.log(`📊 Calculating snapshot for ${branchName} on ${dateStr} with opening balance: ${openingBalance}`);
    
    // Get today's transactions with detailed charges
    const [collectionsResult, disbursementsResult, withdrawalsResult] = await Promise.all([
      this.pool.query(`SELECT COALESCE(SUM(trans_amount), 0) as total FROM collections WHERE branch_name = $1 AND trans_time::date = $2`, [branchName, dateStr]),
      this.pool.query(`SELECT COALESCE(SUM(disbursed_amount), 0) as disbursed, COALESCE(SUM(mpesa_charges), 0) as charges FROM disbursements WHERE branch_name = $1 AND trans_time::date = $2`, [branchName, dateStr]),
      this.pool.query(`SELECT COALESCE(SUM(amount), 0) as total, COALESCE(SUM(mpesa_charges), 0) as charges FROM withdrawals WHERE branch_name = $1 AND create_date::date = $2`, [branchName, dateStr])
    ]);

    const collections = parseFloat(collectionsResult.rows[0]?.total || '0');
    const disbursements = parseFloat(disbursementsResult.rows[0]?.disbursed || '0');
    const disbursementCharges = parseFloat(disbursementsResult.rows[0]?.charges || '0');
    const withdrawals = parseFloat(withdrawalsResult.rows[0]?.total || '0');
    const withdrawalCharges = parseFloat(withdrawalsResult.rows[0]?.charges || '0');
    const transactionCharges = disbursementCharges + withdrawalCharges;
    
    const netCashFlow = collections - disbursements - withdrawals - transactionCharges;
    const closingBalance = openingBalance + netCashFlow;
    
    console.log(`✅ ${branchName} ${dateStr}: Opening ${openingBalance} + Net ${netCashFlow} = Closing ${closingBalance}`);
    
    return {
      branchName,
      entityUnit,
      snapshotDate: dateStr,
      openingBalance,
      collections,
      disbursements,
      withdrawals,
      transactionCharges,
      netCashFlow,
      closingBalance,
      calculationMethod: 'auto'
    };
  }

  async calculateDynamicOpeningBalance(branchName: string, entityUnit: number, targetDate: Date): Promise<number> {
    try {
      const targetDateStr = targetDate.toISOString().split('T')[0];
      const previousDate = new Date(targetDate);
      previousDate.setDate(previousDate.getDate() - 1);
      const previousDateStr = previousDate.toISOString().split('T')[0];

      // First, check if we have a closing balance from the previous day
      const snapshotResult = await this.pool.query(`
        SELECT closing_balance, snapshot_date
        FROM daily_snapshots 
        WHERE branch_name = $1 
          AND entity_unit = $2
          AND snapshot_date = $3
        ORDER BY created_at DESC
        LIMIT 1
      `, [branchName, entityUnit, previousDateStr]);

      if (snapshotResult.rows.length > 0 && snapshotResult.rows[0].closing_balance != null) {
        const closingBalance = parseFloat(snapshotResult.rows[0].closing_balance);
        console.log(`🔗 Using previous day's closing balance for ${branchName}: ${closingBalance} from ${previousDateStr}`);
        return closingBalance;
      }

      // If no previous snapshot, find the most recent opening balance set by admin
      const result = await this.pool.query(`
        SELECT amount, effective_date
        FROM opening_balances 
        WHERE branch_name = $1 
          AND entity_unit = $2
          AND effective_date <= $3
        ORDER BY effective_date DESC, created_at DESC
        LIMIT 1
      `, [branchName, entityUnit, targetDateStr]);

      if (result.rows.length === 0) {
        console.log(`⚠️ No opening balance found for ${branchName} entity ${entityUnit} on ${targetDate.toISOString()}`);
        return 0;
      }

      const amount = parseFloat(result.rows[0].amount);
      console.log(`📋 Using admin-set opening balance for ${branchName}: ${amount}`);
      return amount;
    } catch (error) {
      console.error('❌ Error calculating dynamic opening balance:', error);
      return 0;
    }
  }

  async upsertSnapshots(snapshots: any[]) {
    const values: any[] = [];
    const placeholders: string[] = [];

    snapshots.forEach((snapshot, i) => {
      const baseIndex = i * 10;
      placeholders.push(`($${baseIndex + 1}, $${baseIndex + 2}, $${baseIndex + 3}, $${baseIndex + 4}, $${baseIndex + 5}, $${baseIndex + 6}, $${baseIndex + 7}, $${baseIndex + 8}, $${baseIndex + 9}, $${baseIndex + 10})`);
      
      values.push(
        snapshot.branchName,
        snapshot.entityUnit,
        snapshot.snapshotDate,
        snapshot.openingBalance || 0,
        snapshot.collections,
        snapshot.disbursements,
        snapshot.withdrawals,
        snapshot.transactionCharges || 0,
        snapshot.netCashFlow,
        snapshot.closingBalance
      );
    });

    const query = `
      INSERT INTO daily_snapshots (
        branch_name, entity_unit, snapshot_date, 
        opening_balance, collections, disbursements, withdrawals, 
        transaction_charges, net_cash_flow, closing_balance
      )
      VALUES ${placeholders.join(', ')}
      ON CONFLICT (snapshot_date, entity_unit) DO UPDATE SET
        opening_balance = EXCLUDED.opening_balance,
        collections = EXCLUDED.collections,
        disbursements = EXCLUDED.disbursements,
        withdrawals = EXCLUDED.withdrawals,
        transaction_charges = EXCLUDED.transaction_charges,
        net_cash_flow = EXCLUDED.net_cash_flow,
        closing_balance = EXCLUDED.closing_balance,
        created_at = CURRENT_TIMESTAMP
    `;

    console.log(`💾 Upserting ${snapshots.length} snapshots with enhanced data`);
    await this.pool.query(query, values);
  }

  getBranchMap(): Map<string, number> {
    // Updated mapping from CEMES API - 65 branches with unique entity units
    const entityUnitMap = {
      "BISIL": 43, "BONDO": 189, "BUNGOMA": 153, "CHAKA": 181, "CHUKA": 89,
      "ELDAMA RAVINE": 70, "ENGINEER": 170, "GILGIL": 58, "HOMABAY": 182, "ISIBANIA": 173,
      "KABARNET": 85, "KACHIBORA": 90, "KAGIO": 110, "KAJIADO": 28, "KAKAMEGA": 119,
      "KAPENGURIA": 103, "KAPSABET": 101, "KARATINA": 166, "KASARANI": 162, "KEHANCHA": 174,
      "KENOL": 151, "KIAMBU": 187, "KILGORIS": 196, "KIMILILI": 117, "KISII": 168,
      "KISUMU": 160, "KITALE": 75, "KWALE": 52, "LIMURU": 183, "LITEIN": 86,
      "LOITOKTOK": 50, "LUANDA": 152, "MAKINDU": 34, "MALABA": 154, "MARIGAT": 172,
      "MAU NAROK": 192, "MBALE": 165, "MIGORI": 164, "MLOLONGO": 24, "MOLO": 67,
      "MUMIAS": 169, "MURANGA": 167, "MWEA": 88, "MWINGI": 79, "Maralal": 177,
      "NAIVASHA": 57, "NAKURU": 96, "NANDI HILLS": 84, "NJORO": 68, "NYAHURURU": 66,
      "NYERI": 157, "Ngong": 116, "OTHAYA": 126, "OYUGIS": 190, "RONGO": 186,
      "RUAI": 112, "RUIRU": 72, "RUNYENJES": 100, "SIAYA": 188, "SOTIK": 150,
      "SUBUKIA": 92, "TALA": 39, "THIKA": 56, "Ugunja": 180, "WEBUYE": 158
    };

    return new Map(Object.entries(entityUnitMap));
  }
}

// Cloudflare Worker scheduled handler
export default {
  async scheduled(event: ScheduledEvent, env: Environment, ctx: ExecutionContext): Promise<void> {
    // This runs on the cron schedule defined in wrangler.toml
    console.log(`🔔 Scheduled trigger: ${event.cron} at ${new Date(event.scheduledTime).toISOString()}`);
    
    const updater = new CloudflareAutoUpdater(env);
    const result = await updater.run();
    
    if (!result.success) {
      console.error('❌ Scheduled update failed:', result.message);
      // You could send alerts here (email, Slack, etc.)
    }
    
    // The worker automatically terminates, no cleanup needed
  },

  // Optional: Add HTTP handler to manually trigger updates
  async fetch(request: Request, env: Environment): Promise<Response> {
    if (request.method === 'POST' && new URL(request.url).pathname === '/trigger-update') {
      const updater = new CloudflareAutoUpdater(env);
      const result = await updater.run();
      
      return new Response(JSON.stringify(result), {
        headers: { 'Content-Type': 'application/json' },
        status: result.success ? 200 : 500
      });
    }
    
    return new Response('CEMES Auto-Updater Worker', { status: 200 });
  }
};