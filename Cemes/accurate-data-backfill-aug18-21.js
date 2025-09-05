// Accurate Data Backfill: Aug 18-21, 2025
// Clears existing data and repopulates using 15-min update methodology

import { Pool } from 'pg';

class AccurateDataBackfill {
  constructor() {
    this.pool = new Pool({ connectionString: process.env.POSTGRES_URL });
    this.userId = null;
    
    // Date range: Aug 18-21, 2025
    this.startDate = '2025-08-18';
    this.endDate = '2025-08-21';
    this.dates = this.generateDateRange(this.startDate, this.endDate);
  }

  generateDateRange(start, end) {
    const dates = [];
    const current = new Date(start);
    const endDate = new Date(end);
    
    while (current <= endDate) {
      dates.push(current.toISOString().split('T')[0]);
      current.setDate(current.getDate() + 1);
    }
    
    return dates;
  }

  async run() {
    const startTime = Date.now();
    console.log(`🚀 Starting accurate data backfill for ${this.startDate} to ${this.endDate}`);
    console.log(`📅 Processing dates: ${this.dates.join(', ')}`);
    
    try {
      // Step 1: Clear existing data
      await this.clearExistingData();
      
      // Step 2: Login to CEMES API
      await this.loginToCemes();
      
      // Step 3: Process each date
      const results = {
        totalCollections: 0,
        totalDisbursements: 0,
        totalWithdrawals: 0,
        totalSnapshots: 0,
        processedDates: []
      };
      
      for (const dateStr of this.dates) {
        console.log(`\n📊 Processing ${dateStr}...`);
        const dateResult = await this.processDate(dateStr);
        
        results.totalCollections += dateResult.collections;
        results.totalDisbursements += dateResult.disbursements;
        results.totalWithdrawals += dateResult.withdrawals;
        results.totalSnapshots += dateResult.snapshots;
        results.processedDates.push({ date: dateStr, ...dateResult });
      }
      
      const duration = (Date.now() - startTime) / 1000;
      console.log(`\n✅ Backfill completed in ${duration}s`);
      console.log(`📈 Total processed: ${results.totalCollections} collections, ${results.totalDisbursements} disbursements, ${results.totalWithdrawals} withdrawals, ${results.totalSnapshots} snapshots`);
      
      return results;
      
    } catch (error) {
      console.error('❌ Backfill failed:', error);
      throw error;
    } finally {
      await this.pool.end();
    }
  }

  async clearExistingData() {
    console.log('🧹 Clearing existing data for date range...');
    
    const tables = [
      { name: 'daily_snapshots', dateColumn: 'snapshot_date' },
      { name: 'collections', dateColumn: 'trans_time::date' },
      { name: 'disbursements', dateColumn: 'trans_time::date' },
      { name: 'withdrawals', dateColumn: 'create_date::date' }
    ];
    
    for (const table of tables) {
      const deleteQuery = `
        DELETE FROM ${table.name} 
        WHERE ${table.dateColumn} >= $1 AND ${table.dateColumn} <= $2
      `;
      
      const result = await this.pool.query(deleteQuery, [this.startDate, this.endDate]);
      console.log(`🗑️ Cleared ${result.rowCount || 0} records from ${table.name}`);
    }
  }

  async processDate(dateStr) {
    const processed = { collections: 0, disbursements: 0, withdrawals: 0, snapshots: 0 };
    
    // Fetch data from CEMES API
    const [collectionsData, disbursementsData, withdrawalsData] = await Promise.all([
      this.fetchCemesData('collections', dateStr),
      this.fetchCemesData('disbursements', dateStr),
      this.fetchCemesData('withdrawals', dateStr)
    ]);

    console.log(`📊 API returned: ${collectionsData.length} collections, ${disbursementsData.length} disbursements, ${withdrawalsData.length} withdrawals`);

    // Insert data using same methodology as 15-min update
    if (collectionsData.length > 0) {
      processed.collections = await this.upsertCollections(collectionsData);
    }
    if (disbursementsData.length > 0) {
      processed.disbursements = await this.upsertDisbursements(disbursementsData);
    }
    if (withdrawalsData.length > 0) {
      processed.withdrawals = await this.upsertWithdrawals(withdrawalsData);
    }

    // Generate snapshots if we have data
    if (processed.collections > 0 || processed.disbursements > 0 || processed.withdrawals > 0) {
      processed.snapshots = await this.updateDailySnapshots(dateStr);
    }

    return processed;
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
    } catch (error) {
      console.error('❌ CEMES login failed:', error.message);
      throw error;
    }
  }

  async fetchCemesData(type, dateStr) {
    const endpoints = {
      collections: 'CollectionsToday',
      disbursements: 'DisbursementsToday', 
      withdrawals: 'InvestorWithdrawalsDaily'
    };

    const queryParams = new URLSearchParams({
      investorId: this.userId.toString(),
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
    } catch (error) {
      console.log(`⚠️ API error for ${type} on ${dateStr}: ${error.message}`);
      return [];
    }
  }

  async upsertCollections(collections) {
    if (collections.length === 0) return 0;

    const branchMap = this.getBranchMap();
    const values = [];
    const placeholders = [];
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

  async upsertDisbursements(disbursements) {
    if (disbursements.length === 0) return 0;

    const branchMap = this.getBranchMap();
    const values = [];
    const placeholders = [];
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

  async upsertWithdrawals(withdrawals) {
    if (withdrawals.length === 0) return 0;

    const branchMap = this.getBranchMap();
    const values = [];
    const placeholders = [];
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

  async updateDailySnapshots(dateStr) {
    console.log(`📊 Updating daily snapshots for ${dateStr}...`);
    
    // Get all branches
    const branches = Array.from(this.getBranchMap().entries()).map(([name, entityUnit]) => ({name, entityUnit}));
    const snapshots = [];
    const seenKeys = new Set();
    
    for (const branch of branches) {
      const key = `${dateStr}-${branch.entityUnit}`;
      if (seenKeys.has(key)) {
        console.warn(`⚠️ Skipping duplicate entity unit ${branch.entityUnit} for ${branch.name}`);
        continue;
      }
      seenKeys.add(key);
      
      try {
        const snapshot = await this.calculateSnapshotForBranch(branch.name, branch.entityUnit, dateStr);
        if (snapshot) {
          snapshots.push(snapshot);
        }
      } catch (error) {
        console.error(`❌ Snapshot calculation failed for ${branch.name}:`, error.message);
      }
    }

    if (snapshots.length > 0) {
      await this.upsertSnapshots(snapshots);
      console.log(`✅ Updated ${snapshots.length} daily snapshots for ${dateStr}`);
      return snapshots.length;
    }
    
    return 0;
  }

  async calculateSnapshotForBranch(branchName, entityUnit, dateStr) {
    const targetDate = new Date(dateStr);
    
    // Get opening balance (yesterday's closing or admin-set)
    const openingBalance = await this.calculateDynamicOpeningBalance(branchName, entityUnit, targetDate);
    
    // Get day's transactions with detailed charges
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
      calculationMethod: 'backfill'
    };
  }

  async calculateDynamicOpeningBalance(branchName, entityUnit, targetDate) {
    try {
      const targetDateStr = targetDate.toISOString().split('T')[0];
      const previousDate = new Date(targetDate);
      previousDate.setDate(previousDate.getDate() - 1);
      const previousDateStr = previousDate.toISOString().split('T')[0];

      // Check for previous day's closing balance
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
        return closingBalance;
      }

      // Fallback to admin-set opening balance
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

  async upsertSnapshots(snapshots) {
    const values = [];
    const placeholders = [];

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

  getBranchMap() {
    // Updated mapping from CEMES API - 63 branches with unique entity units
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

// Run the backfill
async function main() {
  try {
    const backfill = new AccurateDataBackfill();
    const results = await backfill.run();
    
    console.log('\n🎉 BACKFILL COMPLETED SUCCESSFULLY');
    console.log('📋 Summary:', JSON.stringify(results, null, 2));
    
  } catch (error) {
    console.error('💥 BACKFILL FAILED:', error);
    process.exit(1);
  }
}

// Export for use as module or run directly
export { AccurateDataBackfill };

// Run if this is the main module
if (import.meta.url === `file://${process.argv[1]}`) {
  main();
}
