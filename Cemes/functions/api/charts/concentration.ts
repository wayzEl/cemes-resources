import type { EventContext } from "@cloudflare/workers-types";

export async function onRequestGet(context: EventContext<any, any, any>): Promise<Response> {
  try {
    const data = [
      { name: 'Top 10%', value: 38, amount: 247000000 },
      { name: 'Others', value: 62, amount: 403000000 }
    ];
    return new Response(JSON.stringify(data), {
      headers: { "Content-Type": "application/json" },
      status: 200,
    });
  } catch (error) {
    const errorData = { message: "Failed to fetch concentration data" };
    return new Response(JSON.stringify(errorData), {
      headers: { "Content-Type": "application/json" },
      status: 500,
    });
  }
}
