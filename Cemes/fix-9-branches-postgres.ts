#!/usr/bin/env tsx

/*
  Fix 9 Specific Problematic Branches in PostgreSQL
  
  Target branches with 100% missing data:
  BISIL, KAGIO, KENOL, LITEIN, LOITOKTOK, MLOLONGO, Maralal, Ngong, Ugunja
*/

import 'dotenv/config';
import { cemesApi } from './functions/_shared/cemes-api.js';
import { Pool } from 'pg';

if (typeof fetch === 'undefined') {
  const nodeFetch = await import('node-fetch');
  (global as any).fetch = (nodeFetch as any).default;
}

const POSTGRES_URL = process.env.POSTGRES_URL || process.env.DATABASE_URL;

// The 9 branches with 100% missing data (exact names from comparison output)
const PROBLEM_BRANCHES = [
  'BISIL', 'KAGIO', 'KENOL', 'LITEIN', 'LOITOKTOK', 
  'MLOLONGO', 'Maralal', 'Ngong', 'Ugunja'
];

// Date range where issues occur
const START_DATE = '2025-08-06';
const END_DATE = '2025-08-16';

function generateDateRange(startDate: string, endDate: string): string[] {
  const dates: string[] = [];
  const start = new Date(startDate);
  const end = new Date(endDate);
  
  for (let d = new Date(start); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
    dates.push(d.toISOString().split('T')[0]);
  }
  
  return dates;
}

async function fixBranchData(pool: Pool, branch: string, date: string): Promise<{collections: number, disbursements: number}> {
  console.log(`🔧 Fixing ${branch} for ${date}...`);
  
  const dayUTCNoon = new Date(`${date}T12:00:00Z`);
  
  try {
    // Get CEMES data for this branch and date
    const [collectionsRes, disbursementsRes] = await Promise.all([
      cemesApi.getCollectionsToday(branch.trim(), dayUTCNoon, dayUTCNoon),
      cemesApi.getDisbursementsToday(branch.trim(), dayUTCNoon, dayUTCNoon)
    ]);

    if (!collectionsRes.success || !disbursementsRes.success) {
      console.error(`❌ CEMES API failed for ${branch}: ${collectionsRes.error || disbursementsRes.error}`);
      return {collections: 0, disbursements: 0};
    }

    const cemesCollections = collectionsRes.data || [];
    const cemesDisbursements = disbursementsRes.data || [];
    
    console.log(`  📊 Found ${cemesCollections.length} collections, ${cemesDisbursements.length} disbursements`);

    if (cemesCollections.length === 0 && cemesDisbursements.length === 0) {
      console.log(`  ⏭️  No data for ${branch} on ${date}`);
      return {collections: 0, disbursements: 0};
    }

    // Clear existing data for this branch and date first
    await pool.query(`
      DELETE FROM collections 
      WHERE branch_name = $1 AND DATE(trans_time AT TIME ZONE 'UTC') = $2
    `, [branch.trim(), date]);
    
    await pool.query(`
      DELETE FROM disbursements 
      WHERE branch_name = $1 AND DATE(trans_time AT TIME ZONE 'UTC') = $2
    `, [branch.trim(), date]);

    let collectionsInserted = 0;
    let disbursementsInserted = 0;

    // Insert collections
    for (const record of cemesCollections) {
      try {
        await pool.query(`
          INSERT INTO collections (
            entity_unit, ro, branch_name, trans_amount, 
            trans_time, loan_id, date_stored, api_sync_id
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        `, [
          Number(record.entityUnit || 0),
          record.ro || 'Unknown RO',
          branch.trim(),
          Number(record.transAmount || 0),
          new Date(record.transTime),
          Number(record.loanId || 0),
          new Date(),
          `branch_fix_${branch.toLowerCase().replace(/\s/g, '')}_${date}_c_${collectionsInserted}_${Date.now()}`
        ]);
        
        collectionsInserted++;
      } catch (insertError) {
        console.error(`    ⚠️ Collection insert failed:`, insertError instanceof Error ? insertError.message : insertError);
      }
    }

    // Insert disbursements
    for (const record of cemesDisbursements) {
      try {
        await pool.query(`
          INSERT INTO disbursements (
            entity_unit, ro, branch_name, trans_amount, 
            disbursed_amount, mpesa_charges, trans_time, 
            disbursment_date, loan_id, date_stored, api_sync_id
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
        `, [
          Number(record.entityUnit || 0),
          record.ro || 'Unknown RO',
          branch.trim(),
          Number(record.transAmount || record.disbursedAmount || 0),
          Number(record.disbursedAmount || record.transAmount || 0),
          Number(record.mpesaCharges || 0),
          new Date(record.transTime || record.disbursmentDate),
          new Date(record.disbursmentDate || record.transTime),
          Number(record.loanId || 0),
          new Date(),
          `branch_fix_${branch.toLowerCase().replace(/\s/g, '')}_${date}_d_${disbursementsInserted}_${Date.now()}`
        ]);
        
        disbursementsInserted++;
      } catch (insertError) {
        console.error(`    ⚠️ Disbursement insert failed:`, insertError instanceof Error ? insertError.message : insertError);
      }
    }

    console.log(`  ✅ ${branch}: +${collectionsInserted} collections, +${disbursementsInserted} disbursements`);
    return {collections: collectionsInserted, disbursements: disbursementsInserted};
    
  } catch (error) {
    console.error(`  ❌ Failed ${branch} ${date}:`, error instanceof Error ? error.message : String(error));
    return {collections: 0, disbursements: 0};
  }
}

async function main() {
  console.log('🎯 Fixing 9 Problematic Branches in PostgreSQL');
  console.log('═'.repeat(50));
  console.log(`📅 Date Range: ${START_DATE} to ${END_DATE}`);
  console.log(`🏢 Branches: ${PROBLEM_BRANCHES.join(', ')}`);
  console.log('');

  if (!POSTGRES_URL) {
    console.error('❌ POSTGRES_URL or DATABASE_URL environment variable not set');
    process.exit(1);
  }

  // Login to CEMES API
  console.log('🔐 Authenticating CEMES API...');
  const login = await cemesApi.login({ username: 'TestInvestor', password: '@Cemes2030.' });
  if (!login.success) {
    console.error('❌ CEMES API login failed:', login.error);
    process.exit(1);
  }
  console.log('✅ Authenticated successfully\n');

  const pool = new Pool({ 
    connectionString: POSTGRES_URL,
    max: 3,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 15000
  });

  const dates = generateDateRange(START_DATE, END_DATE);
  let totalCollections = 0;
  let totalDisbursements = 0;
  
  try {
    for (const date of dates) {
      console.log(`📅 Processing ${date}...`);
      
      for (const branch of PROBLEM_BRANCHES) {
        const result = await fixBranchData(pool, branch, date);
        totalCollections += result.collections;
        totalDisbursements += result.disbursements;
        
        // Small delay to avoid overwhelming the API
        await new Promise(resolve => setTimeout(resolve, 200));
      }
      
      console.log(`✅ ${date} completed\n`);
    }
    
    console.log('🏆 BRANCH FIX COMPLETE');
    console.log('═'.repeat(50));
    console.log(`📈 Total Collections Fixed: ${totalCollections.toLocaleString()}`);
    console.log(`💰 Total Disbursements Fixed: ${totalDisbursements.toLocaleString()}`);
    console.log(`📋 Total Records: ${(totalCollections + totalDisbursements).toLocaleString()}`);
    
    if (totalCollections + totalDisbursements > 0) {
      console.log('\n🎉 SUCCESS! Data has been synchronized to PostgreSQL');
      console.log('📊 Run comparison again to verify 100% accuracy');
    } else {
      console.log('\n⚠️ No records were inserted - check branch names and API access');
    }
    
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error('\n❌ Critical error:', error);
  process.exit(1);
});
