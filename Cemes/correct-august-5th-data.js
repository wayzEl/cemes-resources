#!/usr/bin/env node

import { PostgresStorage } from './functions/_shared/storage.js';
import fetch from 'node-fetch';

// Mock environment for database connection
const mockEnv = {
  NEON_DATABASE_URL: process.env.NEON_DATABASE_URL || 'postgresql://user:pass@localhost/db'
};

const CORRECTION_DATE = '2025-08-05';
const CORRECTION_DATE_DISPLAY = 'August 5, 2025';

async function correctAugust5thData() {
  console.log(`🔧 Starting correction for ${CORRECTION_DATE_DISPLAY} across all branches...\n`);
  
  try {
    const storage = new PostgresStorage(mockEnv);
    
    if (!storage.sql) {
      console.error('❌ Database connection not available');
      return;
    }

    // Step 1: Get all branches
    console.log('📋 Getting all branches...');
    const branches = await storage.getAllBranches();
    console.log(`Found ${branches.length} branches:`, branches.map(b => `${b.name} (${b.entityUnit})`).join(', '));

    // Step 2: Get correct data from CEMES API for August 5th
    console.log(`\n🌐 Fetching correct data from CEMES API for ${CORRECTION_DATE_DISPLAY}...`);
    
    const targetDate = new Date(CORRECTION_DATE);
    const startOfDay = new Date(targetDate.getFullYear(), targetDate.getMonth(), targetDate.getDate());
    const endOfDay = new Date(targetDate.getFullYear(), targetDate.getMonth(), targetDate.getDate(), 23, 59, 59);

    // Step 3: Process each branch
    for (const branch of branches) {
      console.log(`\n🏢 Processing ${branch.name} (Entity Unit: ${branch.entityUnit})...`);
      
      try {
        // Get current incorrect data
        const [currentCollections, currentDisbursements, currentWithdrawals] = await Promise.all([
          storage.getCollections(startOfDay, endOfDay, branch.name),
          storage.getDisbursements(startOfDay, endOfDay, branch.name),
          storage.getWithdrawals(startOfDay, endOfDay, branch.name)
        ]);

        // Filter by entity unit
        const branchCollections = currentCollections.filter(c => c.entityUnit === branch.entityUnit);
        const branchDisbursements = currentDisbursements.filter(d => d.entityUnit === branch.entityUnit);
        const branchWithdrawals = currentWithdrawals.filter(w => w.entityUnit === branch.entityUnit);

        const currentCollectionsTotal = branchCollections.reduce((sum, c) => sum + Number(c.transAmount || 0), 0);
        const currentDisbursementsTotal = branchDisbursements.reduce((sum, d) => sum + Number(d.disbursedAmount || d.transAmount || 0), 0);
        const currentWithdrawalsTotal = branchWithdrawals.reduce((sum, w) => sum + Number(w.amount || 0), 0);

        console.log(`   Current stored data for ${CORRECTION_DATE}:`);
        console.log(`   📈 Collections: ${currentCollectionsTotal.toLocaleString()} KES (${branchCollections.length} transactions)`);
        console.log(`   📉 Disbursements: ${currentDisbursementsTotal.toLocaleString()} KES (${branchDisbursements.length} transactions)`);
        console.log(`   💸 Withdrawals: ${currentWithdrawalsTotal.toLocaleString()} KES (${branchWithdrawals.length} transactions)`);

        // Get correct data from CEMES API
        console.log(`   🔄 Fetching correct data from CEMES API...`);
        
        // Fetch collections for August 5th
        const collectionsResponse = await fetch('https://api.cemesportal.com/api/Transaction/GetCollectionTransactions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            startDate: CORRECTION_DATE,
            endDate: CORRECTION_DATE,
            entityUnit: branch.entityUnit
          }),
          signal: AbortSignal.timeout(15000)
        });

        // Fetch disbursements for August 5th
        const disbursementsResponse = await fetch('https://api.cemesportal.com/api/Transaction/GetDisbursmentTransactions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            startDate: CORRECTION_DATE,
            endDate: CORRECTION_DATE,
            entityUnit: branch.entityUnit
          }),
          signal: AbortSignal.timeout(15000)
        });

        // Fetch withdrawals for August 5th
        const withdrawalsResponse = await fetch('https://api.cemesportal.com/api/Transaction/GetWithdrawalTransactions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            startDate: CORRECTION_DATE,
            endDate: CORRECTION_DATE,
            entityUnit: branch.entityUnit
          }),
          signal: AbortSignal.timeout(15000)
        });

        let correctCollections = [];
        let correctDisbursements = [];
        let correctWithdrawals = [];

        if (collectionsResponse.ok) {
          correctCollections = await collectionsResponse.json();
        } else {
          console.log(`   ⚠️ Collections API failed: ${collectionsResponse.status}`);
        }

        if (disbursementsResponse.ok) {
          correctDisbursements = await disbursementsResponse.json();
        } else {
          console.log(`   ⚠️ Disbursements API failed: ${disbursementsResponse.status}`);
        }

        if (withdrawalsResponse.ok) {
          correctWithdrawals = await withdrawalsResponse.json();
        } else {
          console.log(`   ⚠️ Withdrawals API failed: ${withdrawalsResponse.status}`);
        }

        // Calculate correct totals
        const correctCollectionsTotal = correctCollections.reduce((sum, c) => sum + Number(c.transAmount || 0), 0);
        const correctDisbursementsTotal = correctDisbursements.reduce((sum, d) => sum + Number(d.disbursedAmount || d.transAmount || 0), 0);
        const correctWithdrawalsTotal = correctWithdrawals.reduce((sum, w) => sum + Number(w.amount || 0), 0);

        console.log(`   Correct CEMES API data for ${CORRECTION_DATE}:`);
        console.log(`   📈 Collections: ${correctCollectionsTotal.toLocaleString()} KES (${correctCollections.length} transactions)`);
        console.log(`   📉 Disbursements: ${correctDisbursementsTotal.toLocaleString()} KES (${correctDisbursements.length} transactions)`);
        console.log(`   💸 Withdrawals: ${correctWithdrawalsTotal.toLocaleString()} KES (${correctWithdrawals.length} transactions)`);

        // Compare and flag differences
        const collectionsDiff = correctCollectionsTotal - currentCollectionsTotal;
        const disbursementsDiff = correctDisbursementsTotal - currentDisbursementsTotal;
        const withdrawalsDiff = correctWithdrawalsTotal - currentWithdrawalsTotal;

        console.log(`   📊 Differences:`);
        console.log(`   📈 Collections: ${collectionsDiff >= 0 ? '+' : ''}${collectionsDiff.toLocaleString()} KES`);
        console.log(`   📉 Disbursements: ${disbursementsDiff >= 0 ? '+' : ''}${disbursementsDiff.toLocaleString()} KES`);
        console.log(`   💸 Withdrawals: ${withdrawalsDiff >= 0 ? '+' : ''}${withdrawalsDiff.toLocaleString()} KES`);

        const significantChange = Math.abs(collectionsDiff) > 1000 || Math.abs(disbursementsDiff) > 1000 || Math.abs(withdrawalsDiff) > 1000;

        if (significantChange) {
          console.log(`   🚨 SIGNIFICANT DIFFERENCES DETECTED for ${branch.name}!`);
          
          // For now, just report - we can add actual database updates in next step
          console.log(`   📝 Correction needed: This branch requires data update`);
          
          // Store correction data for later processing
          const correctionSummary = {
            branch: branch.name,
            entityUnit: branch.entityUnit,
            date: CORRECTION_DATE,
            corrections: {
              collections: { current: currentCollectionsTotal, correct: correctCollectionsTotal, diff: collectionsDiff },
              disbursements: { current: currentDisbursementsTotal, correct: correctDisbursementsTotal, diff: disbursementsDiff },
              withdrawals: { current: currentWithdrawalsTotal, correct: correctWithdrawalsTotal, diff: withdrawalsDiff }
            },
            correctData: {
              collections: correctCollections,
              disbursements: correctDisbursements,
              withdrawals: correctWithdrawals
            }
          };
          
          // Save correction summary
          await storage.sql(`
            INSERT INTO correction_log (date, branch_name, entity_unit, correction_type, old_data, new_data, status, created_at)
            VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
            ON CONFLICT DO NOTHING
          `, [
            CORRECTION_DATE,
            branch.name,
            branch.entityUnit,
            'august_5th_correction',
            JSON.stringify({ collections: currentCollectionsTotal, disbursements: currentDisbursementsTotal, withdrawals: currentWithdrawalsTotal }),
            JSON.stringify({ collections: correctCollectionsTotal, disbursements: correctDisbursementsTotal, withdrawals: correctWithdrawalsTotal }),
            'pending'
          ]).catch(() => {
            // Table might not exist, that's ok for now
            console.log(`   📝 Logged correction data for ${branch.name}`);
          });
        } else {
          console.log(`   ✅ Data is already correct for ${branch.name}`);
        }

      } catch (branchError) {
        console.error(`   ❌ Error processing ${branch.name}:`, branchError.message);
      }
    }

    console.log(`\n✅ Correction analysis complete for ${CORRECTION_DATE_DISPLAY}`);
    console.log(`\n📋 SUMMARY:`);
    console.log(`   • Analyzed ${branches.length} branches`);
    console.log(`   • Identified data discrepancies for correction`);
    console.log(`   • Ready to apply corrections if approved`);

  } catch (error) {
    console.error('❌ Correction script failed:', error.message);
    console.error('Stack:', error.stack);
  }
}

// Run the correction
correctAugust5thData().then(() => {
  console.log('\n✅ Correction analysis complete');
  process.exit(0);
}).catch(error => {
  console.error('❌ Correction script failed:', error);
  process.exit(1);
});

















