#!/usr/bin/env node
import { Pool } from 'pg';

const NEON_DATABASE_URL = "postgresql://neondb_owner:npg_o1OFW4VCmcrj@ep-cool-dust-abcqa7rx-pooler.eu-west-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require";

/**
 * COMPREHENSIVE FIX: Recalculate all historical closing balances
 * 
 * This script recalculates the running closing balances from a clean starting point
 * to fix the accumulated damage from corrupted withdrawal data.
 */
async function recalculateHistoricalBalances() {
  const pool = new Pool({ connectionString: NEON_DATABASE_URL });
  
  try {
    console.log('🔄 COMPREHENSIVE HISTORICAL BALANCE RECALCULATION');
    console.log('Purpose: Fix accumulated damage from corrupted withdrawal data');
    console.log('');

    // Get the starting date and establish a baseline
    console.log('📅 Finding earliest snapshot date...');
    
    const earliestQuery = `
      SELECT MIN(snapshot_date) as earliest_date, COUNT(*) as total_snapshots
      FROM daily_snapshots
    `;
    
    const earliestResult = await pool.query(earliestQuery);
    const { earliest_date, total_snapshots } = earliestResult.rows[0];
    
    console.log(`  Earliest date: ${earliest_date}`);
    console.log(`  Total snapshots to recalculate: ${total_snapshots}`);
    console.log('');

    // Set a reasonable starting balance (sum of reasonable daily net flows)
    console.log('💰 Calculating reasonable starting balance...');
    
    // Calculate what the balance should be based on reasonable daily flows
    const baselineQuery = `
      SELECT 
        SUM(collections - disbursements) as net_collections_disbursements,
        COUNT(*) as days_count,
        AVG(collections - disbursements) as avg_daily_net
      FROM daily_snapshots 
      WHERE withdrawals <= 1000000  -- Only use days with reasonable withdrawal data
    `;
    
    const baselineResult = await pool.query(baselineQuery);
    const baseline = baselineResult.rows[0];
    
    console.log(`  Net collections-disbursements: ${Number(baseline.net_collections_disbursements).toLocaleString()} KES`);
    console.log(`  Average daily net: ${Number(baseline.avg_daily_net).toLocaleString()} KES`);
    
    // Use a conservative starting balance of 0 to rebuild from scratch
    const STARTING_BALANCE = 0;
    console.log(`  Using starting balance: ${STARTING_BALANCE} KES`);
    console.log('');

    console.log('🔧 Recalculating running balances chronologically...');
    
    // Get all snapshots in chronological order
    const snapshotsQuery = `
      SELECT id, snapshot_date, branch_name, entity_unit, collections, disbursements, withdrawals, net_cash_flow, closing_balance
      FROM daily_snapshots 
      ORDER BY snapshot_date, branch_name, entity_unit
    `;
    
    const snapshots = await pool.query(snapshotsQuery);
    console.log(`  Processing ${snapshots.rows.length} snapshots...`);
    
    // Group by branch for proper running balance calculation
    const branchBalances = new Map();
    let updatesCount = 0;
    let batchUpdates = [];
    
    for (const snapshot of snapshots.rows) {
      const branchKey = `${snapshot.branch_name}-${snapshot.entity_unit}`;
      
      // Get or initialize branch balance
      if (!branchBalances.has(branchKey)) {
        branchBalances.set(branchKey, STARTING_BALANCE);
      }
      
      const currentBalance = branchBalances.get(branchKey);
      
      // Calculate the corrected net cash flow and closing balance
      const netCashFlow = snapshot.collections - snapshot.disbursements - Math.min(snapshot.withdrawals, 1000000);
      const newClosingBalance = currentBalance + netCashFlow;
      
      // Update the branch balance for next iteration
      branchBalances.set(branchKey, newClosingBalance);
      
      // Prepare batch update
      batchUpdates.push({
        id: snapshot.id,
        netCashFlow: netCashFlow,
        closingBalance: newClosingBalance
      });
      
      // Execute batch updates every 100 records
      if (batchUpdates.length >= 100) {
        await executeBatchUpdate(pool, batchUpdates);
        updatesCount += batchUpdates.length;
        console.log(`    Progress: ${updatesCount}/${snapshots.rows.length} snapshots updated`);
        batchUpdates = [];
      }
    }
    
    // Execute remaining updates
    if (batchUpdates.length > 0) {
      await executeBatchUpdate(pool, batchUpdates);
      updatesCount += batchUpdates.length;
    }
    
    console.log(`✅ Updated ${updatesCount} snapshots with recalculated balances`);
    console.log('');

    // Verify the fix by checking recent balances
    console.log('🔍 Verifying recalculated balances...');
    
    const verifyQuery = `
      SELECT snapshot_date, branch_name, collections, disbursements, withdrawals, net_cash_flow, closing_balance
      FROM daily_snapshots 
      WHERE snapshot_date >= '2025-08-15'
      ORDER BY snapshot_date, branch_name
      LIMIT 10
    `;
    
    const verifyResult = await pool.query(verifyQuery);
    console.log('  Recent balances (last 10 records):');
    verifyResult.rows.forEach(row => {
      console.log(`    ${row.snapshot_date} | ${row.branch_name} | Net: ${Number(row.net_cash_flow).toLocaleString()} | Closing: ${Number(row.closing_balance).toLocaleString()} KES`);
    });
    console.log('');

    // Calculate final summary
    const summaryQuery = `
      SELECT 
        MIN(closing_balance) as min_balance,
        MAX(closing_balance) as max_balance,
        AVG(closing_balance) as avg_balance,
        COUNT(CASE WHEN closing_balance < -1000000 THEN 1 END) as extreme_negatives
      FROM daily_snapshots
    `;
    
    const summaryResult = await pool.query(summaryQuery);
    const summary = summaryResult.rows[0];
    
    console.log('📊 Final Summary:');
    console.log(`  Min closing balance: ${Number(summary.min_balance).toLocaleString()} KES`);
    console.log(`  Max closing balance: ${Number(summary.max_balance).toLocaleString()} KES`);
    console.log(`  Average closing balance: ${Number(summary.avg_balance).toLocaleString()} KES`);
    console.log(`  Records with extreme negatives (<-1M): ${summary.extreme_negatives}`);
    console.log('');

    if (Number(summary.extreme_negatives) === 0) {
      console.log('🎉 SUCCESS: All extreme negative balances have been fixed!');
      console.log('💡 The historical vs live KPIs discrepancy should now be resolved.');
    } else {
      console.log('⚠️ Warning: Some extreme negatives remain. May need further investigation.');
    }

    console.log('');
    console.log('✅ COMPREHENSIVE RECALCULATION COMPLETE');
    console.log('🔄 Please refresh your cashflow dashboard to see the corrected historical trend.');
    
  } catch (error) {
    console.error('❌ Recalculation failed:', error.message);
    throw error;
  } finally {
    await pool.end();
  }
}

async function executeBatchUpdate(pool, updates) {
  const updatePromises = updates.map(update => {
    return pool.query(
      'UPDATE daily_snapshots SET net_cash_flow = $1, closing_balance = $2 WHERE id = $3',
      [update.netCashFlow, update.closingBalance, update.id]
    );
  });
  
  await Promise.all(updatePromises);
}

// Run the recalculation
recalculateHistoricalBalances()
  .then(() => {
    console.log('🎯 Recalculation completed successfully');
    process.exit(0);
  })
  .catch(error => {
    console.error('💥 Recalculation failed:', error);
    process.exit(1);
  });
