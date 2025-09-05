#!/usr/bin/env node
import { Pool } from 'pg';

const NEON_DATABASE_URL = "postgresql://neondb_owner:npg_o1OFW4VCmcrj@ep-cool-dust-abcqa7rx-pooler.eu-west-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require";

async function verifyInsertionResults() {
  const pool = new Pool({ connectionString: NEON_DATABASE_URL });
  
  console.log('🔍 VERIFYING INSERTION RESULTS FOR KASARANI');
  console.log('═'.repeat(50));
  
  try {
    // Check what data we have now vs before
    const datesOfInterest = ['2025-07-28', '2025-07-29', '2025-08-01', '2025-08-05'];
    
    for (const date of datesOfInterest) {
      console.log(`\n📅 ${date} - KASARANI Branch:`);
      
      // Collections
      const collectionsQuery = `
        SELECT 
          COUNT(*) as count,
          COALESCE(SUM(trans_amount::decimal), 0) as total,
          MIN(date_stored) as earliest_stored,
          MAX(date_stored) as latest_stored,
          COUNT(CASE WHEN date_stored > NOW() - INTERVAL '1 hour' THEN 1 END) as recent_inserts
        FROM collections 
        WHERE DATE(trans_time AT TIME ZONE 'UTC') = $1
          AND branch_name = 'KASARANI'
      `;
      
      const collectionsResult = await pool.query(collectionsQuery, [date]);
      const cRow = collectionsResult.rows[0];
      
      console.log(`   📊 Collections:`);
      console.log(`      Total: ${cRow.count} records = KES ${parseFloat(cRow.total).toLocaleString()}`);
      console.log(`      Recent inserts: ${cRow.recent_inserts} (last hour)`);
      console.log(`      Storage range: ${cRow.earliest_stored} to ${cRow.latest_stored}`);

      // Disbursements
      const disbursementsQuery = `
        SELECT 
          COUNT(*) as count,
          COALESCE(SUM(disbursed_amount::decimal), 0) as total,
          MIN(date_stored) as earliest_stored,
          MAX(date_stored) as latest_stored,
          COUNT(CASE WHEN date_stored > NOW() - INTERVAL '1 hour' THEN 1 END) as recent_inserts
        FROM disbursements 
        WHERE DATE(trans_time AT TIME ZONE 'UTC') = $1
          AND branch_name = 'KASARANI'
      `;
      
      const disbursementsResult = await pool.query(disbursementsQuery, [date]);
      const dRow = disbursementsResult.rows[0];
      
      console.log(`   💰 Disbursements:`);
      console.log(`      Total: ${dRow.count} records = KES ${parseFloat(dRow.total).toLocaleString()}`);
      console.log(`      Recent inserts: ${dRow.recent_inserts} (last hour)`);
      console.log(`      Storage range: ${dRow.earliest_stored} to ${dRow.latest_stored}`);
    }

    // Check for any API sync IDs that might indicate recent insertions
    console.log(`\n🔍 Checking for recent API sync records:`);
    
    const apiSyncQuery = `
      SELECT 
        'collections' as type,
        COUNT(*) as count,
        MIN(date_stored) as earliest,
        MAX(date_stored) as latest
      FROM collections 
      WHERE api_sync_id LIKE 'cemes_%'
        AND branch_name = 'KASARANI'
        AND date_stored > NOW() - INTERVAL '2 hours'
      UNION ALL
      SELECT 
        'disbursements' as type,
        COUNT(*) as count,
        MIN(date_stored) as earliest,
        MAX(date_stored) as latest
      FROM disbursements 
      WHERE api_sync_id LIKE 'cemes_%'
        AND branch_name = 'KASARANI'
        AND date_stored > NOW() - INTERVAL '2 hours'
    `;
    
    const apiSyncResult = await pool.query(apiSyncQuery);
    apiSyncResult.rows.forEach(row => {
      if (row.count > 0) {
        console.log(`   ${row.type}: ${row.count} records inserted between ${row.earliest} and ${row.latest}`);
      } else {
        console.log(`   ${row.type}: No recent API sync records found`);
      }
    });
    
  } catch (error) {
    console.error('❌ Verification failed:', error.message);
  } finally {
    await pool.end();
  }
}

verifyInsertionResults();
