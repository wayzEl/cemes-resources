import type { EventContext } from "@cloudflare/workers-types";

export async function onRequestGet({ request, env }: EventContext<any, any, any>): Promise<Response> {
  const envInfo = {
    hasPostgresUrl: !!env.POSTGRES_URL,
    postgresUrlLength: env.POSTGRES_URL ? env.POSTGRES_URL.length : 0,
    postgresUrlPrefix: env.POSTGRES_URL ? env.POSTGRES_URL.substring(0, 30) + '...' : 'undefined',
    allEnvKeys: Object.keys(env),
    timestamp: new Date().toISOString()
  };

  return new Response(JSON.stringify(envInfo, null, 2), {
    headers: { 'Content-Type': 'application/json' }
  });
}