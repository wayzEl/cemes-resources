#!/usr/bin/env node

import { Pool } from 'pg';
import fetch from 'node-fetch';
import { promises as fs } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const NEON_DATABASE_URL = "postgresql://neondb_owner:npg_o1OFW4VCmcrj@ep-cool-dust-abcqa7rx-pooler.eu-west-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require";
const TIMESTAMP_FILE = path.join(__dirname, '.last_update_timestamp');

class AutoUpdater {
  constructor() {
    this.pool = new Pool({ connectionString: NEON_DATABASE_URL });
    this.processed = { collections: 0, disbursements: 0, withdrawals: 0, snapshots: 0 };
    this.branchMap = null;
    this.userId = null;
  }

  async run() {
    const startTime = new Date();
    console.log(`\n🕐 [${startTime.toISOString()}] Starting auto-update cycle`);
    
    try {
      // Get last update timestamp
      const lastUpdate = await this.getLastUpdateTimestamp();
      console.log(`📅 Last update: ${lastUpdate ? lastUpdate.toISOString() : 'Never'}`);
      
      // Determine update period (last update to now, or last 24 hours if first run)
      const updateFrom = lastUpdate || new Date(Date.now() - 24 * 60 * 60 * 1000); // 24 hours ago if no timestamp
      const updateTo = new Date();
      
      console.log(`🔄 Updating from ${updateFrom.toISOString()} to ${updateTo.toISOString()}`);
      
      // Update data for today
      await this.updateRecentData(updateFrom, updateTo);
      
      // Generate snapshots for today if we have new data
      if (this.processed.collections > 0 || this.processed.disbursements > 0 || this.processed.withdrawals > 0) {
        await this.updateDailySnapshots();
      }
      
      // Save new timestamp
      await this.saveLastUpdateTimestamp(updateTo);
      
      const duration = (new Date() - startTime) / 1000;
      console.log(`✅ Auto-update completed in ${duration}s`);
      console.log(`📊 Processed: ${this.processed.collections} collections, ${this.processed.disbursements} disbursements, ${this.processed.withdrawals} withdrawals, ${this.processed.snapshots} snapshots`);
      
    } catch (error) {
      console.error('❌ Auto-update failed:', error);
      throw error;
    } finally {
      await this.cleanup();
    }
  }

  async getLastUpdateTimestamp() {
    try {
      const data = await fs.readFile(TIMESTAMP_FILE, 'utf8');
      return new Date(data.trim());
    } catch (error) {
      // File doesn't exist or is invalid
      return null;
    }
  }

  async saveLastUpdateTimestamp(timestamp) {
    await fs.writeFile(TIMESTAMP_FILE, timestamp.toISOString());
  }

  async updateRecentData(fromDate, toDate) {
    // We'll focus on today's data since CEMES API typically returns current day data
    const today = new Date().toISOString().split('T')[0];
    
    console.log(`📅 Fetching data for ${today}...`);
    
    const [collectionsData, disbursementsData, withdrawalsData] = await Promise.all([
      this.fetchCemesData('collections', today),
      this.fetchCemesData('disbursements', today),
      this.fetchCemesData('withdrawals', today)
    ]);

    console.log(`📊 API returned: ${collectionsData.length} collections, ${disbursementsData.length} disbursements, ${withdrawalsData.length} withdrawals`);

    // Insert new data (using ON CONFLICT to avoid duplicates)
    if (collectionsData.length > 0) {
      const inserted = await this.upsertCollections(collectionsData, today);
      this.processed.collections = inserted;
    }

    if (disbursementsData.length > 0) {
      const inserted = await this.upsertDisbursements(disbursementsData, today);
      this.processed.disbursements = inserted;
    }

    if (withdrawalsData.length > 0) {
      const inserted = await this.upsertWithdrawals(withdrawalsData, today);
      this.processed.withdrawals = inserted;
    }
  }

  async fetchCemesData(type, dateStr) {
    // First login to get userId if not already logged in
    if (!this.userId) {
      await this.loginToCemes();
    }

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
        console.log(`    ⚠️  API returned ${response.status} for ${type} on ${dateStr}`);
        return [];
      }

      const data = await response.json();
      return Array.isArray(data) ? data : [];
    } catch (error) {
      console.log(`    ⚠️  API error for ${type} on ${dateStr}: ${error.message}`);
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
    } catch (error) {
      console.error('❌ CEMES login failed:', error.message);
      throw error;
    }
  }

  async upsertCollections(collections, dateStr) {
    if (collections.length === 0) return 0;

    const branchMap = await this.getBranchMap();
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
    console.log(`    ✅ Upserted ${result.rowCount} collections`);
    return result.rowCount;
  }

  async upsertDisbursements(disbursements, dateStr) {
    if (disbursements.length === 0) return 0;

    const branchMap = await this.getBranchMap();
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
    console.log(`    ✅ Upserted ${result.rowCount} disbursements`);
    return result.rowCount;
  }

  async upsertWithdrawals(withdrawals, dateStr) {
    if (withdrawals.length === 0) return 0;

    const branchMap = await this.getBranchMap();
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
    console.log(`    ✅ Upserted ${result.rowCount} withdrawals`);
    return result.rowCount;
  }

  async updateDailySnapshots() {
    console.log('📊 Updating daily snapshots...');
    
    const today = new Date().toISOString().split('T')[0];
    const branchMap = await this.getBranchMap();
    const snapshots = [];
    const seenKeys = new Set();
    
    for (const [branchName, entityUnit] of branchMap) {
      const key = `${today}-${entityUnit}`;
      if (seenKeys.has(key)) {
        continue; // Skip duplicate entity units for same date
      }
      seenKeys.add(key);
      
      const snapshot = await this.calculateSnapshotForBranch(branchName, entityUnit, today);
      if (snapshot) {
        snapshots.push(snapshot);
      }
    }

    if (snapshots.length > 0) {
      await this.upsertSnapshots(snapshots);
      this.processed.snapshots = snapshots.length;
      console.log(`✅ Updated ${snapshots.length} daily snapshots`);
    }
  }

  async calculateSnapshotForBranch(branchName, entityUnit, dateStr) {
    const collectionsQuery = `
      SELECT COALESCE(SUM(trans_amount), 0) as total
      FROM collections 
      WHERE branch_name = $1 AND trans_time::date = $2
    `;
    
    const disbursementsQuery = `
      SELECT COALESCE(SUM(disbursed_amount), 0) as total
      FROM disbursements 
      WHERE branch_name = $1 AND trans_time::date = $2
    `;
    
    const withdrawalsQuery = `
      SELECT COALESCE(SUM(amount), 0) as total
      FROM withdrawals 
      WHERE branch_name = $1 AND create_date::date = $2
    `;

    const [collectionsResult, disbursementsResult, withdrawalsResult] = await Promise.all([
      this.pool.query(collectionsQuery, [branchName, dateStr]),
      this.pool.query(disbursementsQuery, [branchName, dateStr]),
      this.pool.query(withdrawalsQuery, [branchName, dateStr])
    ]);

    const collections = parseFloat(collectionsResult.rows[0]?.total || 0);
    const disbursements = parseFloat(disbursementsResult.rows[0]?.total || 0);
    const withdrawals = parseFloat(withdrawalsResult.rows[0]?.total || 0);

    // Always create/update snapshot for today (even if zero activity)
    const netCashFlow = collections - disbursements - withdrawals;
    
    return {
      branchName,
      entityUnit,
      snapshotDate: dateStr,
      collections,
      disbursements,
      withdrawals,
      netCashFlow,
      closingBalance: netCashFlow
    };
  }

  async upsertSnapshots(snapshots) {
    const values = [];
    const placeholders = [];

    snapshots.forEach((snapshot, i) => {
      const baseIndex = i * 8;
      placeholders.push(`($${baseIndex + 1}, $${baseIndex + 2}, $${baseIndex + 3}, $${baseIndex + 4}, $${baseIndex + 5}, $${baseIndex + 6}, $${baseIndex + 7}, $${baseIndex + 8})`);
      
      values.push(
        snapshot.branchName,
        snapshot.entityUnit,
        snapshot.snapshotDate,
        snapshot.collections,
        snapshot.disbursements,
        snapshot.withdrawals,
        snapshot.netCashFlow,
        snapshot.closingBalance
      );
    });

    const query = `
      INSERT INTO daily_snapshots (branch_name, entity_unit, snapshot_date, collections, disbursements, withdrawals, net_cash_flow, closing_balance)
      VALUES ${placeholders.join(', ')}
      ON CONFLICT (snapshot_date, entity_unit) DO UPDATE SET
        collections = EXCLUDED.collections,
        disbursements = EXCLUDED.disbursements,
        withdrawals = EXCLUDED.withdrawals,
        net_cash_flow = EXCLUDED.net_cash_flow,
        closing_balance = EXCLUDED.closing_balance,
        created_at = CURRENT_TIMESTAMP
    `;

    await this.pool.query(query, values);
  }

  async getBranchMap() {
    if (this.branchMap) return this.branchMap;

    const entityUnitMap = {
      "KAJIADO": 28, "KWALE": 52, "KAKAMEGA": 119, "MALABA": 154, "KISII": 168,
      "NAKURU": 49, "KITALE": 75, "THIKA": 101,       "NAIVASHA": 57, "GILGIL": 67,
      "NYAHURURU": 123, "MOLO": 87, "NJORO": 121, "ELDAMA RAVINE": 63, "RUIRU": 147,
      "MWINGI": 79, "NANDI HILLS": 91, "KABARNET": 73, "LITEIN": 86, "MWEA": 93,
      "CHUKA": 59, "KACHIBORA": 71, "SUBUKIA": 149, "RUNYENJES": 145, "KAPSABET": 74,
      "KAPENGURIA": 103, "KAGIO": 72, "RUAI": 146, "Ngong": 122, "KIMILILI": 117,
      "KENOL": 151, "LUANDA": 81, "BUNGOMA": 57, "NYERI": 125, "WEBUYE": 167,
      "KISUMU": 160, "KASARANI": 162, "MIGORI": 86, "MBALE": 83, "KARATINA": 74,
      "MURANGA": 167, "MUMIAS": 90, "ENGINEER": 64, "MARIGAT": 82, "OYUGIS": 127,
      "Maralal": 84, "KIAMBU": 187, "ISIBANIA": 69, "Ugunja": 162, "CHAKA": 58,
      "LIMURU": 183, "BONDO": 56, "OTHAYA": 126, "KEHANCHA": 174, "HOMABAY": 68,
      "SIAYA": 148, "MAU NAROK": 85, "SOTIK": 150, "KILGORIS": 196, "RONGO": 144,
      "MAKINDU": 34, "TALA": 39
    };

    this.branchMap = new Map(Object.entries(entityUnitMap));
    return this.branchMap;
  }

  async cleanup() {
    await this.pool.end();
  }
}

async function runAutoUpdate() {
  const updater = new AutoUpdater();
  await updater.run();
}

// Run if called directly
const isMainModule = import.meta.url.endsWith(process.argv[1]) || 
                     import.meta.url === `file://${process.argv[1]}` ||
                     process.argv[1].endsWith('auto-update-cron.js');

if (isMainModule) {
  console.log('🚀 Starting auto-update process...');
  runAutoUpdate().catch(error => {
    console.error('Auto-update failed:', error);
    process.exit(1);
  });
}

export { runAutoUpdate };