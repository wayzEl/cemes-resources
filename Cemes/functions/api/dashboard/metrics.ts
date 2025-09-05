import type { EventContext } from "@cloudflare/workers-types";
import { D1Storage, PostgresStorage } from "../../_shared/storage";

export async function onRequestGet({ request, env }: EventContext<any, any, any>): Promise<Response> {
  try {
    // Use the same conditional pattern as other working endpoints
    const usePostgres = !!(env.POSTGRES_URL || env.DATABASE_URL);
    const storage = usePostgres ? new PostgresStorage(env) : new D1Storage(env.DB);
    
    const url = new URL(request.url);
    const branchName = url.searchParams.get('branch') || undefined;
    const metrics = await storage.getDashboardMetrics(branchName);
    return new Response(JSON.stringify(metrics), {
      headers: { "Content-Type": "application/json" },
    });
  } catch (error) {
    console.error("Dashboard metrics error:", error);
    return new Response(JSON.stringify({ message: "Failed to fetch dashboard metrics", error: error.message }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}
