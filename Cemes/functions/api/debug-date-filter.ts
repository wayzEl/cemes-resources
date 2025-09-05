import type { EventContext } from "@cloudflare/workers-types";
import { Pool } from 'pg';

export async function onRequestGet({ request, env }: EventContext<any, any, any>): Promise<Response> {
  try {
    const pool = new Pool({ connectionString: env.POSTGRES_URL });
    
    // Test what the current date filtering is doing
    const today = new Date();
    const startOfDay = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    const endOfDay = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 23, 59, 59);
    
    // Check what date range we're actually filtering for
    const dateTest = await pool.query(`
      SELECT 
        $1::text as start_date_param,
        $2::text as end_date_param,
        $1::date as start_date_cast,
        $2::date as end_date_cast,
        CURRENT_DATE as db_current_date,
        NOW() as db_now
    `, [startOfDay.toISOString().split('T')[0], endOfDay.toISOString().split('T')[0]]);

    // Check how many records match our date filter
    const countTest = await pool.query(`
      SELECT 
        COUNT(*) as filtered_count,
        SUM(trans_amount) as filtered_sum,
        MIN(trans_time) as min_time,
        MAX(trans_time) as max_time
      FROM collections 
      WHERE trans_time::date >= $1::date 
        AND trans_time::date <= $2::date
    `, [startOfDay.toISOString().split('T')[0], endOfDay.toISOString().split('T')[0]]);

    // Check what records we actually have for today specifically
    const todaySpecific = await pool.query(`
      SELECT 
        COUNT(*) as today_count,
        SUM(trans_amount) as today_sum,
        MIN(trans_time) as min_time,
        MAX(trans_time) as max_time
      FROM collections 
      WHERE trans_time::date = CURRENT_DATE
    `);

    // Check all unique dates we have
    const allDates = await pool.query(`
      SELECT 
        trans_time::date as date_val,
        COUNT(*) as count,
        SUM(trans_amount) as sum
      FROM collections 
      GROUP BY trans_time::date
      ORDER BY date_val DESC
      LIMIT 10
    `);

    await pool.end();

    return new Response(JSON.stringify({
      dateParams: dateTest.rows[0],
      filteredQuery: countTest.rows[0],
      todaySpecific: todaySpecific.rows[0],
      recentDates: allDates.rows,
      jsDate: {
        today: today.toISOString(),
        startOfDay: startOfDay.toISOString(),
        endOfDay: endOfDay.toISOString()
      }
    }, null, 2), {
      headers: { 'Content-Type': 'application/json' }
    });

  } catch (error: any) {
    return new Response(JSON.stringify({
      error: error.message,
      stack: error.stack
    }, null, 2), { status: 500 });
  }
}