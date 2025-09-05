import type { EventContext } from "@cloudflare/workers-types";
import { corsMiddleware } from "../../_shared/middleware";
import { PostgresStorage } from "../../_shared/storage";

async function handler({ request, env }: EventContext<any, any, any>): Promise<Response> {
  try {
    const storage = new PostgresStorage(env);
    const url = new URL(request.url);
    const branchName = url.searchParams.get('branch') || 'KAJIADO';
    
    // Get recent snapshots for this branch
    const snapshots = await (storage as any).sql(`
      SELECT date, opening_balance, closing_balance, meta, created_at
      FROM cash_flow_snapshots 
      WHERE branch_name = $1 
      ORDER BY date DESC 
      LIMIT 10
    `, [branchName]);

    // Also check opening balances
    const openingBalances = await (storage as any).sql(`
      SELECT effective_date, amount, entity_unit, created_at
      FROM opening_balances 
      WHERE branch_name = $1 
      ORDER BY effective_date DESC, created_at DESC 
      LIMIT 5
    `, [branchName]);

    // Calculate dynamic opening balance for today
    const today = new Date().toISOString().split('T')[0];
    const dynamicBalance = await storage.calculateDynamicOpeningBalance(branchName, 28, today);

    return new Response(JSON.stringify({
      branchName,
      snapshots: snapshots.map((s: any) => ({
        date: s.date,
        openingBalance: s.opening_balance,
        closingBalance: s.closing_balance,
        meta: s.meta,
        createdAt: s.created_at
      })),
      openingBalances: openingBalances.map((ob: any) => ({
        effectiveDate: ob.effective_date,
        amount: ob.amount,
        entityUnit: ob.entity_unit,
        createdAt: ob.created_at
      })),
      dynamicBalance,
      today
    }, null, 2), {
      headers: { 
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Credentials": "true"
      },
    });
  } catch (error) {
    console.error("Debug snapshots error:", error);
    return new Response(JSON.stringify({ 
      error: "Failed to fetch debug data",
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

