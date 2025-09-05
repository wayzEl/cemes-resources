import type { EventContext } from "@cloudflare/workers-types";
import { corsMiddleware } from "../../_shared/middleware";
import { PostgresStorage } from "../../_shared/storage";

/**
 * ADMIN ENDPOINT: Historical Data Cleanup
 * 
 * This endpoint provides administrative functions to clean up corrupted historical data
 * that causes persistent negative balances in the aggregated view.
 * 
 * Query parameters:
 * - action: 'analyze' | 'cleanup' | 'recalculate'
 * - dryRun: 'true' | 'false' (default: true)
 * - maxWithdrawal: number (default: 5000000 - 5M KES)
 */

interface CleanupStats {
  recordsAffected: number;
  datesAffected: string[];
  branchesAffected: string[];
  totalReduction: number;
  status: 'completed' | 'dry-run' | 'error';
}

async function analyzeCorruptedData(storage: PostgresStorage): Promise<any> {
  const extremeDays = await (storage as any).sql(`
    SELECT 
      snapshot_date, 
      SUM(withdrawals) as total_withdrawals,
      COUNT(*) as branch_count,
      MAX(withdrawals) as max_single_withdrawal,
      MIN(withdrawals) as min_withdrawal
    FROM daily_snapshots
    WHERE withdrawals > 10000000 -- Over 10M KES
    GROUP BY snapshot_date
    ORDER BY total_withdrawals DESC
    LIMIT 10
  `);

  const extremeRecords = await (storage as any).sql(`
    SELECT 
      branch_name,
      snapshot_date,
      withdrawals,
      entity_unit,
      id
    FROM daily_snapshots
    WHERE withdrawals > 10000000
    ORDER BY withdrawals DESC
    LIMIT 20
  `);

  const overallStats = await (storage as any).sql(`
    SELECT 
      COUNT(*) as total_extreme_records,
      SUM(withdrawals) as total_extreme_amount,
      MIN(snapshot_date) as earliest_date,
      MAX(snapshot_date) as latest_date
    FROM daily_snapshots
    WHERE withdrawals > 10000000
  `);

  return {
    extremeDays: extremeDays || [],
    extremeRecords: extremeRecords || [],
    overallStats: overallStats?.[0] || {},
    timestamp: new Date().toISOString()
  };
}

async function cleanupExtremeWithdrawals(
  storage: PostgresStorage, 
  maxWithdrawal: number, 
  dryRun: boolean
): Promise<CleanupStats> {
  
  // First, get the records that would be affected
  const extremeRecords = await (storage as any).sql(`
    SELECT id, branch_name, snapshot_date, withdrawals, entity_unit
    FROM daily_snapshots
    WHERE withdrawals > $1
    ORDER BY snapshot_date, branch_name
  `, [maxWithdrawal]);

  if (!extremeRecords || extremeRecords.length === 0) {
    return {
      recordsAffected: 0,
      datesAffected: [],
      branchesAffected: [],
      totalReduction: 0,
      status: 'completed'
    };
  }

  const datesAffected = [...new Set(extremeRecords.map((r: any) => r.snapshot_date))];
  const branchesAffected = [...new Set(extremeRecords.map((r: any) => r.branch_name))];
  const totalBefore = extremeRecords.reduce((sum: number, r: any) => sum + r.withdrawals, 0);
  const totalAfter = extremeRecords.length * maxWithdrawal;
  const totalReduction = totalBefore - totalAfter;

  if (!dryRun) {
    // Execute the cleanup
    await (storage as any).sql(`
      UPDATE daily_snapshots
      SET withdrawals = $1
      WHERE withdrawals > $1
    `, [maxWithdrawal]);

    // Recalculate affected records
    for (const date of datesAffected) {
      await (storage as any).sql(`
        UPDATE daily_snapshots
        SET net_cash_flow = COALESCE(collections, 0) - COALESCE(disbursements, 0) - COALESCE(withdrawals, 0) - COALESCE(transaction_charges, 0)
        WHERE snapshot_date = $1
      `, [date]);

      await (storage as any).sql(`
        UPDATE daily_snapshots
        SET closing_balance = COALESCE(opening_balance, 0) + net_cash_flow
        WHERE snapshot_date = $1
      `, [date]);
    }
  }

  return {
    recordsAffected: extremeRecords.length,
    datesAffected,
    branchesAffected,
    totalReduction,
    status: dryRun ? 'dry-run' : 'completed'
  };
}

async function validateCleanup(storage: PostgresStorage): Promise<any> {
  const remainingExtremeRecords = await (storage as any).sql(`
    SELECT COUNT(*) as remaining_count
    FROM daily_snapshots
    WHERE withdrawals > 5000000
  `);

  const negativeBalanceCount = await (storage as any).sql(`
    SELECT COUNT(*) as negative_count
    FROM daily_snapshots
    WHERE closing_balance < -10000000 -- Less than -10M KES
  `);

  const recentAggregateHealth = await (storage as any).sql(`
    SELECT 
      snapshot_date,
      SUM(closing_balance) as total_closing,
      COUNT(*) as branch_count
    FROM daily_snapshots
    WHERE snapshot_date >= '2025-07-27'
    GROUP BY snapshot_date
    ORDER BY snapshot_date DESC
    LIMIT 5
  `);

  return {
    remainingExtremeWithdrawals: remainingExtremeRecords?.[0]?.remaining_count || 0,
    negativeBalances: negativeBalanceCount?.[0]?.negative_count || 0,
    recentAggregateHealth: recentAggregateHealth || [],
    timestamp: new Date().toISOString()
  };
}

async function handler({ request, env }: EventContext<any, any, any>): Promise<Response> {
  try {
    const storage = new PostgresStorage(env);
    const url = new URL(request.url);
    const action = url.searchParams.get('action') || 'analyze';
    const dryRun = url.searchParams.get('dryRun') !== 'false';
    const maxWithdrawal = parseInt(url.searchParams.get('maxWithdrawal') || '5000000');

    console.log(`🔧 Historical Data Cleanup - Action: ${action}, DryRun: ${dryRun}`);

    let result: any = {
      action,
      dryRun,
      maxWithdrawal,
      timestamp: new Date().toISOString()
    };

    switch (action) {
      case 'analyze':
        console.log('🔍 Analyzing corrupted data...');
        const analysis = await analyzeCorruptedData(storage);
        result = { ...result, ...analysis };
        break;

      case 'cleanup':
        console.log(`🧹 ${dryRun ? 'Simulating' : 'Executing'} cleanup...`);
        const cleanupResult = await cleanupExtremeWithdrawals(storage, maxWithdrawal, dryRun);
        result = { ...result, cleanup: cleanupResult };
        
        if (!dryRun) {
          // Also run validation after cleanup
          const validation = await validateCleanup(storage);
          result.validation = validation;
        }
        break;

      case 'validate':
        console.log('✅ Validating cleanup results...');
        const validationResult = await validateCleanup(storage);
        result = { ...result, validation: validationResult };
        break;

      default:
        throw new Error(`Unknown action: ${action}. Use 'analyze', 'cleanup', or 'validate'`);
    }

    // Add helpful usage information
    result.usage = {
      endpoints: {
        analyze: '?action=analyze',
        dryRunCleanup: '?action=cleanup&dryRun=true',
        executeCleanup: '?action=cleanup&dryRun=false',
        validate: '?action=validate'
      },
      description: {
        analyze: 'Review corrupted data without making changes',
        cleanup: 'Clean up extreme withdrawal values (use dryRun=false to execute)',
        validate: 'Check results after cleanup'
      }
    };

    console.log(`✅ Action completed: ${action}`);

    return new Response(JSON.stringify(result, null, 2), {
      headers: { 
        "Content-Type": "application/json",
        "Cache-Control": "no-cache"
      }
    });

  } catch (error) {
    console.error("❌ Historical data cleanup error:", error);
    return new Response(JSON.stringify({
      error: "Failed to execute historical data cleanup",
      message: (error as any).message,
      timestamp: new Date().toISOString()
    }, null, 2), {
      status: 500,
      headers: { "Content-Type": "application/json" }
    });
  }
}

export const onRequestGet = (context: EventContext<any, any, any>) => {
  return corsMiddleware(handler)(context);
};
