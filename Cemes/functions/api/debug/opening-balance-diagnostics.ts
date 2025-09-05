import type { EventContext } from "@cloudflare/workers-types";
import { corsMiddleware } from "../../_shared/middleware";
import { PostgresStorage } from "../../_shared/storage";

/**
 * DEBUG ENDPOINT: Opening Balance Diagnostics
 * 
 * This endpoint helps diagnose why admin opening balances aren't being applied correctly
 * by showing exactly what's in the opening_balances table.
 * 
 * Query parameters:
 * - branch: specific branch name (required)
 * - entityUnit: specific entity unit (optional)
 * - effectiveDate: specific date (optional, defaults to 2025-08-01)
 */

async function handler({ request, env }: EventContext<any, any, any>): Promise<Response> {
  try {
    const storage = new PostgresStorage(env);
    const url = new URL(request.url);
    const branchName = url.searchParams.get('branch');
    const entityUnit = url.searchParams.get('entityUnit');
    const effectiveDate = url.searchParams.get('effectiveDate') || '2025-08-01';

    if (!branchName) {
      return new Response(JSON.stringify({
        error: "Branch name is required",
        usage: "?branch=KASARANI&entityUnit=162&effectiveDate=2025-08-01"
      }), {
        status: 400,
        headers: { "Content-Type": "application/json" }
      });
    }

    console.log(`🔍 Opening Balance Diagnostics for ${branchName}`);

    // Get ALL opening balance records for this branch
    const allRecordsQuery = entityUnit 
      ? `SELECT id, branch_name, entity_unit, amount, effective_date, created_at 
         FROM opening_balances 
         WHERE branch_name = $1 AND entity_unit = $2
         ORDER BY effective_date DESC, created_at DESC`
      : `SELECT id, branch_name, entity_unit, amount, effective_date, created_at 
         FROM opening_balances 
         WHERE branch_name = $1
         ORDER BY effective_date DESC, created_at DESC`;

    const allRecordsParams = entityUnit ? [branchName, parseInt(entityUnit)] : [branchName];
    const allRecords = await (storage as any).sql(allRecordsQuery, allRecordsParams);

    // Get records for specific effective date
    const effectiveDateQuery = entityUnit
      ? `SELECT id, branch_name, entity_unit, amount, effective_date, created_at 
         FROM opening_balances 
         WHERE branch_name = $1 AND entity_unit = $2 AND effective_date = $3
         ORDER BY created_at DESC`
      : `SELECT id, branch_name, entity_unit, amount, effective_date, created_at 
         FROM opening_balances 
         WHERE branch_name = $1 AND effective_date = $2
         ORDER BY created_at DESC`;

    const effectiveDateParams = entityUnit 
      ? [branchName, parseInt(entityUnit), effectiveDate]
      : [branchName, effectiveDate];
    const effectiveDateRecords = await (storage as any).sql(effectiveDateQuery, effectiveDateParams);

    // Simulate the logic from getAdminOpeningBalance
    const simulateQuery = entityUnit
      ? `SELECT amount, effective_date, created_at
         FROM opening_balances 
         WHERE branch_name = $1 AND entity_unit = $2
           AND effective_date <= $3
         ORDER BY effective_date DESC, created_at DESC
         LIMIT 1`
      : `SELECT amount, effective_date, created_at
         FROM opening_balances 
         WHERE branch_name = $1
           AND effective_date <= $2
         ORDER BY effective_date DESC, created_at DESC
         LIMIT 1`;

    const simulateParams = entityUnit
      ? [branchName, parseInt(entityUnit), effectiveDate]
      : [branchName, effectiveDate];
    const simulateResult = await (storage as any).sql(simulateQuery, simulateParams);

    // Get branch info
    const branchInfo = await (storage as any).sql(`
      SELECT DISTINCT branch_name, entity_unit 
      FROM daily_snapshots 
      WHERE branch_name = $1 
      ORDER BY entity_unit
    `, [branchName]);

    const result = {
      diagnostics: {
        branch: branchName,
        requestedEntityUnit: entityUnit ? parseInt(entityUnit) : null,
        effectiveDate,
        timestamp: new Date().toISOString()
      },
      branchEntityUnits: branchInfo || [],
      allOpeningBalanceRecords: allRecords || [],
      recordsForEffectiveDate: effectiveDateRecords || [],
      simulatedLogicResult: simulateResult?.[0] || null,
      counts: {
        totalRecords: allRecords?.length || 0,
        recordsForDate: effectiveDateRecords?.length || 0
      },
      analysis: {
        hasMultipleRecords: (allRecords?.length || 0) > 1,
        hasMultipleForDate: (effectiveDateRecords?.length || 0) > 1,
        simulatedAmountMatches: simulateResult?.[0]?.amount === parseFloat(allRecords?.[0]?.amount || '0')
      }
    };

    return new Response(JSON.stringify(result, null, 2), {
      headers: { 
        "Content-Type": "application/json",
        "Cache-Control": "no-cache"
      }
    });

  } catch (error) {
    console.error("❌ Opening balance diagnostics error:", error);
    return new Response(JSON.stringify({
      error: "Failed to retrieve opening balance diagnostics",
      message: (error as any).message,
      timestamp: new Date().toISOString()
    }), {
      status: 500,
      headers: { "Content-Type": "application/json" }
    });
  }
}

export const onRequestGet = (context: EventContext<any, any, any>) => {
  return corsMiddleware(handler)(context);
};









