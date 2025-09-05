import type { EventContext } from "@cloudflare/workers-types";
import { cemesApi } from "../../_shared/cemes-api";
import { D1Storage } from "../../_shared/storage";

export async function onRequestGet(context: EventContext<any, any, any>): Promise<Response> {
  try {
    const storage = new D1Storage(context.env.DB);
    const storedData = await storage.getWithdrawals();
    
    const now = new Date();
    const fiveMinutesAgo = new Date(now.getTime() - 5 * 60 * 1000);
    // @ts-ignore
    const hasRecentData = storedData.some(w => w.dateStored && w.dateStored > fiveMinutesAgo);
    
    if (hasRecentData && storedData.length > 0) {
      // @ts-ignore
      const formattedData = storedData.map(w => ({
        entityUnit: w.entityUnit,
        branchName: w.branchName,
        investorId: w.investorId,
        amount: parseFloat(w.amount),
        mpesaCharges: parseFloat(w.mpesaCharges),
        createDate: w.createDate.toISOString()
      }));
      
      return new Response(JSON.stringify(formattedData), {
        headers: { "Content-Type": "application/json" },
      });
    }
    
    const apiResult = await cemesApi.getInvestorWithdrawalsDaily();
    
    if (apiResult.success && Array.isArray(apiResult.data)) {
      const apiData = apiResult.data;
      
      try {
        const withdrawalsToStore = apiData.map(withdrawal => ({
          entityUnit: withdrawal.entityUnit,
          branchName: withdrawal.branchName,
          investorId: withdrawal.investorId,
          amount: withdrawal.amount.toString(),
          mpesaCharges: withdrawal.mpesaCharges.toString(),
          createDate: new Date(withdrawal.createDate),
          apiSyncId: `${withdrawal.investorId}_${withdrawal.createDate}_${withdrawal.amount}`
        }));
        
        if (withdrawalsToStore.length > 0) {
          // @ts-ignore
          await storage.bulkCreateWithdrawals(withdrawalsToStore);
        }
      } catch (dbError) {
        console.log('Database storage info: entries may already exist');
      }
      
      return new Response(JSON.stringify(apiData), {
        headers: { "Content-Type": "application/json" },
      });
    } else {
      // @ts-ignore
      const fallbackData = storedData.map(w => ({
        entityUnit: w.entityUnit,
        branchName: w.branchName,
        investorId: w.investorId,
        amount: parseFloat(w.amount),
        mpesaCharges: parseFloat(w.mpesaCharges),
        createDate: w.createDate.toISOString()
      }));
      
      return new Response(JSON.stringify(fallbackData), {
        headers: { "Content-Type": "application/json" },
      });
    }
    
  } catch (error) {
    console.error('Hybrid withdrawals error:', error);
    
    try {
      const storage = new D1Storage(context.env.DB);
      const fallbackData = await storage.getWithdrawals();
      // @ts-ignore
      const formattedFallback = fallbackData.map(w => ({
        entityUnit: w.entityUnit,
        branchName: w.branchName,
        investorId: w.investorId,
        amount: parseFloat(w.amount),
        mpesaCharges: parseFloat(w.mpesaCharges),
        createDate: w.createDate.toISOString()
      }));
      
      return new Response(JSON.stringify(formattedFallback), {
        headers: { "Content-Type": "application/json" },
      });
    } catch (dbError) {
      return new Response(JSON.stringify({ message: "Failed to fetch withdrawals data" }), {
        status: 500,
        headers: { "Content-Type": "application/json" },
      });
    }
  }
}
