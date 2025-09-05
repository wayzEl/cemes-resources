import type { EventContext } from "@cloudflare/workers-types";
import { D1Storage } from "../../_shared/storage";

export async function onRequestGet({ env }: EventContext<any, any, any>): Promise<Response> {
  try {
    const storage = new D1Storage(env.DB);
    const agents = await storage.getAllAgents();
    return new Response(JSON.stringify(agents), {
      headers: { "Content-Type": "application/json" },
    });
  } catch (error) {
    return new Response(JSON.stringify({ message: "Failed to fetch agents" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}
