import type { EventContext } from "@cloudflare/workers-types";
import { Pool } from 'pg';

export async function onRequestGet({ request, env }: EventContext<any, any, any>): Promise<Response> {
  try {
    if (!env.POSTGRES_URL) {
      return new Response(JSON.stringify({ error: "POSTGRES_URL not found" }), { status: 500 });
    }

    const pool = new Pool({ connectionString: env.POSTGRES_URL });
    
    // Test the connection with a simple query
    const result = await pool.query(`
      SELECT 
        'collections' as table_name,
        COUNT(*) as record_count,
        MAX(trans_time::date) as latest_date
      FROM collections 
      UNION ALL
      SELECT 
        'disbursements' as table_name,
        COUNT(*) as record_count,
        MAX(trans_time::date) as latest_date
      FROM disbursements
      UNION ALL
      SELECT 
        'withdrawals' as table_name,
        COUNT(*) as record_count,
        MAX(create_date::date) as latest_date
      FROM withdrawals
    `);

    await pool.end();

    return new Response(JSON.stringify({
      success: true,
      data: result.rows,
      timestamp: new Date().toISOString()
    }, null, 2), {
      headers: { 'Content-Type': 'application/json' }
    });

  } catch (error: any) {
    return new Response(JSON.stringify({
      success: false,
      error: error.message,
      stack: error.stack,
      timestamp: new Date().toISOString()
    }, null, 2), {
      headers: { 'Content-Type': 'application/json' },
      status: 500
    });
  }
}