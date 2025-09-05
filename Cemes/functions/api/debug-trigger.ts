import type { EventContext } from "@cloudflare/workers-types";
import { Pool } from 'pg';

export async function onRequestPost({ request, env }: EventContext<any, any, any>): Promise<Response> {
  try {
    if (!env.POSTGRES_URL) {
      return new Response(JSON.stringify({ error: "POSTGRES_URL not found" }), { status: 500 });
    }

    // Test the database connection
    const pool = new Pool({ connectionString: env.POSTGRES_URL });
    
    // First check what data we actually have
    const currentData = await pool.query(`
      SELECT 
        'collections' as table_name,
        COUNT(*) as record_count,
        MAX(trans_time) as latest_timestamp,
        MAX(trans_time::date) as latest_date
      FROM collections 
      UNION ALL
      SELECT 
        'disbursements' as table_name,
        COUNT(*) as record_count,
        MAX(trans_time) as latest_timestamp,
        MAX(trans_time::date) as latest_date
      FROM disbursements
      UNION ALL
      SELECT 
        'withdrawals' as table_name,
        COUNT(*) as record_count,
        MAX(create_date) as latest_timestamp,
        MAX(create_date::date) as latest_date
      FROM withdrawals
    `);

    // Test fetching from the external API
    let externalData = { error: "Not tested" };
    try {
      // Login to mybranch portal
      const loginResponse = await fetch('https://mybranch.cemesportal.com/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: "TestInvestor", password: "@Cemes2030." }),
      });

      let sessionCookies = '';
      if (loginResponse.ok) {
        const setCookieHeaders = loginResponse.headers.get('set-cookie');
        if (setCookieHeaders) {
          sessionCookies = setCookieHeaders.split(';')[0];
        }
      }

      // Test fetching collections
      const collectionsResponse = await fetch('https://mybranch.cemesportal.com/api/cemes/collections-today', {
        headers: { 'Cookie': sessionCookies },
      });

      if (collectionsResponse.ok) {
        const collectionsData = await collectionsResponse.json();
        externalData = {
          collectionsCount: Array.isArray(collectionsData) ? collectionsData.length : 0,
          sampleRecord: Array.isArray(collectionsData) ? collectionsData[0] : null
        };
      } else {
        externalData = { error: `External API failed: ${collectionsResponse.status}` };
      }
    } catch (error: any) {
      externalData = { error: `External API error: ${error.message}` };
    }

    await pool.end();

    return new Response(JSON.stringify({
      success: true,
      currentDbData: currentData.rows,
      externalApiData: externalData,
      timestamp: new Date().toISOString()
    }, null, 2), {
      headers: { 'Content-Type': 'application/json' }
    });

  } catch (error: any) {
    return new Response(JSON.stringify({
      success: false,
      error: error.message,
      timestamp: new Date().toISOString()
    }, null, 2), { status: 500 });
  }
}