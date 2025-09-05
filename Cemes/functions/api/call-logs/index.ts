import type { EventContext } from "@cloudflare/workers-types";
import { D1Storage } from "../../_shared/storage";

export async function onRequestGet({ request, env }: EventContext<any, any, any>): Promise<Response> {
  try {
    const storage = new D1Storage(env.DB);
    const url = new URL(request.url);
    const limit = url.searchParams.get('limit') ? parseInt(url.searchParams.get('limit')) : 50;
    const logs = await storage.getRecentCallLogs(limit);
    return new Response(JSON.stringify(logs), {
      headers: { "Content-Type": "application/json" },
    });
  } catch (error) {
    return new Response(JSON.stringify({ message: "Failed to fetch call logs" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}
