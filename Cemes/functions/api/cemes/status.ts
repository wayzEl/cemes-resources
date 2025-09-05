import type { EventContext } from "@cloudflare/workers-types";
import { cemesApi } from "../../_shared/cemes-api";

export async function onRequestGet(context: EventContext<any, any, any>): Promise<Response> {
  try {
    const isConnected = await cemesApi.login({ username: "TestInvestor", password: "@Cemes2030." });
    const data = {
      connected: isConnected,
      timestamp: new Date().toISOString(),
      investorId: 35034
    };
    return new Response(JSON.stringify(data), {
      headers: { "Content-Type": "application/json" },
      status: 200,
    });
  } catch (error) {
    const errorData = {
      connected: false,
      error: error instanceof Error ? error.message : 'Unknown error',
      timestamp: new Date().toISOString()
    };
    return new Response(JSON.stringify(errorData), {
      headers: { "Content-Type": "application/json" },
      status: 500,
    });
  }
}
