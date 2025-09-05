#!/usr/bin/env tsx
import 'dotenv/config';
import { PostgresStorage } from './functions/_shared/storage.js';
import { neon } from '@neondatabase/serverless';

const EXTERNAL_ORIGIN = process.env.EXTERNAL_ORIGIN || 'https://api.cemesportal.com';
const INVESTOR_ID = process.env.INVESTOR_ID || '35034';

// Branch-to-entity mapping from existing system
const BRANCH_ENTITY_MAP: Record<string, number> = {
  'KAKAMEGA': 119,
  'KISII': 168,
  'KWALE': 52,
  'MALABA': 154,
  'HOMABAY': 60
};

function toISO(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function daysArray(startISO: string, endISO: string): string[] {
  const out: string[] = [];
  const s = new Date(startISO);
  const e = new Date(endISO);
  for (let d = new Date(s); d <= e; d.setDate(d.getDate() + 1)) {
    out.push(toISO(d));
  }
  return out;
}

async function fetchExternalData(startDate: string, endDate: string) {
  console.log(`🔄 Fetching external data from ${startDate} to ${endDate}...`);
  
  const allCollections: any[] = [];
  const allDisbursements: any[] = [];
  const days = daysArray(startDate, endDate);
  
  for (let i = 0; i < days.length; i++) {
    const day = days[i];
    console.log(`📅 Fetching ${day} (${i + 1}/${days.length})...`);
    
    try {
      // Fetch collections
      const collectionsUrl = `${EXTERNAL_ORIGIN}/api/Franchise/CollectionsToday?investorId=${INVESTOR_ID}&startDate=${day}&endDate=${day}`;
      const collectionsResp = await fetch(collectionsUrl, { method: 'POST', body: '' });
      if (collectionsResp.ok) {
        const collections = await collectionsResp.json();
        allCollections.push(...collections);
        console.log(`  ✅ Collections: ${collections.length} records`);
      }
      
      // Fetch disbursements
      const disbursementsUrl = `${EXTERNAL_ORIGIN}/api/Franchise/DisbursementsToday?investorId=${INVESTOR_ID}&startDate=${day}&endDate=${day}`;
      const disbursementsResp = await fetch(disbursementsUrl, { method: 'POST', body: '' });
      if (disbursementsResp.ok) {
        const disbursements = await disbursementsResp.json();
        allDisbursements.push(...disbursements);
        console.log(`  ✅ Disbursements: ${disbursements.length} records`);
      }
      
      // Small delay to be nice to the API
      await new Promise(resolve => setTimeout(resolve, 100));
    } catch (error) {
      console.error(`  ❌ Error fetching ${day}:`, error);
    }
  }
  
  console.log(`\n📊 Total fetched: ${allCollections.length} collections, ${allDisbursements.length} disbursements`);
  return { collections: allCollections, disbursements: allDisbursements };
}

async function clearExistingData(sql: any, startDate: string, endDate: string) {
  console.log(`🗑️ Clearing existing data from ${startDate} to ${endDate}...`);
  
  const branches = Object.keys(BRANCH_ENTITY_MAP);
  
  for (const branch of branches) {
    const entityUnit = BRANCH_ENTITY_MAP[branch];
    
    // Clear collections
    await sql`
      DELETE FROM collections 
      WHERE branch_name = ${branch} 
      AND entity_unit = ${entityUnit}
      AND DATE(trans_time) >= ${startDate} 
      AND DATE(trans_time) <= ${endDate}
    `;
    
    // Clear disbursements
    await sql`
      DELETE FROM disbursements 
      WHERE branch_name = ${branch} 
      AND entity_unit = ${entityUnit}
      AND DATE(trans_time) >= ${startDate} 
      AND DATE(trans_time) <= ${endDate}
    `;
    
    // Clear withdrawals (skip - table may not exist)
    // await sql`
    //   DELETE FROM withdrawals 
    //   WHERE branch_name = ${branch} 
    //   AND entity_unit = ${entityUnit}
    //   AND DATE(withdrawal_date) >= ${startDate} 
    //   AND DATE(withdrawal_date) <= ${endDate}
    // `;
    
    // Clear daily snapshots
    await sql`
      DELETE FROM daily_snapshots 
      WHERE branch_name = ${branch} 
      AND entity_unit = ${entityUnit}
      AND snapshot_date >= ${startDate} 
      AND snapshot_date <= ${endDate}
    `;
  }
  
  console.log(`  ✅ Cleared data for all branches`);
}

async function insertCorrectData(sql: any, collections: any[], disbursements: any[]) {
  console.log('💾 Inserting correct data...');
  
  // Insert collections in batches
  console.log(`📥 Inserting ${collections.length} collections...`);
  const batchSize = 100;
  for (let i = 0; i < collections.length; i += batchSize) {
    const batch = collections.slice(i, i + batchSize);
    
    for (const collection of batch) {
      // Skip records with null or invalid dates
      if (!collection.collectionDate || collection.collectionDate === null) {
        console.warn(`Skipping collection with null date for ${collection.branchName}`);
        continue;
      }
      
      try {
        await sql`
          INSERT INTO collections (
            branch_name, entity_unit, ro, 
            trans_amount, trans_time, loan_id
          ) VALUES (
            ${collection.branchName}, 
            ${BRANCH_ENTITY_MAP[collection.branchName] || 0},
            ${collection.customerName || 'External'},
            ${collection.collectionAmount || 0},
            ${collection.collectionDate},
            ${collection.loanId || 0}
          )
        `;
      } catch (error) {
        console.error(`Error inserting collection:`, error);
      }
    }
    
    console.log(`  ✅ Batch ${Math.floor(i / batchSize) + 1}: ${batch.length} collections`);
  }
  
  // Insert disbursements in batches
  console.log(`📥 Inserting ${disbursements.length} disbursements...`);
  for (let i = 0; i < disbursements.length; i += batchSize) {
    const batch = disbursements.slice(i, i + batchSize);
    
    for (const disbursement of batch) {
      // Skip records with null or invalid dates
      if (!disbursement.disbursementDate || disbursement.disbursementDate === null) {
        console.warn(`Skipping disbursement with null date for ${disbursement.branchName}`);
        continue;
      }
      
      try {
        await sql`
          INSERT INTO disbursements (
            branch_name, entity_unit, ro,
            trans_amount, trans_time, disbursed_amount, disbursment_date, loan_id
          ) VALUES (
            ${disbursement.branchName},
            ${BRANCH_ENTITY_MAP[disbursement.branchName] || 0},
            ${disbursement.customerName || 'External'},
            ${disbursement.disbursementAmount || 0},
            ${disbursement.disbursementDate},
            ${disbursement.disbursementAmount || 0},
            ${disbursement.disbursementDate},
            ${disbursement.loanId || 0}
          )
        `;
      } catch (error) {
        console.error(`Error inserting disbursement:`, error);
      }
    }
    
    console.log(`  ✅ Batch ${Math.floor(i / batchSize) + 1}: ${batch.length} disbursements`);
  }
}

async function main() {
  const startDate = '2025-08-01';
  const endDate = '2025-08-22';
  
  console.log('🔧 Data Correction: Full August 2025');
  console.log('===================================');
  
  const databaseUrl = process.env.POSTGRES_URL || process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error('❌ Database URL not found in environment variables');
    process.exit(1);
  }
  
  const sql = neon(databaseUrl);
  const storage = new PostgresStorage(sql);
  
  try {
    // Fetch external data
    const { collections, disbursements } = await fetchExternalData(startDate, endDate);
    
    // Clear existing data
    await clearExistingData(sql, startDate, endDate);
    
    // Insert correct data
    await insertCorrectData(sql, collections, disbursements);
    
    console.log('\n✅ Data correction completed successfully!');
    console.log('📊 Summary:');
    console.log(`   • ${collections.length} collections corrected`);
    console.log(`   • ${disbursements.length} disbursements corrected`);
    console.log('\n💡 Run the snapshot regeneration script next to update daily snapshots.');
    
  } catch (error) {
    console.error('❌ Error during data correction:', error);
    process.exit(1);
  }
}

main().catch(console.error);
