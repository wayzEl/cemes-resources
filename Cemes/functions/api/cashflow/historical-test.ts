import type { EventContext } from "@cloudflare/workers-types";
import { corsMiddleware } from "../../_shared/middleware";
import { PostgresStorage } from "../../_shared/storage";

interface CashFlowData {
  date: string;
  collections: number;
  disbursements: number;
  withdrawals?: number;
  transactionCharges?: number;
  netCashFlow: number;
  closingBalance?: number;
}

async function handler({ request, env }: EventContext<any, any, any>): Promise<Response> {
  try {
    console.log('🧪 TEST HISTORICAL ENDPOINT START');
    
    const storage = new PostgresStorage(env);
    const url = new URL(request.url);
    const period = url.searchParams.get('period') || 'daily';
    const branchName = url.searchParams.get('branch') || null;

    const endDate = new Date();
    const startDate = new Date('2025-07-27');

    let responseData: CashFlowData[] = [];

    console.log('🔍 Testing database connection...');
    
    try {
      // Simple test query first
      const testResult = await (storage as any).sql(`
        SELECT COUNT(*) as count FROM daily_snapshots LIMIT 1
      `);
      console.log('✅ Database connection successful, records:', testResult[0].count);

      // Get aggregated data for all branches (simpler query)
      console.log('📊 Fetching aggregated data...');
      
      const aggregatedResult = await (storage as any).sql(`
        SELECT 
          snapshot_date as date,
          SUM(collections) as collections,
          SUM(disbursements) as disbursements,
          SUM(withdrawals) as withdrawals,
          SUM(net_cash_flow) as net_cash_flow,
          SUM(closing_balance) as closing_balance
        FROM daily_snapshots 
        WHERE snapshot_date >= $1 
          AND snapshot_date <= $2
        GROUP BY snapshot_date
        ORDER BY snapshot_date ASC
        LIMIT 10
      `, [startDate.toISOString().split('T')[0], endDate.toISOString().split('T')[0]]);

      console.log(`✅ Query successful, got ${aggregatedResult.length} records`);

      if (aggregatedResult && aggregatedResult.length > 0) {
        responseData = aggregatedResult.map((snapshot: any) => {
          return {
            date: new Date(snapshot.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
            collections: Number(snapshot.collections || 0),
            disbursements: Number(snapshot.disbursements || 0),
            withdrawals: Number(snapshot.withdrawals || 0),
            transactionCharges: 0, // Simplified for test
            netCashFlow: Number(snapshot.net_cash_flow || 0),
            closingBalance: Number(snapshot.closing_balance || 0)
          };
        });
      }

    } catch (dbError) {
      console.error('❌ Database error:', dbError);
      return new Response(JSON.stringify({ 
        error: 'Database error',
        message: (dbError as any).message,
        timestamp: new Date().toISOString()
      }), {
        status: 500,
        headers: { "Content-Type": "application/json" },
      });
    }

    console.log(`🎯 Returning ${responseData.length} records`);
    
    const response = {
      success: true,
      data: responseData,
      debug: {
        totalItems: responseData.length,
        endpoint: 'historical-test',
        branchName: branchName || 'ALL_BRANCHES',
        timestamp: new Date().toISOString()
      }
    };
    
    return new Response(JSON.stringify(response), {
      headers: { 
        "Content-Type": "application/json",
        "Cache-Control": "no-cache"
      },
    });

  } catch (error) {
    console.error("❌ Test endpoint error:", error);
    return new Response(JSON.stringify({ 
      success: false,
      error: "Test endpoint failed",
      message: (error as any).message,
      stack: (error as any).stack,
      timestamp: new Date().toISOString()
    }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}

export const onRequestGet = (context: EventContext<any, any, any>) => {
  console.log("🧪 TEST HISTORICAL ENDPOINT CALLED");
  return corsMiddleware(handler)(context);
};










