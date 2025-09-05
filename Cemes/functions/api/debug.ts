import type { EventContext } from "@cloudflare/workers-types";

export async function onRequest(context: EventContext<any, any, any>): Promise<Response> {
  console.log("DEBUG FUNCTION HIT");
  const data = { message: "Debug function is working!" };
  return new Response(JSON.stringify(data), {
    headers: { "Content-Type": "application/json" },
    status: 200,
  });
}
