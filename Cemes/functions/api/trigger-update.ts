import type { EventContext } from "@cloudflare/workers-types";
import { IStorage, PostgresStorage } from '../_shared/storage.js';
import { epochMsToEATDate } from '../_shared/timezone-utils.js';

interface UpdateResult {
  success: boolean;
  processed: {
    collections: number;
    disbursements: number;
    withdrawals: number;
    snapshots: number;
  };
  message: string;
  timestamp: string;
}

class AutoUpdater {
  private pool: Pool;
  private userId: number | null = null;
  private sessionCookies: string | null = null;
  private branchMap: Map<string, number> | null = null;
  private mybranchUsername: string | null = null;
  private mybranchPassword: string | null = null;

  constructor(env: any) {
    if (!env.POSTGRES_URL) {
      throw new Error("POSTGRES_URL environment variable is required");
    }
    this.pool = new Pool({ connectionString: env.POSTGRES_URL });
    this.mybranchUsername = env.MYBRANCH_USERNAME || env.CEMES_USERNAME || null;
    this.mybranchPassword = env.MYBRANCH_PASSWORD || env.CEMES_PASSWORD || null;
  }

  async run(): Promise<UpdateResult> {
    const startTime = Date.now();
    const timestamp = new Date().toISOString();
    console.log(`🕐 [${timestamp}] API-triggered auto-update starting`);
    
    try {
      const processed = { collections: 0, disbursements: 0, withdrawals: 0, snapshots: 0 };
      
      // Update today's data
      await this.updateTodaysData(processed);
      
      // Generate snapshots if we have new data
      if (processed.collections > 0 || processed.disbursements > 0 || processed.withdrawals > 0) {
        await this.updateDailySnapshots(processed);
      }
      
      const duration = (Date.now() - startTime) / 1000;
      const message = `✅ Auto-update completed in ${duration}s. Processed: ${processed.collections} collections, ${processed.disbursements} disbursements, ${processed.withdrawals} withdrawals, ${processed.snapshots} snapshots`;
      
      console.log(message);
      return { success: true, processed, message, timestamp };
      
    } catch (error: any) {
      console.error('❌ Auto-update failed:', error);
      return { 
        success: false, 
        processed: { collections: 0, disbursements: 0, withdrawals: 0, snapshots: 0 },
        message: `Failed: ${error.message}`,
        timestamp
      };
    } finally {
      await this.pool.end();
    }
  }

  async updateTodaysData(processed: any) {
    const today = new Date().toISOString().split('T')[0];
    console.log(`📅 Fetching data for ${today}...`);
    
    // Ensure branch map is ready for upserts
    await this.ensureBranchMap();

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
    if (!this.sessionCookies) {
      await this.loginToMyBranch();
    }

    const endpoints = {
      collections: 'collections-today',
      disbursements: 'disbursements-today', 
      withdrawals: 'withdrawals-daily'
    };

    try {
      const response = await fetch(`https://mybranch.cemesportal.com/api/cemes/${endpoints[type]}`, {
        method: 'GET',
        headers: {
          'Accept': 'application/json',
          'Content-Type': 'application/json',
          ...(this.sessionCookies && { 'Cookie': this.sessionCookies }),
        },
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

  async loginToMyBranch() {
    console.log('🔐 Logging into MyBranch Portal...');
    try {
      const response = await fetch('https://mybranch.cemesportal.com/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: JSON.stringify({ username: this.mybranchUsername, password: this.mybranchPassword }),
      });

      const data = await response.json();
      if (data.success) {
        this.userId = data.user.id;
        
        // Extract session cookies from response headers
        const setCookieHeaders = response.headers.get('set-cookie');
        if (setCookieHeaders) {
          // Parse cookies (simplified version)
          this.sessionCookies = setCookieHeaders.split(';')[0];
        }
        
        console.log(`✅ MyBranch login successful, userId: ${this.userId}`);
        return;
      }
      throw new Error(`Login failed: ${data.message || 'Unknown error'}`);
    } catch (error: any) {
      console.error('❌ MyBranch login failed:', error.message);
      throw error;
    }
  }

  async upsertCollections(collections: any[]): Promise<number> {
    if (collections.length === 0) return 0;
    const branchMap = this.branchMap || new Map();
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
        trx.id || `collection_${entityUnit}_${trx.transAmount}_${new Date(trx.transTime).getTime()}_${trx.loanId || 'no_loan'}_${validCount}`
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
    const branchMap = this.branchMap || new Map();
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
        trx.id || `disbursement_${entityUnit}_${trx.disbursedAmount || trx.transAmount}_${new Date(trx.transTime).getTime()}_${trx.loanId || 'no_loan'}_${validCount}`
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
    const branchMap = this.branchMap || new Map();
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
        trx.id || `withdrawal_${entityUnit}_${trx.amount}_${new Date(trx.transTime || trx.createdAt || trx.createDate).getTime()}_${trx.investorId || 'no_investor'}_${validCount}`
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
    // Fetch branches dynamically with fallback to cached map
    let branches: Array<{name: string, entityUnit: number}> = [];
    await this.ensureBranchMap();
    try {
      const branchesResp = await fetch('https://mybranch.cemesportal.com/api/branches/cemes-branches');
      if (branchesResp.ok) {
        const branchesData = await branchesResp.json();
        branches = (branchesData.branches || []).map((b: any) => ({ name: b.name, entityUnit: b.entityUnit }));
        console.log(`🏢 Fetched ${branches.length} branches from API`);
      } else {
        console.warn('⚠️ API fetch failed, using fallback branch map');
        branches = Array.from((this.branchMap || new Map()).entries()).map(([name, entityUnit]) => ({ name, entityUnit }));
      }
    } catch (error) {
      console.error('❌ Error fetching branches from API:', error);
      branches = Array.from((this.branchMap || new Map()).entries()).map(([name, entityUnit]) => ({ name, entityUnit }));
    }

    const snapshots: any[] = [];
    const seenKeys = new Set();
    
    for (const branch of branches) {
      const key = `${today}-${branch.entityUnit}`;
      if (seenKeys.has(key)) continue;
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
    // Opening balance (previous day's closing or admin-set)
    const openingBalance = await this.calculateDynamicOpeningBalance(branchName, entityUnit, targetDate);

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
      calculationMethod: 'api-trigger'
    };
  }

  async calculateDynamicOpeningBalance(branchName: string, entityUnit: number, targetDate: Date): Promise<number> {
    try {
      const targetDateStr = targetDate.toISOString().split('T')[0];
      const previousDate = new Date(targetDate);
      previousDate.setDate(previousDate.getDate() - 1);
      const previousDateStr = previousDate.toISOString().split('T')[0];

      // Prefer previous day's closing balance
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
        return parseFloat(snapshotResult.rows[0].closing_balance);
      }

      // Fallback to latest admin-set opening balance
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
        return 0;
      }

      return parseFloat(result.rows[0].amount);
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

    await this.pool.query(query, values);
  }

  private async ensureBranchMap(): Promise<void> {
    if (this.branchMap) return;
    // Try live endpoint first
    try {
      const resp = await fetch('https://mybranch.cemesportal.com/api/branches/cemes-branches');
      if (resp.ok) {
        const data = await resp.json();
        const pairs = (data.branches || []).map((b: any) => [b.name, b.entityUnit] as [string, number]);
        this.branchMap = new Map(pairs);
        return;
      }
    } catch (e) {
      console.warn('⚠️ Unable to fetch branch map from API, falling back to embedded map');
    }

    // Fallback minimal map (should rarely be used)
    const fallback: Record<string, number> = { "MAKINDU": 34, "TALA": 39, "KAJIADO": 28 };
    this.branchMap = new Map(Object.entries(fallback));
  }
}

export async function onRequestPost({ request, env }: EventContext<any, any, any>): Promise<Response> {
  try {
    // Optional: Add basic auth/security check here
    const authHeader = request.headers.get('Authorization');
    // if (!authHeader || authHeader !== 'Bearer your-secret-token') {
    //   return new Response('Unauthorized', { status: 401 });
    // }

    const updater = new AutoUpdater(env);
    const result = await updater.run();
    
    return new Response(JSON.stringify(result), {
      headers: { 
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*'
      },
      status: result.success ? 200 : 500
    });
    
  } catch (error: any) {
    console.error('❌ Trigger update failed:', error);
    return new Response(JSON.stringify({ 
      success: false, 
      message: error.message,
      timestamp: new Date().toISOString()
    }), {
      headers: { 
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*'
      },
      status: 500
    });
  }
}

// Also handle GET for testing
export async function onRequestGet({ request, env }: EventContext<any, any, any>): Promise<Response> {
  return onRequestPost({ request, env } as any);
}