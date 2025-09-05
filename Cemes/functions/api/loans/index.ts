import type { EventContext } from "@cloudflare/workers-types";
import { D1Storage } from "../../_shared/storage";

export async function onRequestGet(context: EventContext<any, any, any>): Promise<Response> {
  try {
    const storage = new D1Storage(context.env.DB);
    // @ts-ignore
    const loans = await storage.getAllLoans();
    return new Response(JSON.stringify(loans), {
      headers: { "Content-Type": "application/json" },
    });
  } catch (error) {
    return new Response(JSON.stringify({ message: "Failed to fetch loans" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}
