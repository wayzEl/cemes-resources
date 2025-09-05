#!/usr/bin/env node
import { Pool } from 'pg';

const NEON_DATABASE_URL = "postgresql://neondb_owner:npg_o1OFW4VCmcrj@ep-cool-dust-abcqa7rx-pooler.eu-west-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require";

async function checkJuly28Fix() {
  const pool = new Pool({ connectionString: NEON_DATABASE_URL });
  
  console.log('🔍 Checking July 28th fix results...\n');
  
  try {
    // Check recent disbursements for KASARANI
    const recentQuery = `
      SELECT 
        COUNT(*) as count,
        COALESCE(SUM(disbursed_amount::decimal), 0) as total,
        trans_time,
        disbursed_amount,
        api_sync_id,
        date_stored
      FROM disbursements 
      WHERE branch_name = 'KASARANI'
        AND date_stored > NOW() - INTERVAL '2 hours'
      ORDER BY date_stored DESC
      LIMIT 10
    `;
    
    const recentResult = await pool.query(recentQuery);
    console.log('🕐 Recent disbursements (last 2 hours):');
    if (recentResult.rows.length > 0) {
      recentResult.rows.forEach((row, i) => {
        console.log(`   [${i+1}] ${row.trans_time} = KES ${row.disbursed_amount} (stored: ${row.date_stored}, sync: ${row.api_sync_id})`);
      });
      console.log(`   Total: ${recentResult.rows[0].count} records = KES ${parseFloat(recentResult.rows[0].total).toLocaleString()}`);
    } else {
      console.log('   ❌ No recent disbursements found');
    }

    // Check ALL disbursements for July 28th KASARANI
    const july28Query = `
      SELECT 
        COUNT(*) as count,
        COALESCE(SUM(disbursed_amount::decimal), 0) as total,
        MIN(date_stored) as earliest_stored,
        MAX(date_stored) as latest_stored,
        COUNT(CASE WHEN api_sync_id LIKE 'reconcile_%' THEN 1 END) as reconcile_records
      FROM disbursements 
      WHERE branch_name = 'KASARANI'
        AND DATE(trans_time AT TIME ZONE 'UTC') = '2025-07-28'
    `;
    
    const july28Result = await pool.query(july28Query);
    const row = july28Result.rows[0];
    
    console.log('\n📅 ALL July 28th KASARANI disbursements:');
    console.log(`   Total: ${row.count} records = KES ${parseFloat(row.total).toLocaleString()}`);
    console.log(`   Reconcile records: ${row.reconcile_records} (with reconcile_ sync ID)`);
    console.log(`   Storage range: ${row.earliest_stored} to ${row.latest_stored}`);

    // Check if timestamps are being stored correctly
    const timestampQuery = `
      SELECT 
        trans_time,
        disbursed_amount,
        api_sync_id,
        date_stored,
        EXTRACT(EPOCH FROM trans_time) * 1000 as timestamp_ms
      FROM disbursements 
      WHERE branch_name = 'KASARANI'
        AND api_sync_id LIKE 'reconcile_%'
      ORDER BY date_stored DESC
      LIMIT 5
    `;
    
    const timestampResult = await pool.query(timestampQuery);
    console.log('\n🕐 Recently inserted records with timestamps:');
    if (timestampResult.rows.length > 0) {
      timestampResult.rows.forEach((row, i) => {
        console.log(`   [${i+1}] ${row.trans_time} (${row.timestamp_ms}ms) = KES ${row.disbursed_amount}`);
        console.log(`        API Sync: ${row.api_sync_id}, Stored: ${row.date_stored}`);
      });
    } else {
      console.log('   ❌ No reconcile records found');
    }
    
  } catch (error) {
    console.error('❌ Check failed:', error.message);
  } finally {
    await pool.end();
  }
}

checkJuly28Fix();
