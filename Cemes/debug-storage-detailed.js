#!/usr/bin/env node
import { Pool } from 'pg';

const NEON_DATABASE_URL = "postgresql://neondb_owner:npg_o1OFW4VCmcrj@ep-cool-dust-abcqa7rx-pooler.eu-west-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require";

async function debugStorageDetailed() {
  const pool = new Pool({ connectionString: NEON_DATABASE_URL });
  
  console.log('🐛 Detailed debugging of storage query logic...\n');
  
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
    
    // Test collections query EXACTLY as storage.ts does it
    const collectionsQuery = `
      SELECT 
        COUNT(*) as count,
        COALESCE(SUM(trans_amount::decimal), 0) as total,
        trans_time,
        trans_amount,
        branch_name
      FROM collections 
      WHERE EXTRACT(EPOCH FROM trans_time) * 1000 >= $1
        AND EXTRACT(EPOCH FROM trans_time) * 1000 <= $2
        AND branch_name = $3
      ORDER BY trans_time DESC
    `;
    
    const collectionsResult = await pool.query(collectionsQuery, [
      dayStart.getTime(), 
      dayEnd.getTime(), 
      branchName
    ]);
    
    console.log('🔍 Collections query result:');
    console.log('Query:', collectionsQuery.replace(/\s+/g, ' ').trim());
    console.log('Parameters:', [dayStart.getTime(), dayEnd.getTime(), branchName]);
    console.log(`Count: ${collectionsResult.rows[0]?.count || 0}`);
    console.log(`Total: KES ${parseFloat(collectionsResult.rows[0]?.total || 0).toLocaleString()}`);
    
    if (collectionsResult.rows.length > 1) {
      console.log('Sample records:');
      collectionsResult.rows.slice(0, 3).forEach((row, i) => {
        if (row.trans_time) {
          console.log(`   [${i+1}] ${row.trans_time} = KES ${row.trans_amount} (${row.branch_name})`);
        }
      });
    }

    // Test disbursements query EXACTLY as storage.ts does it
    const disbursementsQuery = `
      SELECT 
        COUNT(*) as count,
        COALESCE(SUM(disbursed_amount::decimal), 0) as total,
        trans_time,
        disbursed_amount,
        branch_name
      FROM disbursements 
      WHERE EXTRACT(EPOCH FROM trans_time) * 1000 >= $1
        AND EXTRACT(EPOCH FROM trans_time) * 1000 <= $2
        AND branch_name = $3
      ORDER BY trans_time DESC
    `;
    
    const disbursementsResult = await pool.query(disbursementsQuery, [
      dayStart.getTime(), 
      dayEnd.getTime(), 
      branchName
    ]);
    
    console.log('\n💰 Disbursements query result:');
    console.log('Query:', disbursementsQuery.replace(/\s+/g, ' ').trim());
    console.log('Parameters:', [dayStart.getTime(), dayEnd.getTime(), branchName]);
    console.log(`Count: ${disbursementsResult.rows[0]?.count || 0}`);
    console.log(`Total: KES ${parseFloat(disbursementsResult.rows[0]?.total || 0).toLocaleString()}`);
    
    if (disbursementsResult.rows.length > 1) {
      console.log('Sample records:');
      disbursementsResult.rows.slice(0, 3).forEach((row, i) => {
        if (row.trans_time) {
          console.log(`   [${i+1}] ${row.trans_time} = KES ${row.disbursed_amount} (${row.branch_name})`);
        }
      });
    }
    
  } catch (error) {
    console.error('❌ Debug query failed:', error);
  } finally {
    await pool.end();
  }
}

debugStorageDetailed();
