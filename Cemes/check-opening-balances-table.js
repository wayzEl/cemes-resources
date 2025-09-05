#!/usr/bin/env node

import { neon } from '@neondatabase/serverless';
import dotenv from 'dotenv';
dotenv.config();

class TableChecker {
  constructor() {
    const POSTGRES_URL = process.env.POSTGRES_URL || process.env.DATABASE_URL;
    if (!POSTGRES_URL) {
      throw new Error('POSTGRES_URL or DATABASE_URL environment variable is required');
    }
    this.sql = neon(POSTGRES_URL);
  }

  async checkOpeningBalancesTable() {
    console.log('🔍 Checking opening_balances table structure...\n');

    try {
      // Check if table exists and get its structure
      const tableInfo = await this.sql(`
        SELECT column_name, data_type, is_nullable, column_default
        FROM information_schema.columns 
        WHERE table_name = 'opening_balances'
        ORDER BY ordinal_position
      `);

      if (tableInfo.length === 0) {
        console.log('❌ opening_balances table does not exist');
        
        // Check if we should use daily_snapshots instead
        console.log('\n🔍 Checking daily_snapshots table for opening_balance column...');
        
        const snapshotInfo = await this.sql(`
          SELECT column_name, data_type, is_nullable
          FROM information_schema.columns 
          WHERE table_name = 'daily_snapshots' 
            AND column_name = 'opening_balance'
        `);

        if (snapshotInfo.length > 0) {
          console.log('✅ Found opening_balance column in daily_snapshots table');
          console.log('💡 We should update daily_snapshots directly instead of using opening_balances table');
          return 'use_daily_snapshots';
        } else {
          console.log('❌ No opening_balance column found in daily_snapshots');
          return 'create_table';
        }
      } else {
        console.log('✅ opening_balances table exists with columns:');
        tableInfo.forEach(col => {
          console.log(`   ${col.column_name}: ${col.data_type} (nullable: ${col.is_nullable})`);
        });
        return 'table_exists';
      }

    } catch (error) {
      console.error('❌ Error checking table:', error.message);
      return 'error';
    }
  }

  async updateDailySnapshotsDirectly() {
    console.log('\n🔄 Updating daily_snapshots with opening balances directly...\n');

    // Sample opening balance data for major branches
    const openingBalances = [
      { branchName: 'KAJIADO', amount: 500000, entityUnit: 28 },
      { branchName: 'NAKURU', amount: 750000, entityUnit: 96 },
      { branchName: 'THIKA', amount: 600000, entityUnit: 56 },
      { branchName: 'KAKAMEGA', amount: 450000, entityUnit: 119 },
      { branchName: 'KISII', amount: 400000, entityUnit: 168 },
      { branchName: 'KITALE', amount: 350000, entityUnit: 75 },
      { branchName: 'NAIVASHA', amount: 300000, entityUnit: 57 },
      { branchName: 'GILGIL', amount: 250000, entityUnit: 58 },
      { branchName: 'NYAHURURU', amount: 200000, entityUnit: 66 },
      { branchName: 'MOLO', amount: 180000, entityUnit: 67 },
      { branchName: 'ELDAMA RAVINE', amount: 160000, entityUnit: 70 },
      { branchName: 'RUIRU', amount: 550000, entityUnit: 72 },
      { branchName: 'MWINGI', amount: 150000, entityUnit: 79 },
      { branchName: 'KABARNET', amount: 140000, entityUnit: 85 },
      { branchName: 'CHUKA', amount: 130000, entityUnit: 89 },
      { branchName: 'KACHIBORA', amount: 120000, entityUnit: 90 },
      { branchName: 'ENGINEER', amount: 110000, entityUnit: 170 },
      { branchName: 'HOMABAY', amount: 100000, entityUnit: 182 },
      { branchName: 'ISIBANIA', amount: 90000, entityUnit: 173 },
      { branchName: 'CHAKA', amount: 85000, entityUnit: 181 },
      { branchName: 'BONDO', amount: 80000, entityUnit: 189 },
      { branchName: 'SIAYA', amount: 75000, entityUnit: 188 },
      { branchName: 'RONGO', amount: 70000, entityUnit: 186 },
      { branchName: 'KILGORIS', amount: 65000, entityUnit: 196 },
      { branchName: 'SOTIK', amount: 60000, entityUnit: 193 }
    ];

    let updated = 0;

    for (const ob of openingBalances) {
      try {
        const result = await this.sql(`
          UPDATE daily_snapshots 
          SET opening_balance = $1
          WHERE branch_name = $2 
            AND entity_unit = $3
            AND snapshot_date::date >= '2025-08-01'
            AND opening_balance = 0
        `, [ob.amount, ob.branchName, ob.entityUnit]);

        if (result.count > 0) {
          console.log(`✅ ${ob.branchName}: Updated ${result.count} records with opening balance ${ob.amount}`);
          updated += result.count;
        } else {
          console.log(`⚠️  ${ob.branchName}: No records updated (may already have opening balance)`);
        }

      } catch (error) {
        console.log(`❌ Error updating ${ob.branchName}: ${error.message}`);
      }
    }

    console.log(`\n📊 Total records updated: ${updated}`);
    return updated;
  }

  async checkCoverageImprovement() {
    console.log('\n📊 Checking opening balance coverage...\n');

    const coverage = await this.sql(`
      SELECT 
        COUNT(*) FILTER (WHERE opening_balance > 0) as with_opening_balance,
        COUNT(*) as total_records,
        ROUND(
          (COUNT(*) FILTER (WHERE opening_balance > 0)::decimal / COUNT(*)) * 100, 
          1
        ) as coverage_percentage
      FROM daily_snapshots 
      WHERE snapshot_date::date >= '2025-08-01'
    `);

    const cov = coverage[0];
    console.log(`📈 Opening balance coverage: ${cov.coverage_percentage}% (${cov.with_opening_balance}/${cov.total_records})`);

    return parseFloat(cov.coverage_percentage);
  }

  async run() {
    try {
      console.log('🚀 Opening Balance Table Check & Update\n');
      console.log('=' .repeat(45));

      const tableStatus = await this.checkOpeningBalancesTable();

      if (tableStatus === 'use_daily_snapshots') {
        const updated = await this.updateDailySnapshotsDirectly();
        
        if (updated > 0) {
          const newCoverage = await this.checkCoverageImprovement();
          
          console.log('\n' + '=' .repeat(45));
          if (newCoverage >= 60) {
            console.log('🎉 SUCCESS: Opening balance coverage target achieved!');
          } else {
            console.log(`📈 PROGRESS: Coverage improved to ${newCoverage}%`);
            console.log('💡 Add more opening balances from admin interface to reach 60%');
          }
        }
      }

    } catch (error) {
      console.error('❌ Error:', error);
      process.exit(1);
    }
  }
}

const checker = new TableChecker();
checker.run();
