#!/usr/bin/env node
import { Pool } from 'pg';

const NEON_DATABASE_URL = "postgresql://neondb_owner:npg_o1OFW4VCmcrj@ep-cool-dust-abcqa7rx-pooler.eu-west-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require";

async function checkFixSimple() {
  const pool = new Pool({ connectionString: NEON_DATABASE_URL });
  
  console.log('🔍 Checking if July 28th disbursements were inserted...\n');
  
  try {
    // Simple count and total for July 28th KASARANI disbursements
    const query = `
      SELECT 
        COUNT(*) as count,
        COALESCE(SUM(disbursed_amount::decimal), 0) as total
      FROM disbursements 
      WHERE branch_name = 'KASARANI'
        AND DATE(trans_time AT TIME ZONE 'UTC') = '2025-07-28'
    `;
    
    const result = await pool.query(query);
    const row = result.rows[0];
    
    console.log('📅 July 28th KASARANI disbursements:');
    console.log(`   Records: ${row.count}`);
    console.log(`   Total: KES ${parseFloat(row.total).toLocaleString()}`);

    // Check for reconcile records specifically
    const reconcileQuery = `
      SELECT COUNT(*) as count
      FROM disbursements 
      WHERE branch_name = 'KASARANI'
        AND api_sync_id LIKE 'reconcile_%'
    `;
    
    const reconcileResult = await pool.query(reconcileQuery);
    console.log(`   Reconcile records: ${reconcileResult.rows[0].count}`);

    if (row.count > 0 && parseFloat(row.total) > 0) {
      console.log('\n✅ SUCCESS: Disbursements found in database!');
    } else {
      console.log('\n❌ ISSUE: No disbursements found for July 28th');
    }
    
  } catch (error) {
    console.error('❌ Check failed:', error.message);
  } finally {
    await pool.end();
  }
}

checkFixSimple();
