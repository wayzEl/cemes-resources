// Check August 21st, 2025 Data Quality and Completeness
import { Pool } from 'pg';

class Aug21DataChecker {
  constructor() {
    this.pool = new Pool({ connectionString: process.env.POSTGRES_URL });
    this.targetDate = '2025-08-21';
  }

  async checkData() {
    console.log(`🔍 Checking data quality for ${this.targetDate}...\n`);
    
    try {
      await this.checkTransactionCounts();
      await this.checkBranchCoverage();
      await this.checkSnapshotData();
      await this.checkDataIntegrity();
      await this.checkRecentActivity();
      
    } catch (error) {
      console.error('❌ Data check failed:', error);
    } finally {
      await this.pool.end();
    }
  }

  async checkTransactionCounts() {
    console.log('📊 Transaction Counts for Aug 21st:');
    console.log('='.repeat(50));
    
    const [collections, disbursements, withdrawals] = await Promise.all([
      this.pool.query(`
        SELECT COUNT(*) as count, 
               COALESCE(SUM(trans_amount), 0) as total_amount,
               COUNT(DISTINCT branch_name) as branches
        FROM collections 
        WHERE trans_time::date = $1
      `, [this.targetDate]),
      
      this.pool.query(`
        SELECT COUNT(*) as count, 
               COALESCE(SUM(disbursed_amount), 0) as total_disbursed,
               COALESCE(SUM(mpesa_charges), 0) as total_charges,
               COUNT(DISTINCT branch_name) as branches
        FROM disbursements 
        WHERE trans_time::date = $1
      `, [this.targetDate]),
      
      this.pool.query(`
        SELECT COUNT(*) as count, 
               COALESCE(SUM(amount), 0) as total_amount,
               COALESCE(SUM(mpesa_charges), 0) as total_charges,
               COUNT(DISTINCT branch_name) as branches
        FROM withdrawals 
        WHERE create_date::date = $1
      `, [this.targetDate])
    ]);

    const collData = collections.rows[0];
    const disbData = disbursements.rows[0];
    const withData = withdrawals.rows[0];

    console.log(`Collections: ${collData.count} transactions`);
    console.log(`  Total Amount: KES ${parseFloat(collData.total_amount).toLocaleString()}`);
    console.log(`  Branches: ${collData.branches}`);
    
    console.log(`\nDisbursements: ${disbData.count} transactions`);
    console.log(`  Total Disbursed: KES ${parseFloat(disbData.total_disbursed).toLocaleString()}`);
    console.log(`  Total Charges: KES ${parseFloat(disbData.total_charges).toLocaleString()}`);
    console.log(`  Branches: ${disbData.branches}`);
    
    console.log(`\nWithdrawals: ${withData.count} transactions`);
    console.log(`  Total Amount: KES ${parseFloat(withData.total_amount).toLocaleString()}`);
    console.log(`  Total Charges: KES ${parseFloat(withData.total_charges).toLocaleString()}`);
    console.log(`  Branches: ${withData.branches}\n`);
  }

  async checkBranchCoverage() {
    console.log('🏢 Branch Coverage Analysis:');
    console.log('='.repeat(50));
    
    // Get top branches by transaction volume
    const topCollections = await this.pool.query(`
      SELECT branch_name, entity_unit, 
             COUNT(*) as transaction_count,
             COALESCE(SUM(trans_amount), 0) as total_amount
      FROM collections 
      WHERE trans_time::date = $1
      GROUP BY branch_name, entity_unit
      ORDER BY total_amount DESC
      LIMIT 10
    `, [this.targetDate]);

    const topDisbursements = await this.pool.query(`
      SELECT branch_name, entity_unit, 
             COUNT(*) as transaction_count,
             COALESCE(SUM(disbursed_amount), 0) as total_disbursed
      FROM disbursements 
      WHERE trans_time::date = $1
      GROUP BY branch_name, entity_unit
      ORDER BY total_disbursed DESC
      LIMIT 10
    `, [this.targetDate]);

    console.log('Top 10 Branches by Collections:');
    topCollections.rows.forEach((row, i) => {
      console.log(`  ${i+1}. ${row.branch_name} (${row.entity_unit}): ${row.transaction_count} txns, KES ${parseFloat(row.total_amount).toLocaleString()}`);
    });

    console.log('\nTop 10 Branches by Disbursements:');
    topDisbursements.rows.forEach((row, i) => {
      console.log(`  ${i+1}. ${row.branch_name} (${row.entity_unit}): ${row.transaction_count} txns, KES ${parseFloat(row.total_disbursed).toLocaleString()}`);
    });
    console.log('');
  }

  async checkSnapshotData() {
    console.log('📋 Daily Snapshots Analysis:');
    console.log('='.repeat(50));
    
    const snapshots = await this.pool.query(`
      SELECT COUNT(*) as snapshot_count,
             COALESCE(SUM(opening_balance), 0) as total_opening,
             COALESCE(SUM(collections), 0) as total_collections,
             COALESCE(SUM(disbursements), 0) as total_disbursements,
             COALESCE(SUM(withdrawals), 0) as total_withdrawals,
             COALESCE(SUM(transaction_charges), 0) as total_charges,
             COALESCE(SUM(net_cash_flow), 0) as total_net_flow,
             COALESCE(SUM(closing_balance), 0) as total_closing
      FROM daily_snapshots 
      WHERE snapshot_date = $1
    `, [this.targetDate]);

    const data = snapshots.rows[0];
    
    console.log(`Snapshots Generated: ${data.snapshot_count}`);
    console.log(`Total Opening Balance: KES ${parseFloat(data.total_opening).toLocaleString()}`);
    console.log(`Total Collections: KES ${parseFloat(data.total_collections).toLocaleString()}`);
    console.log(`Total Disbursements: KES ${parseFloat(data.total_disbursements).toLocaleString()}`);
    console.log(`Total Withdrawals: KES ${parseFloat(data.total_withdrawals).toLocaleString()}`);
    console.log(`Total Transaction Charges: KES ${parseFloat(data.total_charges).toLocaleString()}`);
    console.log(`Total Net Cash Flow: KES ${parseFloat(data.total_net_flow).toLocaleString()}`);
    console.log(`Total Closing Balance: KES ${parseFloat(data.total_closing).toLocaleString()}\n`);

    // Check for negative balances or unusual values
    const unusualSnapshots = await this.pool.query(`
      SELECT branch_name, entity_unit, opening_balance, closing_balance, net_cash_flow
      FROM daily_snapshots 
      WHERE snapshot_date = $1
        AND (closing_balance < -1000000 OR closing_balance > 50000000 OR net_cash_flow < -10000000 OR net_cash_flow > 10000000)
      ORDER BY ABS(net_cash_flow) DESC
    `, [this.targetDate]);

    if (unusualSnapshots.rows.length > 0) {
      console.log('⚠️ Unusual Snapshot Values:');
      unusualSnapshots.rows.forEach(row => {
        console.log(`  ${row.branch_name}: Opening ${parseFloat(row.opening_balance).toLocaleString()}, Net Flow ${parseFloat(row.net_cash_flow).toLocaleString()}, Closing ${parseFloat(row.closing_balance).toLocaleString()}`);
      });
      console.log('');
    }
  }

  async checkDataIntegrity() {
    console.log('🔧 Data Integrity Checks:');
    console.log('='.repeat(50));
    
    // Check for missing entity units
    const missingEntityUnits = await this.pool.query(`
      SELECT COUNT(*) as count
      FROM collections 
      WHERE trans_time::date = $1 AND entity_unit IS NULL
    `, [this.targetDate]);

    // Check for duplicate api_sync_ids
    const duplicateIds = await this.pool.query(`
      SELECT api_sync_id, COUNT(*) as count
      FROM (
        SELECT api_sync_id FROM collections WHERE trans_time::date = $1
        UNION ALL
        SELECT api_sync_id FROM disbursements WHERE trans_time::date = $1
        UNION ALL
        SELECT api_sync_id FROM withdrawals WHERE create_date::date = $1
      ) AS all_ids
      GROUP BY api_sync_id
      HAVING COUNT(*) > 1
    `, [this.targetDate]);

    // Check transaction time distribution
    const timeDistribution = await this.pool.query(`
      SELECT 
        EXTRACT(HOUR FROM trans_time) as hour,
        COUNT(*) as transaction_count
      FROM collections 
      WHERE trans_time::date = $1
      GROUP BY EXTRACT(HOUR FROM trans_time)
      ORDER BY hour
    `, [this.targetDate]);

    console.log(`Missing Entity Units: ${missingEntityUnits.rows[0].count}`);
    console.log(`Duplicate API Sync IDs: ${duplicateIds.rows.length}`);
    
    if (timeDistribution.rows.length > 0) {
      console.log('\nTransaction Time Distribution (Collections):');
      timeDistribution.rows.forEach(row => {
        const hour = row.hour ? String(row.hour).padStart(2, '0') : 'NULL';
        console.log(`  ${hour}:00 - ${row.transaction_count} transactions`);
      });
    }
    console.log('');
  }

  async checkRecentActivity() {
    console.log('🕐 Recent Activity Analysis:');
    console.log('='.repeat(50));
    
    // Check when data was last stored/updated
    const recentActivity = await this.pool.query(`
      SELECT 
        'Collections' as type,
        MAX(date_stored) as last_update,
        COUNT(*) as count
      FROM collections 
      WHERE trans_time::date = $1
      
      UNION ALL
      
      SELECT 
        'Disbursements' as type,
        MAX(date_stored) as last_update,
        COUNT(*) as count
      FROM disbursements 
      WHERE trans_time::date = $1
      
      UNION ALL
      
      SELECT 
        'Withdrawals' as type,
        MAX(date_stored) as last_update,
        COUNT(*) as count
      FROM withdrawals 
      WHERE create_date::date = $1
      
      UNION ALL
      
      SELECT 
        'Snapshots' as type,
        MAX(created_at) as last_update,
        COUNT(*) as count
      FROM daily_snapshots 
      WHERE snapshot_date = $1
    `, [this.targetDate, this.targetDate, this.targetDate, this.targetDate]);

    console.log('Data Freshness:');
    recentActivity.rows.forEach(row => {
      const lastUpdate = row.last_update ? new Date(row.last_update).toLocaleString() : 'No data';
      console.log(`  ${row.type}: ${row.count} records, last updated ${lastUpdate}`);
    });

    // Check if data is from today (indicating real-time updates)
    const today = new Date().toISOString().split('T')[0];
    const isToday = this.targetDate === today;
    
    if (isToday) {
      console.log('\n📅 This is today\'s data - checking real-time updates...');
      
      const recentUpdates = await this.pool.query(`
        SELECT COUNT(*) as recent_count
        FROM collections 
        WHERE trans_time::date = $1 
          AND date_stored > NOW() - INTERVAL '1 hour'
      `, [this.targetDate]);
      
      console.log(`Recent updates (last hour): ${recentUpdates.rows[0].recent_count} collections`);
    }
    
    console.log('');
  }
}

// Export for use as module or run directly
export { Aug21DataChecker };

if (import.meta.url === `file://${process.argv[1]}`) {
  const checker = new Aug21DataChecker();
  checker.checkData();
}
