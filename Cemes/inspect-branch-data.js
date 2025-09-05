#!/usr/bin/env node

import { Pool } from 'pg';

const NEON_DATABASE_URL = "postgresql://neondb_owner:npg_o1OFW4VCmcrj@ep-cool-dust-abcqa7rx-pooler.eu-west-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require";

class BranchDataInspector {
  constructor() {
    this.pool = new Pool({ connectionString: NEON_DATABASE_URL });
  }

  async inspectBranchData() {
    console.log('🔍 Inspecting branch data and opening balance calculations...\n');
    
    try {
      // 1. Check daily_snapshots table structure
      await this.inspectSnapshotsStructure();
      
      // 2. Analyze recent snapshots data
      await this.analyzeRecentSnapshots();
      
      // 3. Check opening balance calculations
      await this.checkOpeningBalanceLogic();
      
      // 4. Examine branch consistency
      await this.checkBranchConsistency();
      
      // 5. Look for missing opening balances
      await this.findMissingOpeningBalances();
      
    } catch (error) {
      console.error('❌ Inspection failed:', error);
      throw error;
    } finally {
      await this.pool.end();
    }
  }

  async inspectSnapshotsStructure() {
    console.log('📋 Daily Snapshots Table Structure:');
    console.log('=====================================');
    
    const structureQuery = `
      SELECT column_name, data_type, is_nullable, column_default
      FROM information_schema.columns 
      WHERE table_name = 'daily_snapshots' 
      ORDER BY ordinal_position
    `;
    
    const result = await this.pool.query(structureQuery);
    result.rows.forEach(row => {
      console.log(`  ${row.column_name}: ${row.data_type} ${row.is_nullable === 'NO' ? '(NOT NULL)' : '(NULLABLE)'} ${row.column_default ? `DEFAULT ${row.column_default}` : ''}`);
    });
    
    // Check indexes
    const indexQuery = `
      SELECT indexname, indexdef 
      FROM pg_indexes 
      WHERE tablename = 'daily_snapshots'
    `;
    
    const indexes = await this.pool.query(indexQuery);
    console.log('\n📊 Indexes:');
    indexes.rows.forEach(idx => {
      console.log(`  ${idx.indexname}: ${idx.indexdef}`);
    });
    console.log('');
  }

  async analyzeRecentSnapshots() {
    console.log('📊 Recent Daily Snapshots Analysis:');
    console.log('===================================');
    
    const recentQuery = `
      SELECT 
        snapshot_date,
        COUNT(*) as branch_count,
        SUM(collections) as total_collections,
        SUM(disbursements) as total_disbursements,
        SUM(withdrawals) as total_withdrawals,
        SUM(net_cash_flow) as total_net_cash_flow,
        SUM(closing_balance) as total_closing_balance
      FROM daily_snapshots 
      WHERE snapshot_date >= '2025-08-15'
      GROUP BY snapshot_date
      ORDER BY snapshot_date DESC
    `;
    
    const result = await this.pool.query(recentQuery);
    
    result.rows.forEach(row => {
      console.log(`📅 ${row.snapshot_date}:`);
      console.log(`  Branches: ${row.branch_count}`);
      console.log(`  Collections: KES ${Number(row.total_collections).toLocaleString()}`);
      console.log(`  Disbursements: KES ${Number(row.total_disbursements).toLocaleString()}`);
      console.log(`  Withdrawals: KES ${Number(row.total_withdrawals).toLocaleString()}`);
      console.log(`  Net Cash Flow: KES ${Number(row.total_net_cash_flow).toLocaleString()}`);
      console.log(`  Closing Balance: KES ${Number(row.total_closing_balance).toLocaleString()}`);
      console.log('');
    });
  }

  async checkOpeningBalanceLogic() {
    console.log('🔢 Opening Balance Calculation Logic:');
    console.log('====================================');
    
    // Check if there's an opening_balance column
    const hasOpeningBalance = await this.pool.query(`
      SELECT column_name 
      FROM information_schema.columns 
      WHERE table_name = 'daily_snapshots' AND column_name = 'opening_balance'
    `);
    
    if (hasOpeningBalance.rows.length === 0) {
      console.log('⚠️  No opening_balance column found in daily_snapshots table');
      console.log('💡 Opening balance appears to be calculated as previous day\'s closing balance');
    } else {
      console.log('✅ Opening balance column exists');
    }
    
    // Check how closing balance is calculated
    const sampleQuery = `
      SELECT 
        branch_name,
        snapshot_date,
        collections,
        disbursements,
        withdrawals,
        net_cash_flow,
        closing_balance,
        opening_balance,
        (collections - disbursements - withdrawals) as calculated_net_flow
      FROM daily_snapshots 
      WHERE snapshot_date::date = '2025-08-20'
      ORDER BY branch_name
      LIMIT 10
    `;
    
    const samples = await this.pool.query(sampleQuery);
    console.log('\n📋 Sample Calculations (Aug 20):');
    samples.rows.forEach(row => {
      const netFlowMatch = Math.abs(Number(row.net_cash_flow) - Number(row.calculated_net_flow)) < 0.01;
      const closingMatch = Math.abs(Number(row.closing_balance) - Number(row.net_cash_flow)) < 0.01;
      
      console.log(`  ${row.branch_name}:`);
      console.log(`    Opening Balance: ${Number(row.opening_balance || 0).toLocaleString()}`);
      console.log(`    Collections: ${Number(row.collections).toLocaleString()}`);
      console.log(`    Disbursements: ${Number(row.disbursements).toLocaleString()}`);
      console.log(`    Withdrawals: ${Number(row.withdrawals).toLocaleString()}`);
      console.log(`    Net Flow: ${Number(row.net_cash_flow).toLocaleString()} ${netFlowMatch ? '✅' : '❌'}`);
      console.log(`    Closing Balance: ${Number(row.closing_balance).toLocaleString()} ${closingMatch ? '✅' : '❌'}`);
      console.log('');
    });
  }

  async checkBranchConsistency() {
    console.log('🏢 Branch Data Consistency Check:');
    console.log('=================================');
    
    // Check for branches with inconsistent entity_unit mappings
    const consistencyQuery = `
      SELECT 
        branch_name,
        COUNT(DISTINCT entity_unit) as entity_unit_count,
        array_agg(DISTINCT entity_unit) as entity_units
      FROM daily_snapshots 
      GROUP BY branch_name
      HAVING COUNT(DISTINCT entity_unit) > 1
    `;
    
    const inconsistent = await this.pool.query(consistencyQuery);
    
    if (inconsistent.rows.length > 0) {
      console.log('⚠️  Branches with multiple entity units:');
      inconsistent.rows.forEach(row => {
        console.log(`  ${row.branch_name}: ${row.entity_units.join(', ')}`);
      });
    } else {
      console.log('✅ All branches have consistent entity unit mappings');
    }
    
    // Check for missing dates
    const dateGapsQuery = `
      WITH date_series AS (
        SELECT generate_series('2025-08-15'::date, '2025-08-20'::date, '1 day'::interval)::date as expected_date
      ),
      branch_dates AS (
        SELECT DISTINCT branch_name, snapshot_date::date as snapshot_date
        FROM daily_snapshots
        WHERE snapshot_date::date BETWEEN '2025-08-15' AND '2025-08-20'
      )
      SELECT 
        ds.expected_date,
        COUNT(bd.branch_name) as branches_with_data,
        (SELECT COUNT(DISTINCT branch_name) FROM daily_snapshots WHERE snapshot_date::date BETWEEN '2025-08-15' AND '2025-08-20') as total_branches
      FROM date_series ds
      LEFT JOIN branch_dates bd ON ds.expected_date = bd.snapshot_date
      GROUP BY ds.expected_date
      ORDER BY ds.expected_date
    `;
    
    const dateGaps = await this.pool.query(dateGapsQuery);
    console.log('\n📅 Date Coverage:');
    dateGaps.rows.forEach(row => {
      const coverage = (Number(row.branches_with_data) / Number(row.total_branches) * 100).toFixed(1);
      console.log(`  ${row.expected_date}: ${row.branches_with_data}/${row.total_branches} branches (${coverage}%)`);
    });
  }

  async findMissingOpeningBalances() {
    console.log('\n💰 Opening Balance Analysis:');
    console.log('============================');
    
    // Since there's no opening_balance column, let's simulate the calculation
    const openingBalanceQuery = `
      WITH daily_balances AS (
        SELECT 
          branch_name,
          snapshot_date,
          closing_balance,
          LAG(closing_balance) OVER (PARTITION BY branch_name ORDER BY snapshot_date) as prev_closing_balance
        FROM daily_snapshots 
        WHERE snapshot_date::date BETWEEN '2025-08-15' AND '2025-08-20'
      )
      SELECT 
        branch_name,
        snapshot_date,
        COALESCE(prev_closing_balance, 0) as calculated_opening_balance,
        closing_balance,
        closing_balance - COALESCE(prev_closing_balance, 0) as daily_change
      FROM daily_balances
      WHERE snapshot_date >= '2025-08-16'
      ORDER BY branch_name, snapshot_date
    `;
    
    const openingBalances = await this.pool.query(openingBalanceQuery);
    
    // Group by branch and show summary
    const branchSummary = {};
    openingBalances.rows.forEach(row => {
      if (!branchSummary[row.branch_name]) {
        branchSummary[row.branch_name] = [];
      }
      branchSummary[row.branch_name].push(row);
    });
    
    console.log('📊 Sample Opening Balance Calculations:');
    Object.entries(branchSummary).slice(0, 5).forEach(([branchName, data]) => {
      console.log(`\n🏢 ${branchName}:`);
      data.forEach(day => {
        console.log(`  ${day.snapshot_date}: Opening ${Number(day.calculated_opening_balance).toLocaleString()} → Closing ${Number(day.closing_balance).toLocaleString()} (Δ ${Number(day.daily_change).toLocaleString()})`);
      });
    });
    
    // Check for large balance swings
    const largeSwingsQuery = `
      WITH daily_balances AS (
        SELECT 
          branch_name,
          snapshot_date,
          closing_balance,
          LAG(closing_balance) OVER (PARTITION BY branch_name ORDER BY snapshot_date) as prev_closing_balance
        FROM daily_snapshots 
        WHERE snapshot_date::date BETWEEN '2025-08-15' AND '2025-08-20'
      )
      SELECT 
        branch_name,
        snapshot_date,
        prev_closing_balance as opening_balance,
        closing_balance,
        ABS(closing_balance - COALESCE(prev_closing_balance, 0)) as balance_change
      FROM daily_balances
      WHERE ABS(closing_balance - COALESCE(prev_closing_balance, 0)) > 100000
      ORDER BY balance_change DESC
      LIMIT 10
    `;
    
    const largeSwings = await this.pool.query(largeSwingsQuery);
    
    if (largeSwings.rows.length > 0) {
      console.log('\n⚠️  Large Daily Balance Changes (>100K):');
      largeSwings.rows.forEach(row => {
        console.log(`  ${row.branch_name} on ${row.snapshot_date}: KES ${Number(row.balance_change).toLocaleString()} change`);
      });
    } else {
      console.log('\n✅ No unusually large balance swings detected');
    }
  }
}

const inspector = new BranchDataInspector();
inspector.inspectBranchData().catch(error => {
  console.error('Inspection failed:', error);
  process.exit(1);
});
