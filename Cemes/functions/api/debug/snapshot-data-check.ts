import type { EventContext } from "@cloudflare/workers-types";
import { corsMiddleware } from "../../_shared/middleware";
import { PostgresStorage } from "../../_shared/storage";

/**
 * DEBUG ENDPOINT: Check daily snapshots data for a specific branch
 * 
 * This helps determine which entity_unit values actually have data
 * in daily_snapshots for a given branch and date range.
 */

async function handler({ request, env }: EventContext<any, any, any>): Promise<Response> {
  try {
    const storage = new PostgresStorage(env);
    const url = new URL(request.url);
    const branchName = url.searchParams.get('branch');
    const entityUnit = url.searchParams.get('entityUnit');
    const date = url.searchParams.get('date') || '2025-08-01';

    if (!branchName) {
      return new Response(JSON.stringify({
        error: "Branch name is required",
        usage: "?branch=KASARANI&entityUnit=162&date=2025-08-01"
      }), {
        status: 400,
        headers: { "Content-Type": "application/json" }
      });
    }

    // Check data for all entity units for this branch
    const allDataQuery = `
      SELECT entity_unit, snapshot_date, opening_balance, closing_balance, collections, disbursements, withdrawals
      FROM daily_snapshots 
      WHERE branch_name = $1 
        AND snapshot_date = $2
      ORDER BY entity_unit, created_at DESC
    `;
    const allData = await (storage as any).sql(allDataQuery, [branchName, date]);

    // Check data for specific entity unit if provided
    let specificData = null;
    if (entityUnit) {
      const specificQuery = `
        SELECT entity_unit, snapshot_date, opening_balance, closing_balance, collections, disbursements, withdrawals, created_at
        FROM daily_snapshots 
        WHERE branch_name = $1 
          AND entity_unit = $2
          AND snapshot_date = $3
        ORDER BY created_at DESC
      `;
      specificData = await (storage as any).sql(specificQuery, [branchName, parseInt(entityUnit), date]);
    }

    // Check what getBranchSnapshotData would return
    let simulatedQuery = null;
    if (entityUnit) {
      const simQuery = `
        SELECT DISTINCT ON (snapshot_date)
          snapshot_date as date, 
          branch_name,
          entity_unit,
          COALESCE(opening_balance, 0) as opening_balance,
          closing_balance, 
          net_cash_flow, 
          collections,
          disbursements,
          withdrawals,
          COALESCE(transaction_charges, 0) as transaction_charges
        FROM daily_snapshots 
        WHERE branch_name = $1 
          AND entity_unit = $2
          AND snapshot_date = $3
        ORDER BY snapshot_date, created_at DESC
      `;
      simulatedQuery = await (storage as any).sql(simQuery, [branchName, parseInt(entityUnit), date]);
    }

    const result = {
      diagnostics: {
        branch: branchName,
        date,
        requestedEntityUnit: entityUnit ? parseInt(entityUnit) : null,
        timestamp: new Date().toISOString()
      },
      allDataForDate: allData || [],
      specificEntityUnitData: specificData || [],
      simulatedGetBranchSnapshotData: simulatedQuery || [],
      counts: {
        totalRecordsForDate: allData?.length || 0,
        recordsForSpecificEntityUnit: specificData?.length || 0
      }
    };

    return new Response(JSON.stringify(result, null, 2), {
      headers: { 
        "Content-Type": "application/json",
        "Cache-Control": "no-cache"
      }
    });

  } catch (error) {
    console.error("❌ Snapshot data check error:", error);
    return new Response(JSON.stringify({
      error: "Failed to check snapshot data",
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









