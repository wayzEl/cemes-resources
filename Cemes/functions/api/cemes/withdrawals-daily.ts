import type { EventContext } from "@cloudflare/workers-types";
import { cemesApi } from "../../_shared/cemes-api";

export async function onRequestGet(context: EventContext<any, any, any>): Promise<Response> {
  try {
    const result = await cemesApi.getInvestorWithdrawalsDaily();
    
    if (result.success && Array.isArray(result.data) && result.data.length > 0) {
      return new Response(JSON.stringify(result.data), {
        headers: { "Content-Type": "application/json" },
      });
    } else {
      return new Response(JSON.stringify({ message: "Failed to fetch withdrawals data from API" }), {
        status: 500,
        headers: { "Content-Type": "application/json" },
      });
    }
  } catch (error) {
    console.error('Withdrawals endpoint error:', error);
    return new Response(JSON.stringify({ message: "Failed to fetch withdrawals data" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}
