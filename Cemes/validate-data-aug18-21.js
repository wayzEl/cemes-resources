// Data Validation Script for Aug 18-21, 2025
// Check data integrity before and after backfill

import { Pool } from 'pg';

class DataValidator {
  constructor() {
    this.pool = new Pool({ connectionString: process.env.POSTGRES_URL });
    this.dateRange = ['2025-08-18', '2025-08-19', '2025-08-20', '2025-08-21'];
  }

  async validateData() {
    console.log('🔍 Validating data for Aug 18-21, 2025...\n');
    
    try {
      // Check current data counts
      await this.checkCurrentData();
      
      // Check for data consistency issues
      await this.checkDataConsistency();
      
      // Check snapshot completeness
      await this.checkSnapshotCompleteness();
      
    } catch (error) {
      console.error('❌ Validation failed:', error);
    } finally {
      await this.pool.end();
    }
  }

  async checkCurrentData() {
    console.log('📊 Current Data Counts:');
    console.log('='.repeat(50));
    
    for (const date of this.dateRange) {
      const [collections, disbursements, withdrawals, snapshots] = await Promise.all([
        this.pool.query(`SELECT COUNT(*) as count FROM collections WHERE trans_time::date = $1`, [date]),
        this.pool.query(`SELECT COUNT(*) as count FROM disbursements WHERE trans_time::date = $1`, [date]),
        this.pool.query(`SELECT COUNT(*) as count FROM withdrawals WHERE create_date::date = $1`, [date]),
        this.pool.query(`SELECT COUNT(*) as count FROM daily_snapshots WHERE snapshot_date = $1`, [date])
      ]);

      console.log(`${date}:`);
      console.log(`  Collections: ${collections.rows[0].count}`);
      console.log(`  Disbursements: ${disbursements.rows[0].count}`);
      console.log(`  Withdrawals: ${withdrawals.rows[0].count}`);
      console.log(`  Snapshots: ${snapshots.rows[0].count}\n`);
    }
  }

  async checkDataConsistency() {
    console.log('🔧 Data Consistency Checks:');
    console.log('='.repeat(50));
    
    // Check for duplicate API sync IDs
    const duplicateCollections = await this.pool.query(`
      SELECT api_sync_id, COUNT(*) as count
      FROM collections 
      WHERE trans_time::date >= '2025-08-18' AND trans_time::date <= '2025-08-21'
      GROUP BY api_sync_id 
      HAVING COUNT(*) > 1
    `);
    
    const duplicateDisbursements = await this.pool.query(`
      SELECT api_sync_id, COUNT(*) as count
      FROM disbursements 
      WHERE trans_time::date >= '2025-08-18' AND trans_time::date <= '2025-08-21'
      GROUP BY api_sync_id 
      HAVING COUNT(*) > 1
    `);
    
    const duplicateWithdrawals = await this.pool.query(`
      SELECT api_sync_id, COUNT(*) as count
      FROM withdrawals 
      WHERE create_date::date >= '2025-08-18' AND create_date::date <= '2025-08-21'
      GROUP BY api_sync_id 
      HAVING COUNT(*) > 1
    `);

    console.log(`Duplicate Collections: ${duplicateCollections.rows.length}`);
    console.log(`Duplicate Disbursements: ${duplicateDisbursements.rows.length}`);
    console.log(`Duplicate Withdrawals: ${duplicateWithdrawals.rows.length}\n`);

    // Check for transactions without valid entity units
    const invalidCollections = await this.pool.query(`
      SELECT COUNT(*) as count
      FROM collections 
      WHERE trans_time::date >= '2025-08-18' AND trans_time::date <= '2025-08-21'
      AND entity_unit IS NULL
    `);

    console.log(`Invalid Collections (no entity_unit): ${invalidCollections.rows[0].count}\n`);
  }

  async checkSnapshotCompleteness() {
    console.log('📋 Snapshot Completeness:');
    console.log('='.repeat(50));
    
    // Get expected branches count
    const expectedBranches = 63; // Based on getBranchMap()
    
    for (const date of this.dateRange) {
      const snapshotCount = await this.pool.query(`
        SELECT COUNT(DISTINCT entity_unit) as count
        FROM daily_snapshots 
        WHERE snapshot_date = $1
      `, [date]);

      const actualCount = parseInt(snapshotCount.rows[0].count);
      const completeness = ((actualCount / expectedBranches) * 100).toFixed(1);
      
      console.log(`${date}: ${actualCount}/${expectedBranches} branches (${completeness}%)`);
      
      if (actualCount < expectedBranches) {
        // Show which branches are missing
        const missingBranches = await this.pool.query(`
          SELECT DISTINCT branch_name, entity_unit
          FROM (
            VALUES 
              ('KAJIADO', 28), ('KWALE', 52), ('KAKAMEGA', 119), ('MALABA', 154), ('KISII', 168),
              ('NAKURU', 49), ('KITALE', 75), ('THIKA', 101), ('NAIVASHA', 89), ('GILGIL', 67),
              ('NYAHURURU', 123), ('MOLO', 87), ('NJORO', 121), ('ELDAMA RAVINE', 63), ('RUIRU', 147)
              -- Add more branches as needed
          ) AS all_branches(branch_name, entity_unit)
          WHERE entity_unit NOT IN (
            SELECT entity_unit FROM daily_snapshots WHERE snapshot_date = $1
          )
          LIMIT 10
        `, [date]);
        
        if (missingBranches.rows.length > 0) {
          console.log(`  Missing branches: ${missingBranches.rows.map(r => r.branch_name).join(', ')}`);
        }
      }
    }
    console.log('');
  }
}

// Export for use as module or run directly
export { DataValidator };

if (import.meta.url === `file://${process.argv[1]}`) {
  const validator = new DataValidator();
  validator.validateData();
}
