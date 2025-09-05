#!/usr/bin/env node
import { Pool } from 'pg';

const NEON_DATABASE_URL = "postgresql://neondb_owner:npg_o1OFW4VCmcrj@ep-cool-dust-abcqa7rx-pooler.eu-west-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require";

async function debugStorageQuery() {
  const pool = new Pool({ connectionString: NEON_DATABASE_URL });
  
  console.log('🐛 Debugging storage query logic for Aug 3rd...\n');
  
  try {
    // Replicate the exact query logic from the comparison code
    const dayStr = '2025-08-03';
    const dayUTCNoon = new Date(`${dayStr}T12:00:00Z`);
    console.log(`📅 Input date: ${dayStr}`);
    console.log(`📅 dayUTCNoon: ${dayUTCNoon.toISOString()}`);
    console.log(`📅 Start timestamp (ms): ${dayUTCNoon.getTime()}`);
    console.log(`📅 End timestamp (ms): ${dayUTCNoon.getTime()}`);
    
    // Test collections query with millisecond timestamps
    const collectionsQuery = `
      SELECT 
        COUNT(*) as count,
        COALESCE(SUM(trans_amount::decimal), 0) as total,
        MIN(trans_time) as earliest,
        MAX(trans_time) as latest,
        MIN(EXTRACT(EPOCH FROM trans_time) * 1000) as earliest_ms,
        MAX(EXTRACT(EPOCH FROM trans_time) * 1000) as latest_ms
      FROM collections 
      WHERE branch_name = 'BISIL'
        AND EXTRACT(EPOCH FROM trans_time) * 1000 >= $1
        AND EXTRACT(EPOCH FROM trans_time) * 1000 <= $2
    `;
    
    const result = await pool.query(collectionsQuery, [dayUTCNoon.getTime(), dayUTCNoon.getTime()]);
    console.log('\n🔍 Collections query with exact UTC noon timestamp match:');
    console.log('Query:', collectionsQuery.replace(/\s+/g, ' '));
    console.log('Parameters:', [dayUTCNoon.getTime(), dayUTCNoon.getTime()]);
    console.log('Result:', result.rows[0]);
    
    // Check what timestamps actually exist for Aug 3rd
    const timestampQuery = `
      SELECT 
        trans_time,
        EXTRACT(EPOCH FROM trans_time) * 1000 as timestamp_ms,
        trans_amount
      FROM collections 
      WHERE branch_name = 'BISIL'
        AND DATE(trans_time AT TIME ZONE 'UTC') = '2025-08-03'
      ORDER BY trans_time
    `;
    
    const timestampResult = await pool.query(timestampQuery);
    console.log('\n🕐 Actual timestamps in BISIL collections for Aug 3rd:');
    timestampResult.rows.forEach((row, i) => {
      console.log(`   [${i+1}] ${row.trans_time} (${row.timestamp_ms}ms) = KES ${row.trans_amount}`);
    });
    
  } catch (error) {
    console.error('❌ Debug query failed:', error);
  } finally {
    await pool.end();
  }
}

debugStorageQuery();
