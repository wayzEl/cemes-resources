import type { EventContext } from "@cloudflare/workers-types";
import { Pool } from 'pg';

export async function onRequestPost({ request, env }: EventContext<any, any, any>): Promise<Response> {
  try {
    const pool = new Pool({ connectionString: env.POSTGRES_URL });
    
    // First, let's see what we're dealing with
    const beforeCleanup = await pool.query(`
      SELECT 
        'collections' as table_name,
        COUNT(*) as count_before,
        SUM(trans_amount) as sum_before
      FROM collections 
      WHERE trans_time::date = '2025-08-06'
      UNION ALL
      SELECT 
        'disbursements' as table_name,
        COUNT(*) as count_before,
        SUM(disbursed_amount) as sum_before
      FROM disbursements 
      WHERE trans_time::date = '2025-08-06'
      UNION ALL
      SELECT 
        'withdrawals' as table_name,
        COUNT(*) as count_before,
        SUM(amount) as sum_before
      FROM withdrawals 
      WHERE create_date::date = '2025-08-06'
    `);

    // Delete all August 6th data - we'll re-import clean data
    const deleteCollections = await pool.query(`
      DELETE FROM collections WHERE trans_time::date = '2025-08-06'
    `);
    
    const deleteDisbursements = await pool.query(`
      DELETE FROM disbursements WHERE trans_time::date = '2025-08-06'
    `);
    
    const deleteWithdrawals = await pool.query(`
      DELETE FROM withdrawals WHERE create_date::date = '2025-08-06'
    `);

    // Also clean up daily snapshots for August 6th
    const deleteSnapshots = await pool.query(`
      DELETE FROM daily_snapshots WHERE snapshot_date = '2025-08-06'
    `);

    await pool.end();

    return new Response(JSON.stringify({
      success: true,
      message: "August 6th data cleaned up successfully",
      beforeCleanup: beforeCleanup.rows,
      deletedRecords: {
        collections: deleteCollections.rowCount,
        disbursements: deleteDisbursements.rowCount,
        withdrawals: deleteWithdrawals.rowCount,
        snapshots: deleteSnapshots.rowCount
      },
      nextStep: "Run trigger-update to import clean data",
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