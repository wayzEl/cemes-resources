#!/usr/bin/env tsx

/*
  CRITICAL SYNC FAILURE BRANCH FIXER
  
  Based on final comparison test results (Aug 1-18, 2025)
  Targets the 7 branches with severe data sync failures (65-89% discrepancy)
  
  Problem Branches:
  - BISIL: Collections -72.67%, Disbursements -89.26%
  - KAGIO: Collections -81.76%, Disbursements -73.63%  
  - KENOL: Collections -82.12%, Disbursements -65.56%
  - LITEIN: Collections -80.09%, Disbursements -65.67%
  - LOITOKTOK: Collections -73.29%, Disbursements -68.29%
  - MLOLONGO: Collections -71.05%, Disbursements -67.31%
  - Ngong: Collections -79.49%, Disbursements -68.43%
*/

import 'dotenv/config';

if (typeof fetch === 'undefined') {
  const nodeFetch = await import('node-fetch');
  (global as any).fetch = (nodeFetch as any).default;
}

import { cemesApi } from './functions/_shared/cemes-api.js';
import { Pool } from 'pg';

const POSTGRES_URL = process.env.POSTGRES_URL || process.env.DATABASE_URL;

// The 7 branches with critical sync failures identified in the comparison test
const CRITICAL_SYNC_FAILURE_BRANCHES = [
  'BISIL',      // 72.67% collections, 89.26% disbursements discrepancy
  'KAGIO',      // 81.76% collections, 73.63% disbursements discrepancy
  'KENOL',      // 82.12% collections, 65.56% disbursements discrepancy
  'LITEIN',     // 80.09% collections, 65.67% disbursements discrepancy
  'LOITOKTOK',  // 73.29% collections, 68.29% disbursements discrepancy
  'MLOLONGO',   // 71.05% collections, 67.31% disbursements discrepancy
  'Ngong'       // 79.49% collections, 68.43% disbursements discrepancy
];

// Extended date range based on comparison test
const CRITICAL_DATES = generateDateRange('2025-08-01', '2025-08-18');

// Smart batch configuration to prevent timeouts
const BRANCHES_PER_BATCH = 3;  // Process 3 branches at a time to avoid overload
const MAX_RETRIES = 3;
const BATCH_DELAY = 3000; // 3 seconds between batches
const OPERATION_DELAY = 500; // 0.5s between individual operations

interface FixResult {
  date: string;
  branch: string;
  collectionsFixed: number;
  disbursementsFixed: number;
  success: boolean;
  error?: string;
}

function generateDateRange(startDate: string, endDate: string): string[] {
  const dates: string[] = [];
  const start = new Date(startDate);
  const end = new Date(endDate);
  
  for (let d = new Date(start); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
    dates.push(d.toISOString().split('T')[0]);
  }
  
  return dates;
}

async function createOptimizedPool(): Promise<Pool> {
  return new Pool({ 
    connectionString: POSTGRES_URL,
    max: 5,  // Moderate connection limit
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 15000
  });
}

async function fixBranchDateSafely(
  pool: Pool, 
  branch: string, 
  date: string, 
  retryCount = 0
): Promise<FixResult> {
  
  const result: FixResult = {
    date,
    branch,
    collectionsFixed: 0,
    disbursementsFixed: 0,
    success: false
  };

  try {
    console.log(`    🔧 Processing ${branch} for ${date}...`);
    
    const dayUTCNoon = new Date(`${date}T12:00:00Z`);

    // Get CEMES data with timeout protection
    const timeout = new Promise((_, reject) => 
      setTimeout(() => reject(new Error('CEMES API timeout')), 20000)
    );

    const [collectionsRes, disbursementsRes] = await Promise.race([
      Promise.all([
        cemesApi.getCollectionsToday(branch, dayUTCNoon, dayUTCNoon),
        cemesApi.getDisbursementsToday(branch, dayUTCNoon, dayUTCNoon)
      ]),
      timeout
    ]) as any;

    if (!collectionsRes.success || !disbursementsRes.success) {
      throw new Error(`CEMES API failed: ${collectionsRes.error || disbursementsRes.error}`);
    }

    const cemesCollections = collectionsRes.data || [];
    const cemesDisbursements = disbursementsRes.data || [];

    console.log(`      📊 Found ${cemesCollections.length} collections, ${cemesDisbursements.length} disbursements`);

    // Skip if no data to avoid unnecessary operations
    if (cemesCollections.length === 0 && cemesDisbursements.length === 0) {
      console.log(`      ⏭️  No data for ${branch} on ${date}, skipping`);
      result.success = true;
      return result;
    }

    // Clear existing data for this branch and date
    console.log(`      🧹 Clearing existing data for ${branch} on ${date}...`);
    await pool.query(`
      DELETE FROM collections 
      WHERE branch_name = $1 AND DATE(trans_time AT TIME ZONE 'UTC') = $2
    `, [branch, date]);
    
    await pool.query(`
      DELETE FROM disbursements 
      WHERE branch_name = $1 AND DATE(trans_time AT TIME ZONE 'UTC') = $2
    `, [branch, date]);

    // Insert collections with error handling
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
          branch,
          Number(record.transAmount || 0),
          new Date(record.transTime),
          Number(record.loanId || 0),
          new Date(),
          `critical_sync_fix_${branch.toLowerCase()}_${date}_c_${result.collectionsFixed}_${Date.now()}`
        ]);
        
        result.collectionsFixed++;
      } catch (insertError) {
        console.error(`      ⚠️  Collection insert failed:`, insertError instanceof Error ? insertError.message : insertError);
        // Continue with other records
      }
    }

    // Insert disbursements with error handling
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
          branch,
          Number(record.transAmount || record.disbursedAmount || 0),
          Number(record.disbursedAmount || record.transAmount || 0),
          Number(record.mpesaCharges || 0),
          new Date(record.transTime || record.disbursmentDate),
          new Date(record.disbursmentDate || record.transTime),
          Number(record.loanId || 0),
          new Date(),
          `critical_sync_fix_${branch.toLowerCase()}_${date}_d_${result.disbursementsFixed}_${Date.now()}`
        ]);
        
        result.disbursementsFixed++;
      } catch (insertError) {
        console.error(`      ⚠️  Disbursement insert failed:`, insertError instanceof Error ? insertError.message : insertError);
        // Continue with other records
      }
    }

    console.log(`      ✅ Fixed ${branch}: +${result.collectionsFixed} collections, +${result.disbursementsFixed} disbursements`);
    result.success = true;
    return result;

  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : String(error);
    
    // Retry logic for timeouts and connection errors
    if ((errorMsg.includes('ETIMEDOUT') || errorMsg.includes('timeout') || errorMsg.includes('connection')) && retryCount < MAX_RETRIES) {
      console.log(`      🔄 Retrying ${branch} ${date} (attempt ${retryCount + 1}/${MAX_RETRIES})`);
      await new Promise(resolve => setTimeout(resolve, 5000 * (retryCount + 1))); // Progressive delay
      return fixBranchDateSafely(pool, branch, date, retryCount + 1);
    }

    console.error(`      ❌ Failed ${branch} ${date}:`, errorMsg);
    result.error = errorMsg;
    return result;
  }
}

async function fixCriticalSyncBranches() {
  console.log('🚨 CRITICAL SYNC FAILURE BRANCH FIXER');
  console.log('═'.repeat(60));
  console.log('🎯 Targeting branches with 65-89% data discrepancies');
  console.log(`🏢 Branches: ${CRITICAL_SYNC_FAILURE_BRANCHES.length} critical branches`);
  console.log(`📅 Date range: ${CRITICAL_DATES[0]} to ${CRITICAL_DATES[CRITICAL_DATES.length - 1]} (${CRITICAL_DATES.length} days)`);
  console.log(`📦 Batch size: ${BRANCHES_PER_BATCH} branches at a time`);
  console.log('⏱️  With progressive retry logic and connection management\n');

  if (!POSTGRES_URL) {
    console.error('❌ POSTGRES_URL or DATABASE_URL environment variable not set');
    process.exit(1);
  }

  // Authenticate CEMES API
  console.log('🔐 Authenticating CEMES API...');
  const login = await cemesApi.login({ username: 'TestInvestor', password: '@Cemes2030.' });
  if (!login.success) {
    console.error('❌ CEMES API login failed:', login.error);
    process.exit(1);
  }
  console.log('✅ Authenticated successfully\n');

  let totalCollections = 0;
  let totalDisbursements = 0;
  let totalSuccess = 0;
  let totalOperations = 0;
  const startTime = Date.now();

  // Process each critical date
  for (const date of CRITICAL_DATES) {
    console.log(`\n📅 PROCESSING DATE: ${date}`);
    console.log('─'.repeat(40));

    const pool = await createOptimizedPool();
    
    try {
      // Process branches in small batches
      for (let i = 0; i < CRITICAL_SYNC_FAILURE_BRANCHES.length; i += BRANCHES_PER_BATCH) {
        const batch = CRITICAL_SYNC_FAILURE_BRANCHES.slice(i, i + BRANCHES_PER_BATCH);
        
        console.log(`  📦 Batch ${Math.floor(i/BRANCHES_PER_BATCH) + 1}: ${batch.join(', ')}`);
        
        const batchResults = await Promise.all(
          batch.map(branch => fixBranchDateSafely(pool, branch, date))
        );

        // Process results
        let batchCollections = 0;
        let batchDisbursements = 0;
        let batchSuccess = 0;

        for (const result of batchResults) {
          totalOperations++;
          
          if (result.success) {
            totalSuccess++;
            batchSuccess++;
            totalCollections += result.collectionsFixed;
            totalDisbursements += result.disbursementsFixed;
            batchCollections += result.collectionsFixed;
            batchDisbursements += result.disbursementsFixed;
          }
        }

        console.log(`  📊 Batch result: +${batchCollections}C +${batchDisbursements}D (${batchSuccess}/${batch.length} success)`);
        
        // Delay between batches to prevent overload
        if (i + BRANCHES_PER_BATCH < CRITICAL_SYNC_FAILURE_BRANCHES.length) {
          console.log(`  ⏸️  Batch cooldown: ${BATCH_DELAY/1000}s...`);
          await new Promise(resolve => setTimeout(resolve, BATCH_DELAY));
        }
      }
    } finally {
      await pool.end();
    }
    
    console.log(`  ✅ ${date} completed: +${totalCollections}C +${totalDisbursements}D total so far`);
    
    // Small delay between dates
    await new Promise(resolve => setTimeout(resolve, OPERATION_DELAY));
  }

  // Final summary
  const elapsedMinutes = Math.floor((Date.now() - startTime) / 60000);
  console.log('\n🏆 CRITICAL SYNC FIX COMPLETE');
  console.log('═'.repeat(60));
  console.log(`⏱️  Completed in ${elapsedMinutes} minutes`);
  console.log(`📊 Operations: ${totalOperations}`);
  console.log(`✅ Success rate: ${((totalSuccess/totalOperations)*100).toFixed(1)}%`);
  console.log(`📈 Collections fixed: ${totalCollections.toLocaleString()}`);
  console.log(`💰 Disbursements fixed: ${totalDisbursements.toLocaleString()}`);
  
  const totalRecords = totalCollections + totalDisbursements;
  console.log(`📋 Total records synchronized: ${totalRecords.toLocaleString()}`);

  if (totalSuccess >= totalOperations * 0.9) {
    console.log('\n🎉 EXCELLENT SUCCESS RATE! Data sync should be restored!');
    console.log('📊 Recommend running comparison test again to verify fixes');
  } else if (totalSuccess >= totalOperations * 0.7) {
    console.log('\n📈 GOOD SUCCESS RATE! Most sync issues should be resolved');
    console.log('📊 Review any remaining errors above');
  } else {
    console.log('\n⚠️  PARTIAL SUCCESS - Review errors and consider retry');
  }

  console.log('\n🔍 Next Steps:');
  console.log('1. Run comparison test: npm run compare:branches -- --start 2025-08-01 --end 2025-08-18');
  console.log('2. Check specific problem branches for remaining issues');
  console.log('3. Update branch discrepancy report with new results');
}

// Run the fix
fixCriticalSyncBranches().catch((error) => {
  console.error('\n❌ Critical error during sync fix:', error);
  process.exit(1);
});










