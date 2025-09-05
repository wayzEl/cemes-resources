import type { EventContext } from "@cloudflare/workers-types";
import { D1Storage, PostgresStorage } from "../../../../_shared/storage";
import { requireAuth } from "../../../../_shared/middleware";

export async function onRequestGet({ request, params, env }: EventContext<any, any, any>): Promise<Response> {
  if (!requireAuth(request)) {
    return new Response(JSON.stringify({ message: "Not authenticated" }), {
      status: 401,
      headers: { 
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Credentials": "true"
      },
    });
  }

  try {
    // Use PostgresStorage for production (where opening balances are stored)
    const usePostgres = !!(env.POSTGRES_URL || env.DATABASE_URL);
    const storage = usePostgres ? new PostgresStorage(env) : new D1Storage(env.DB);
    const { branchName, entityUnit } = params;
    const url = new URL(request.url);
    const targetDate = url.searchParams.get('date') ? new Date(url.searchParams.get('date')) : new Date();
    
    // @ts-ignore
    const dynamicBalance = await storage.calculateDynamicOpeningBalance(
      branchName as string, 
      parseInt(entityUnit as string), 
      targetDate
    );
    
    const data = { 
      branchName,
      entityUnit: parseInt(entityUnit as string),
      targetDate: targetDate.toISOString().split('T')[0],
      dynamicOpeningBalance: dynamicBalance
    };

    return new Response(JSON.stringify(data), {
      headers: { 
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Credentials": "true"
      },
    });
  } catch (error) {
    console.error('Error calculating dynamic opening balance:', error);
    return new Response(JSON.stringify({ 
      message: "Failed to calculate dynamic opening balance",
      error: error.message 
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

// Handle CORS preflight requests
export async function onRequestOptions({ request }: EventContext<any, any, any>): Promise<Response> {
  return new Response(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
      "Access-Control-Allow-Credentials": "true",
      "Access-Control-Max-Age": "86400",
    },
  });
}
