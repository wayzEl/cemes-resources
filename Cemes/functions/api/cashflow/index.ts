import type { EventContext } from "@cloudflare/workers-types";
import { cemesApi } from "../../_shared/cemes-api";
import { D1Storage } from "../../_shared/storage";

export async function onRequestGet({ request, env }: EventContext<any, any, any>): Promise<Response> {
  try {
    const storage = new D1Storage(env.DB);
    const url = new URL(request.url);
    const startDate = url.searchParams.get('startDate');
    const endDate = url.searchParams.get('endDate');

    const start = startDate ? new Date(startDate) : undefined;
    const end = endDate ? new Date(endDate) : undefined;
    
    // @ts-ignore
    const [collectionsResult, disbursementsResult, entries] = await Promise.all([
      cemesApi.getCollectionsToday(),
      cemesApi.getDisbursementsToday(),
      storage.getCashFlowEntries(start, end)
    ]);

    if (collectionsResult.success || disbursementsResult.success) {
      const collectionsTotal = collectionsResult.success && Array.isArray(collectionsResult.data)
        ? collectionsResult.data.reduce((sum, t) => sum + (t.transAmount || 0), 0)
        : 0;
      const disbursementsTotal = disbursementsResult.success && Array.isArray(disbursementsResult.data)
        ? disbursementsResult.data.reduce((sum, t) => sum + (t.transAmount || 0), 0)
        : 0;
        
      const todayEntry = {
        id: Date.now(),
        date: new Date(),
        type: 'live',
        amount: (collectionsTotal - disbursementsTotal).toString(),
        description: 'Live data from Cemes API',
        category: 'operational',
        branchName: 'Live',
        entityUnit: 0,
        closingBalance: '0',
        meta: {
          collections: collectionsTotal,
          disbursements: disbursementsTotal,
        }
      };
      
      entries.unshift(todayEntry);
    }

    return new Response(JSON.stringify(entries), {
      headers: { "Content-Type": "application/json" },
    });
  } catch (error) {
    console.error("Cash flow data error:", error);
    const storage = new D1Storage(env.DB);
    const url = new URL(request.url);
    const startDate = url.searchParams.get('startDate');
    const endDate = url.searchParams.get('endDate');
    const start = startDate ? new Date(startDate) : undefined;
    const end = endDate ? new Date(endDate) : undefined;
    // @ts-ignore
    const entries = await storage.getCashFlowEntries(start, end);
    return new Response(JSON.stringify(entries), {
      headers: { "Content-Type": "application/json" },
    });
  }
}
