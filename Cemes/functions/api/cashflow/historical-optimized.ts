import type { EventContext } from "@cloudflare/workers-types";
import { corsMiddleware } from "../../_shared/middleware";
import { PostgresStorage } from "../../_shared/storage";

interface CashFlowData {
  date: string;
  collections: number;
  disbursements: number;
  withdrawals?: number;
  netCashFlow: number;
  closingBalance?: number;
}

// Simplified, compute-efficient handler
async function handler({ request, env }: EventContext<any, any, any>): Promise<Response> {
  try {
    console.log('🚀 OPTIMIZED HISTORICAL ENDPOINT - REDUCED COMPUTE');
    
    const storage = new PostgresStorage(env);
    const url = new URL(request.url);
    const period = (url.searchParams.get('period') || 'daily').toLowerCase();
    const branchName = url.searchParams.get('branch') || null;
    
    // Reduce date range to minimize compute load
    const today = new Date();
    const endDateStr = today.toISOString().split('T')[0];
    const windowDays = period === 'monthly' ? 30 : (period === 'weekly' ? 7 : 3); // Reduced windows
    const startDate = new Date(today);
    startDate.setDate(startDate.getDate() - windowDays);
    const startDateStr = startDate.toISOString().split('T')[0];
    
    console.log(`📊 Processing: period=${period}, branch=${branchName || 'ALL'}, range=${startDateStr} to ${endDateStr}`);

    let responseData: CashFlowData[] = [];

    if (branchName) {
      // OPTIMIZED: Single branch query - much faster
      console.log(`🏢 Processing single branch: ${branchName}`);
      
      const result = await (storage as any).sql(`
        SELECT 
          snapshot_date as date,
          COALESCE(collections, 0) as collections,
          COALESCE(disbursements, 0) as disbursements,
          COALESCE(withdrawals, 0) as withdrawals,
          COALESCE(net_cash_flow, 0) as net_cash_flow,
          COALESCE(closing_balance, 0) as closing_balance
        FROM daily_snapshots 
        WHERE branch_name = $1 
          AND snapshot_date >= $2 
          AND snapshot_date <= $3
        ORDER BY snapshot_date DESC
        LIMIT 50
      `, [branchName, startDateStr, endDateStr]);
      
      responseData = (result || []).map((row: any) => ({
        date: row.date,
        collections: Number(row.collections || 0),
        disbursements: Number(row.disbursements || 0),
        withdrawals: Number(row.withdrawals || 0),
        netCashFlow: Number(row.net_cash_flow || 0),
        closingBalance: Number(row.closing_balance || 0)
      }));
      
    } else {
      // OPTIMIZED: Simple aggregation with LIMIT
      console.log(`🌐 Processing all branches (limited)`);
      
      const result = await (storage as any).sql(`
        SELECT 
          snapshot_date as date,
          SUM(COALESCE(collections, 0)) as collections,
          SUM(COALESCE(disbursements, 0)) as disbursements,
          SUM(COALESCE(withdrawals, 0)) as withdrawals,
          SUM(COALESCE(net_cash_flow, 0)) as net_cash_flow
        FROM daily_snapshots 
        WHERE snapshot_date >= $1 AND snapshot_date <= $2
        GROUP BY snapshot_date
        ORDER BY snapshot_date DESC
        LIMIT 30
      `, [startDateStr, endDateStr]);
      
      responseData = (result || []).map((row: any) => ({
        date: row.date,
        collections: Number(row.collections || 0),
        disbursements: Number(row.disbursements || 0),
        withdrawals: Number(row.withdrawals || 0),
        netCashFlow: Number(row.net_cash_flow || 0)
      }));
    }
    
    console.log(`✅ Processed ${responseData.length} entries efficiently`);
    
    return new Response(JSON.stringify(responseData), {
      headers: { "Content-Type": "application/json" },
    });
    
  } catch (error) {
    console.error("❌ Optimized historical cashflow error:", error);
    return new Response(JSON.stringify({ 
      message: "Failed to fetch historical cash flow data",
      error: (error as any).message,
      timestamp: new Date().toISOString()
    }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}

export const onRequestGet = (context: EventContext<any, any, any>) => {
  console.log("🔧 OPTIMIZED HISTORICAL API - LOW COMPUTE VERSION");
  return corsMiddleware(handler)(context);
};
