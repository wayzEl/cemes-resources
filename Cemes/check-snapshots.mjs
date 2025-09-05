#!/usr/bin/env node
import 'dotenv/config';
import { neon } from '@neondatabase/serverless';

const sql = neon(process.env.POSTGRES_URL || process.env.DATABASE_URL);

try {
  console.log('🔍 Checking snapshots data...');
  
  const totals = await sql`
    SELECT snapshot_date, 
           COUNT(*) as branch_count,
           SUM(collections) as total_collections, 
           SUM(disbursements) as total_disbursements 
    FROM daily_snapshots 
    WHERE snapshot_date IN ('2025-08-18', '2025-08-19') 
    GROUP BY snapshot_date 
    ORDER BY snapshot_date
  `;
  
  console.log('📊 Daily totals:');
  console.table(totals);
  
  const samples = await sql`
    SELECT branch_name, snapshot_date, collections, disbursements 
    FROM daily_snapshots 
    WHERE snapshot_date IN ('2025-08-18', '2025-08-19') 
      AND (collections > 0 OR disbursements > 0)
    ORDER BY collections DESC 
    LIMIT 5
  `;
  
  console.log('📈 Top 5 branches with data:');
  console.table(samples);
  
} catch (error) {
  console.error('❌ Error:', error.message);
}
