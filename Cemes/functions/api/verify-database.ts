import type { EventContext } from "@cloudflare/workers-types";
import { D1Storage } from "../_shared/storage";

export async function onRequestGet({ env }: EventContext<any, any, any>): Promise<Response> {
  try {
    const storage = new D1Storage(env.DB);
    
    // Get counts from all major tables
    const [
      collections,
      disbursements,
      cashFlowEntries,
      openingBalances
    ] = await Promise.all([
      storage.getCollections(),
      storage.getDisbursements(),
      storage.getCashFlowEntries(),
      storage.getOpeningBalances()
    ]);

    const verification = {
      tables: {
        collections: {
          count: collections.length,
          dateRange: collections.length > 0 ? {
            earliest: new Date(Math.min(...collections.map(c => c.transTime))).toISOString(),
            latest: new Date(Math.max(...collections.map(c => c.transTime))).toISOString()
          } : null
        },
        disbursements: {
          count: disbursements.length,
          dateRange: disbursements.length > 0 ? {
            earliest: new Date(Math.min(...disbursements.map(d => d.transTime))).toISOString(),
            latest: new Date(Math.max(...disbursements.map(d => d.transTime))).toISOString()
          } : null
        },
        cashFlowEntries: {
          count: cashFlowEntries.length,
          dateRange: cashFlowEntries.length > 0 ? {
            earliest: new Date(Math.min(...cashFlowEntries.map(c => c.date))).toISOString(),
            latest: new Date(Math.max(...cashFlowEntries.map(c => c.date))).toISOString()
          } : null
        },
        openingBalances: {
          count: openingBalances.length,
          branches: openingBalances.map(ob => ob.branchName)
        }
      },
      summary: {
        hasRawData: collections.length > 0 || disbursements.length > 0,
        hasProcessedData: cashFlowEntries.length > 0,
        hasConfigData: openingBalances.length > 0,
        dataGaps: {
          noCashFlowEntries: cashFlowEntries.length === 0,
          noOpeningBalances: openingBalances.length === 0
        }
      }
    };

    return new Response(JSON.stringify(verification, null, 2), {
      headers: { "Content-Type": "application/json" },
    });
  } catch (error) {
    console.error("Database verification error:", error);
    return new Response(JSON.stringify({
      error: error instanceof Error ? error.message : 'Unknown error',
      stack: error instanceof Error ? error.stack : undefined
    }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
} 