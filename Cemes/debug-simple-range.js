#!/usr/bin/env node
import { Pool } from 'pg';

const NEON_DATABASE_URL = "postgresql://neondb_owner:npg_o1OFW4VCmcrj@ep-cool-dust-abcqa7rx-pooler.eu-west-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require";

async function debugSimpleRange() {
  const pool = new Pool({ connectionString: NEON_DATABASE_URL });
  
  console.log('🐛 Testing timestamp range queries...\n');
  
  try {
    // Test the EXACT query logic from storage.ts
    const dayStr = '2025-08-03';
    const dayStart = new Date(`${dayStr}T00:00:00.000Z`);
    const dayEnd = new Date(`${dayStr}T23:59:59.999Z`);
    const branchName = 'BISIL';
    
    console.log(`📅 Date range: ${dayStart.toISOString()} to ${dayEnd.toISOString()}`);
    console.log(`📅 Start timestamp (ms): ${dayStart.getTime()}`);
    console.log(`📅 End timestamp (ms): ${dayEnd.getTime()}`);
    console.log(`🏢 Branch: ${branchName}\n`);
    
    // Test collections with simple count and sum
    const collectionsQuery = `
      SELECT 
        COUNT(*) as count,
        COALESCE(SUM(trans_amount::decimal), 0) as total
      FROM collections 
      WHERE EXTRACT(EPOCH FROM trans_time) * 1000 >= $1
        AND EXTRACT(EPOCH FROM trans_time) * 1000 <= $2
        AND branch_name = $3
    `;
    
    const collectionsResult = await pool.query(collectionsQuery, [
      dayStart.getTime(), 
      dayEnd.getTime(), 
      branchName
    ]);
    
    console.log('🔍 Collections query with timestamp range:');
    console.log(`Count: ${collectionsResult.rows[0]?.count || 0}`);
    console.log(`Total: KES ${parseFloat(collectionsResult.rows[0]?.total || 0).toLocaleString()}`);
    
    // Test disbursements with simple count and sum
    const disbursementsQuery = `
      SELECT 
        COUNT(*) as count,
        COALESCE(SUM(disbursed_amount::decimal), 0) as total
      FROM disbursements 
      WHERE EXTRACT(EPOCH FROM trans_time) * 1000 >= $1
        AND EXTRACT(EPOCH FROM trans_time) * 1000 <= $2
        AND branch_name = $3
    `;
    
    const disbursementsResult = await pool.query(disbursementsQuery, [
      dayStart.getTime(), 
      dayEnd.getTime(), 
      branchName
    ]);
    
    console.log('\n💰 Disbursements query with timestamp range:');
    console.log(`Count: ${disbursementsResult.rows[0]?.count || 0}`);
    console.log(`Total: KES ${parseFloat(disbursementsResult.rows[0]?.total || 0).toLocaleString()}`);
    
    // Compare with simple date filtering
    console.log('\n🔍 Compare with date-based filtering:');
    const simpleDateQuery = `
      SELECT 
        'collections' as type,
        COUNT(*) as count,
        COALESCE(SUM(trans_amount::decimal), 0) as total
      FROM collections 
      WHERE DATE(trans_time AT TIME ZONE 'UTC') = '2025-08-03'
        AND branch_name = 'BISIL'
      UNION ALL
      SELECT 
        'disbursements' as type,
        COUNT(*) as count,
        COALESCE(SUM(disbursed_amount::decimal), 0) as total
      FROM disbursements 
      WHERE DATE(trans_time AT TIME ZONE 'UTC') = '2025-08-03'
        AND branch_name = 'BISIL'
    `;
    
    const simpleDateResult = await pool.query(simpleDateQuery);
    simpleDateResult.rows.forEach(row => {
      console.log(`   ${row.type}: ${row.count} records, KES ${parseFloat(row.total).toLocaleString()}`);
    });
    
  } catch (error) {
    console.error('❌ Debug query failed:', error.message);
  } finally {
    await pool.end();
  }
}

debugSimpleRange();
