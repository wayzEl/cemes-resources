import fs from 'fs';
import { exec } from 'child_process';
import { promisify } from 'util';

const execAsync = promisify(exec);

async function directBackfillFromJuly10() {
  console.log('🚀 Direct backfill from July 10-18 using existing JSON data...');
  console.log('📊 Current database has data up to July 9th');
  
  // Available data files for July 10-18
  const dateRange = [
    '2025-07-10', '2025-07-11', '2025-07-12', '2025-07-13', 
    '2025-07-14', '2025-07-15', '2025-07-16', '2025-07-17', '2025-07-18'
  ];

  const databaseId = '9ef20cd8-c9f7-4a10-b7fa-ee02c6761fd5';
  
  for (const date of dateRange) {
    const fileName = `temp_backfill_data/${date}.json`;
    
    if (!fs.existsSync(fileName)) {
      console.log(`⚠️  No data file found for ${date}, skipping...`);
      continue;
    }

    console.log(`📅 Processing ${date}...`);
    
    try {
      // Read and parse the JSON data
      const rawData = fs.readFileSync(fileName, 'utf8');
      const jsonData = JSON.parse(rawData);
      
      if (!jsonData.collections || !jsonData.disbursements) {
        console.log(`⚠️  Invalid data structure in ${date}, skipping...`);
        continue;
      }

      console.log(`  📊 Found ${jsonData.collections.length} collections, ${jsonData.disbursements.length} disbursements`);

      // Insert collections for this date
      let collectionBatchCount = 0;
      for (let i = 0; i < jsonData.collections.length; i += 50) { // Smaller batches
        const batch = jsonData.collections.slice(i, i + 50);
        collectionBatchCount++;
        
        const values = batch.map(c => {
          const ro = (c.ro || '').replace(/'/g, "''");
          const branchName = (c.branchName || '').replace(/'/g, "''");
          const apiSyncId = `${date}_${c.entityUnit}_${c.transTime}_${c.transAmount}`;
          return `(${c.entityUnit}, '${ro}', '${branchName}', ${c.transAmount}, ${c.transTime}, ${c.loanId || 0}, ${Date.now()}, '${apiSyncId}')`;
        }).join(', ');
        
        const insertSQL = `INSERT OR IGNORE INTO collections (entityUnit, ro, branchName, transAmount, transTime, loanId, dateStored, apiSyncId) VALUES ${values}`;

        try {
          await execAsync(`wrangler d1 execute ${databaseId} --command "${insertSQL}"`);
          console.log(`    ✅ Inserted collection batch ${collectionBatchCount}/${Math.ceil(jsonData.collections.length / 50)}`);
        } catch (error) {
          console.error(`    ❌ Failed collection batch ${collectionBatchCount}:`, error.message.substring(0, 200));
        }
      }

      // Insert disbursements for this date
      let disbursementBatchCount = 0;
      for (let i = 0; i < jsonData.disbursements.length; i += 50) { // Smaller batches
        const batch = jsonData.disbursements.slice(i, i + 50);
        disbursementBatchCount++;
        
        const values = batch.map(d => {
          const ro = (d.ro || '').replace(/'/g, "''");
          const branchName = (d.branchName || '').replace(/'/g, "''");
          const apiSyncId = `${date}_${d.entityUnit}_${d.transTime}_${d.transAmount}`;
          return `(${d.entityUnit}, '${ro}', '${branchName}', ${d.transAmount}, ${d.transTime}, ${d.loanId || 0}, ${d.disbursedAmount || d.transAmount}, ${d.mpesaCharges || 0}, ${Date.now()}, '${apiSyncId}')`;
        }).join(', ');
        
        const insertSQL = `INSERT OR IGNORE INTO disbursements (entityUnit, ro, branchName, transAmount, transTime, loanId, disbursedAmount, mpesaCharges, dateStored, apiSyncId) VALUES ${values}`;

        try {
          await execAsync(`wrangler d1 execute ${databaseId} --command "${insertSQL}"`);
          console.log(`    ✅ Inserted disbursement batch ${disbursementBatchCount}/${Math.ceil(jsonData.disbursements.length / 50)}`);
        } catch (error) {
          console.error(`    ❌ Failed disbursement batch ${disbursementBatchCount}:`, error.message.substring(0, 200));
        }
      }

      console.log(`  ✅ Completed processing ${date}`);
      
    } catch (error) {
      console.error(`❌ Error processing ${date}:`, error.message);
    }
  }

  console.log('🎉 Direct backfill completed!');
  console.log('🔍 Verifying updated counts...');
  
  // Verify the results
  try {
    const { stdout } = await execAsync(`curl -s "https://46ed1d31.cemes.pages.dev/api/debug-data"`);
    const data = JSON.parse(stdout);
    console.log(`📊 Database now contains:`);
    console.log(`   Collections: ${data.collectionsCount} (was 428)`);
    console.log(`   Disbursements: ${data.disbursementsCount} (was 359)`);
    console.log(`   Latest collection: ${new Date(data.latestCollection.transTime).toISOString()}`);
    console.log(`   Latest disbursement: ${new Date(data.latestDisbursement.transTime).toISOString()}`);
  } catch (error) {
    console.error('Verification failed:', error.message);
  }
}

directBackfillFromJuly10(); 