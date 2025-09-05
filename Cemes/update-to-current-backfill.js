#!/usr/bin/env node

const { Pool } = require('pg');
const fetch = require('node-fetch');

const NEON_DATABASE_URL = "postgresql://neondb_owner:npg_o1OFW4VCmcrj@ep-cool-dust-abcqa7rx-pooler.eu-west-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require";

class CurrentBackfill {
  constructor() {
    this.pool = new Pool({ connectionString: NEON_DATABASE_URL });
    this.startDate = new Date('2025-08-06'); // Start from August 6
    this.endDate = new Date(); // Current date
    this.processed = { collections: 0, disbursements: 0, withdrawals: 0 };
  }

  async run() {
    console.log('\n🚀 Starting Current Data Backfill');
    console.log(`📅 Backfilling from ${this.startDate.toDateString()} to ${this.endDate.toDateString()}`);
    
    try {
      await this.processDateRange();
      await this.generateDailySnapshots();
      console.log('\n✅ Current backfill completed successfully!');
      console.log(`📊 Processed: ${this.processed.collections} collections, ${this.processed.disbursements} disbursements, ${this.processed.withdrawals} withdrawals`);
    } catch (error) {
      console.error('❌ Backfill failed:', error);
      throw error;
    } finally {
      await this.cleanup();
    }
  }

  async processDateRange() {
    const currentDate = new Date(this.startDate);
    
    while (currentDate <= this.endDate) {
      const dateStr = currentDate.toISOString().split('T')[0];
      console.log(`\n📅 Processing ${dateStr}...`);
      
      try {
        await this.processDate(dateStr);
        console.log(`✅ ${dateStr} completed`);
      } catch (error) {
        console.error(`❌ Failed to process ${dateStr}:`, error.message);
        // Continue with next date
      }
      
      // Move to next day
      currentDate.setDate(currentDate.getDate() + 1);
    }
  }

  async processDate(dateStr) {
    console.log(`  🔄 Fetching data for ${dateStr}...`);
    
    const [collectionsData, disbursementsData, withdrawalsData] = await Promise.all([
      this.fetchCemesData('collections', dateStr),
      this.fetchCemesData('disbursements', dateStr),
      this.fetchCemesData('withdrawals', dateStr)
    ]);

    console.log(`  📊 Found: ${collectionsData.length} collections, ${disbursementsData.length} disbursements, ${withdrawalsData.length} withdrawals`);

    if (collectionsData.length > 0) {
      await this.insertCollections(collectionsData, dateStr);
      this.processed.collections += collectionsData.length;
    }

    if (disbursementsData.length > 0) {
      await this.insertDisbursements(disbursementsData, dateStr);
      this.processed.disbursements += disbursementsData.length;
    }

    if (withdrawalsData.length > 0) {
      await this.insertWithdrawals(withdrawalsData, dateStr);
      this.processed.withdrawals += withdrawalsData.length;
    }
  }

  async fetchCemesData(type, dateStr) {
    const endpoints = {
      collections: 'https://api.cemesportal.com/api/Franchise/Collections',
      disbursements: 'https://api.cemesportal.com/api/Franchise/Disbursements',
      withdrawals: 'https://api.cemesportal.com/api/Franchise/WithdrawalsDaily'
    };

    try {
      const response = await fetch(`${endpoints[type]}?date=${dateStr}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json',
        },
        body: JSON.stringify({}),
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

  async insertCollections(collections, dateStr) {
    if (collections.length === 0) return;

    const branchMap = await this.getBranchMap();
    const values = [];
    const placeholders = [];

    collections.forEach((trx, i) => {
      const entityUnit = branchMap.get(trx.branchName);
      if (!entityUnit) return;

      const baseIndex = i * 8;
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
    });

    if (values.length === 0) return;

    const query = `
      INSERT INTO collections (entity_unit, ro, branch_name, trans_amount, trans_time, loan_id, date_stored, api_sync_id)
      VALUES ${placeholders.join(', ')}
      ON CONFLICT (api_sync_id) DO NOTHING
    `;

    await this.pool.query(query, values);
    console.log(`    ✅ Inserted ${placeholders.length} collections`);
  }

  async insertDisbursements(disbursements, dateStr) {
    if (disbursements.length === 0) return;

    const branchMap = await this.getBranchMap();
    const values = [];
    const placeholders = [];

    disbursements.forEach((trx, i) => {
      const entityUnit = branchMap.get(trx.branchName);
      if (!entityUnit) return;

      const baseIndex = i * 10;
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
    });

    if (values.length === 0) return;

    const query = `
      INSERT INTO disbursements (entity_unit, ro, branch_name, trans_amount, trans_time, loan_id, disbursed_amount, mpesa_charges, date_stored, api_sync_id)
      VALUES ${placeholders.join(', ')}
      ON CONFLICT (api_sync_id) DO NOTHING
    `;

    await this.pool.query(query, values);
    console.log(`    ✅ Inserted ${placeholders.length} disbursements`);
  }

  async insertWithdrawals(withdrawals, dateStr) {
    if (withdrawals.length === 0) return;

    const branchMap = await this.getBranchMap();
    const values = [];
    const placeholders = [];

    withdrawals.forEach((trx, i) => {
      const entityUnit = branchMap.get(trx.branchName);
      if (!entityUnit) return;

      const baseIndex = i * 8;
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
    });

    if (values.length === 0) return;

    const query = `
      INSERT INTO withdrawals (entity_unit, branch_name, investor_id, amount, mpesa_charges, create_date, date_stored, api_sync_id)
      VALUES ${placeholders.join(', ')}
      ON CONFLICT (api_sync_id) DO NOTHING
    `;

    await this.pool.query(query, values);
    console.log(`    ✅ Inserted ${placeholders.length} withdrawals`);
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

  async generateDailySnapshots() {
    console.log('\n📊 Generating daily snapshots for new dates...');
    
    const currentDate = new Date(this.startDate);
    
    while (currentDate <= this.endDate) {
      const dateStr = currentDate.toISOString().split('T')[0];
      
      try {
        const snapshotCount = await this.generateSnapshotsForDate(dateStr);
        console.log(`✅ Generated ${snapshotCount} snapshots for ${dateStr}`);
      } catch (error) {
        console.error(`❌ Failed to generate snapshots for ${dateStr}:`, error.message);
      }
      
      currentDate.setDate(currentDate.getDate() + 1);
    }
  }

  async generateSnapshotsForDate(dateStr) {
    const branchMap = await this.getBranchMap();
    const snapshots = [];
    
    for (const [branchName, entityUnit] of branchMap) {
      const snapshot = await this.calculateSnapshotForBranch(branchName, entityUnit, dateStr);
      if (snapshot) {
        snapshots.push(snapshot);
      }
    }

    if (snapshots.length > 0) {
      await this.insertSnapshots(snapshots);
    }

    return snapshots.length;
  }

  async calculateSnapshotForBranch(branchName, entityUnit, dateStr) {
    const startOfDay = new Date(`${dateStr}T00:00:00Z`);
    const endOfDay = new Date(`${dateStr}T23:59:59Z`);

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

    // Only create snapshot if there's activity
    if (collections > 0 || disbursements > 0 || withdrawals > 0) {
      const netCashFlow = collections - disbursements - withdrawals;
      
      return {
        branchName,
        entityUnit,
        snapshotDate: dateStr,
        collections,
        disbursements,
        withdrawals,
        netCashFlow,
        closingBalance: netCashFlow // Simplified closing balance
      };
    }

    return null;
  }

  async insertSnapshots(snapshots) {
    const values = [];
    const placeholders = [];

    snapshots.forEach((snapshot, i) => {
      const baseIndex = i * 7;
      placeholders.push(`($${baseIndex + 1}, $${baseIndex + 2}, $${baseIndex + 3}, $${baseIndex + 4}, $${baseIndex + 5}, $${baseIndex + 6}, $${baseIndex + 7})`);
      
      values.push(
        snapshot.branchName,
        snapshot.entityUnit,
        snapshot.snapshotDate,
        snapshot.collections,
        snapshot.disbursements,
        snapshot.withdrawals,
        snapshot.netCashFlow
      );
    });

    const query = `
      INSERT INTO daily_snapshots (branch_name, entity_unit, snapshot_date, collections, disbursements, withdrawals, net_cash_flow)
      VALUES ${placeholders.join(', ')}
      ON CONFLICT (branch_name, snapshot_date) DO UPDATE SET
        collections = EXCLUDED.collections,
        disbursements = EXCLUDED.disbursements,
        withdrawals = EXCLUDED.withdrawals,
        net_cash_flow = EXCLUDED.net_cash_flow
    `;

    await this.pool.query(query, values);
  }

  async cleanup() {
    await this.pool.end();
  }
}

async function updateToCurrentData() {
  const backfill = new CurrentBackfill();
  await backfill.run();
}

// Run if called directly
if (require.main === module) {
  updateToCurrentData().catch(error => {
    console.error('Script failed:', error);
    process.exit(1);
  });
}

module.exports = { updateToCurrentData };