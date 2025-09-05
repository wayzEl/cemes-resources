import type { EventContext } from "@cloudflare/workers-types";

export async function onRequestPost({ request, env }: EventContext<any, any, any>): Promise<Response> {
  // Mock logout - always succeed
  return new Response(JSON.stringify({
    success: true
  }), {
    headers: {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*'
    }
  });
}