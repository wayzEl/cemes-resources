#!/usr/bin/env node
import { Pool } from 'pg';

const NEON_DATABASE_URL = "postgresql://neondb_owner:npg_o1OFW4VCmcrj@ep-cool-dust-abcqa7rx-pooler.eu-west-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require";

async function checkAug3Data() {
  const pool = new Pool({ connectionString: NEON_DATABASE_URL });
  
  console.log('🔍 Checking Internal DB for August 3rd, 2025 data...\n');
  
  try {
    // Check collections for Aug 3rd, BISIL branch
    const collectionsQuery = `
      SELECT 
        COUNT(*) as count,
        COALESCE(SUM(trans_amount::decimal), 0) as total_amount,
        branch_name,
        DATE(trans_time AT TIME ZONE 'UTC') as date
      FROM collections 
      WHERE DATE(trans_time AT TIME ZONE 'UTC') = '2025-08-03'
        AND branch_name = 'BISIL'
      GROUP BY branch_name, DATE(trans_time AT TIME ZONE 'UTC')
    `;
    
    const collectionsResult = await pool.query(collectionsQuery);
    console.log('📊 Collections for BISIL on 2025-08-03:');
    if (collectionsResult.rows.length > 0) {
      const row = collectionsResult.rows[0];
      console.log(`   Records: ${row.count}`);
      console.log(`   Total: KES ${parseFloat(row.total_amount).toLocaleString()}`);
      console.log(`   Branch: ${row.branch_name}`);
      console.log(`   Date: ${row.date}`);
    } else {
      console.log('   ❌ No collections found');
    }

    // Check disbursements for Aug 3rd, BISIL branch  
    const disbursementsQuery = `
      SELECT 
        COUNT(*) as count,
        COALESCE(SUM(disbursed_amount::decimal), 0) as total_amount,
        branch_name,
        DATE(trans_time AT TIME ZONE 'UTC') as date
      FROM disbursements 
      WHERE DATE(trans_time AT TIME ZONE 'UTC') = '2025-08-03'
        AND branch_name = 'BISIL'
      GROUP BY branch_name, DATE(trans_time AT TIME ZONE 'UTC')
    `;
    
    const disbursementsResult = await pool.query(disbursementsQuery);
    console.log('\n💰 Disbursements for BISIL on 2025-08-03:');
    if (disbursementsResult.rows.length > 0) {
      const row = disbursementsResult.rows[0];
      console.log(`   Records: ${row.count}`);
      console.log(`   Total: KES ${parseFloat(row.total_amount).toLocaleString()}`);
      console.log(`   Branch: ${row.branch_name}`);
      console.log(`   Date: ${row.date}`);
    } else {
      console.log('   ❌ No disbursements found');
    }

    // Check if there's ANY data for Aug 3rd (any branch)
    const anyDataQuery = `
      SELECT 
        'collections' as type,
        COUNT(*) as count,
        COALESCE(SUM(trans_amount::decimal), 0) as total
      FROM collections 
      WHERE DATE(trans_time AT TIME ZONE 'UTC') = '2025-08-03'
      UNION ALL
      SELECT 
        'disbursements' as type,
        COUNT(*) as count,
        COALESCE(SUM(disbursed_amount::decimal), 0) as total
      FROM disbursements 
      WHERE DATE(trans_time AT TIME ZONE 'UTC') = '2025-08-03'
    `;
    
    const anyDataResult = await pool.query(anyDataQuery);
    console.log('\n🔍 Total data for 2025-08-03 (all branches):');
    anyDataResult.rows.forEach(row => {
      console.log(`   ${row.type}: ${row.count} records, KES ${parseFloat(row.total).toLocaleString()}`);
    });

  } catch (error) {
    console.error('❌ Database query failed:', error);
  } finally {
    await pool.end();
  }
}

checkAug3Data();
