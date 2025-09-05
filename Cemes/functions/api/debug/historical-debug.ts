import type { EventContext } from "@cloudflare/workers-types";
import { corsMiddleware } from "../../_shared/middleware";
import { D1Storage, PostgresStorage } from "../../_shared/storage";

async function handler({ request, env }: EventContext<any, any, any>): Promise<Response> {
  try {
    const storage = new PostgresStorage(env);
    const url = new URL(request.url);
    const branchName = url.searchParams.get('branch') || 'KAJIADO';
    
    const startDate = new Date('2025-07-27');
    const endDate = new Date();
    
    // Test snapshot query directly
    const snapshotsResult = await (storage as any).sql(`
      SELECT date, opening_balance, closing_balance, net_cash_flow, meta
      FROM cash_flow_snapshots 
      WHERE branch_name = $1 
        AND date >= $2 
        AND date <= $3
      ORDER BY date ASC
    `, [branchName, startDate.toISOString().split('T')[0], endDate.toISOString().split('T')[0]]);

    // Also test getCashFlowEntries
    const entriesResult = await storage.getCashFlowEntries(startDate, endDate, branchName);

    return new Response(JSON.stringify({
      branchName,
      startDate: startDate.toISOString().split('T')[0],
      endDate: endDate.toISOString().split('T')[0],
      snapshotsCount: snapshotsResult?.length || 0,
      snapshotsData: snapshotsResult?.slice(0, 3) || [],
      entriesCount: entriesResult?.length || 0,
      entriesData: entriesResult?.slice(0, 3) || [],
      storageType: storage.constructor.name,
      hasSQL: !!(storage as any).sql
    }, null, 2), {
      headers: { 
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Credentials": "true"
      },
    });
  } catch (error) {
    console.error("Historical debug error:", error);
    return new Response(JSON.stringify({ 
      error: "Failed to debug historical data",
      message: error.message 
    }), {
      status: 500,
      headers: { 
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Credentials": "true"
      },
    });
  }
}

export const onRequestGet = (context: EventContext<any, any, any>) => {
  return corsMiddleware(handler)(context);
};

export const onRequestOptions = () => {
  return new Response(null, {
    status: 200,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Cookie",
      "Access-Control-Allow-Credentials": "true"
    }
  });
};

















