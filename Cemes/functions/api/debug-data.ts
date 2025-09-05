import type { EventContext } from "@cloudflare/workers-types";
import { D1Storage } from "../_shared/storage";

export async function onRequestGet({ request, env }: EventContext<any, any, any>): Promise<Response> {
  try {
    const storage = new D1Storage(env.DB);
    
    // Get all collections without date filtering
    const allCollections = await storage.getCollections();
    
    // Get all disbursements without date filtering  
    const allDisbursements = await storage.getDisbursements();
    
    // Get all cash flow entries without date filtering
    const allCashFlowEntries = await storage.getCashFlowEntries();
    
    const data = {
      collectionsCount: allCollections.length,
      disbursementsCount: allDisbursements.length,
      cashFlowEntriesCount: allCashFlowEntries.length,
      latestCollection: allCollections[0] || null,
      latestDisbursement: allDisbursements[0] || null,
      latestCashFlowEntry: allCashFlowEntries[0] || null,
      today: new Date().toISOString(),
      todayTimestamp: new Date().getTime()
    };
    
    return new Response(JSON.stringify(data, null, 2), {
      headers: { "Content-Type": "application/json" },
    });
  } catch (error) {
    console.error("Debug data error:", error);
    return new Response(JSON.stringify({ 
      error: error instanceof Error ? error.message : 'Unknown error',
      stack: error instanceof Error ? error.stack : undefined
    }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
} 