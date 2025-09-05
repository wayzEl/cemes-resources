import fs from 'fs';
import { exec } from 'child_process';
import { promisify } from 'util';

const execAsync = promisify(exec);

async function backfillJuly10to18() {
  console.log('🚀 Backfilling July 10-18 data with write permissions...');
  
  const dateRange = [
    '2025-07-10', '2025-07-11', '2025-07-12', '2025-07-13', 
    '2025-07-14', '2025-07-15', '2025-07-16', '2025-07-17', '2025-07-18'
  ];

  const databaseName = 'cemes';
  let totalCollectionsAdded = 0;
  let totalDisbursementsAdded = 0;
  
  for (const date of dateRange) {
    const fileName = `temp_backfill_data/${date}.json`;
    
    if (!fs.existsSync(fileName)) {
      console.log(`⚠️  No data file found for ${date}, skipping...`);
      continue;
    }

    console.log(`\n📅 Processing ${date}...`);
    
    try {
      const rawData = fs.readFileSync(fileName, 'utf8');
      const jsonData = JSON.parse(rawData);
      
      if (!jsonData.collections || !jsonData.disbursements) {
        console.log(`⚠️  Invalid data structure in ${date}, skipping...`);
        continue;
      }

      console.log(`  📊 Found ${jsonData.collections.length} collections, ${jsonData.disbursements.length} disbursements`);

      // Process collections in batches
      let collectionsAdded = 0;
      for (let i = 0; i < jsonData.collections.length; i += 20) { // Small batches to avoid timeouts
        const batch = jsonData.collections.slice(i, i + 20);
        
        const values = batch.map(c => {
          const ro = (c.ro || '').replace(/'/g, "''");
          const branchName = (c.branchName || '').replace(/'/g, "''");
          const transTimeUnix = Date.parse(c.transTime);
          const apiSyncId = `backfill_${date}_${c.entityUnit}_${transTimeUnix}_${c.transAmount}`;
          return `(${c.entityUnit}, '${ro}', '${branchName}', ${c.transAmount}, ${transTimeUnix}, ${c.loanId || 0}, ${Date.now()}, '${apiSyncId}')`;
        }).join(', ');
        
        const insertSQL = `INSERT OR IGNORE INTO collections (entity_unit, ro, branch_name, trans_amount, trans_time, loan_id, date_stored, api_sync_id) VALUES ${values}`;

        try {
          await execAsync(`wrangler d1 execute ${databaseName} --command "${insertSQL}" --remote`);
          collectionsAdded += batch.length;
          process.stdout.write(`    ✅ Collections: ${collectionsAdded}/${jsonData.collections.length} `);
        } catch (error) {
          console.error(`    ❌ Collection batch failed:`, error.message.substring(0, 100));
        }
      }

      // Process disbursements in batches
      let disbursementsAdded = 0;
      for (let i = 0; i < jsonData.disbursements.length; i += 20) {
        const batch = jsonData.disbursements.slice(i, i + 20);
        
        const values = batch.map(d => {
          const ro = (d.ro || '').replace(/'/g, "''");
          const branchName = (d.branchName || '').replace(/'/g, "''");
          const transTimeUnix = Date.parse(d.disbursmentDate);
          const disbursmentDateUnix = Date.parse(d.disbursmentDate);
          const apiSyncId = `backfill_disb_${date}_${d.entityUnit}_${transTimeUnix}_${d.disbursedAmount}`;
          return `(${d.entityUnit}, '${ro}', '${branchName}', ${d.disbursedAmount}, ${transTimeUnix}, ${d.loanId || 0}, ${d.disbursedAmount}, ${d.mpesaCharges || 0}, ${disbursmentDateUnix}, ${Date.now()}, '${apiSyncId}')`;
        }).join(', ');
        
        const insertSQL = `INSERT OR IGNORE INTO disbursements (entity_unit, ro, branch_name, trans_amount, trans_time, loan_id, disbursed_amount, mpesa_charges, disbursment_date, date_stored, api_sync_id) VALUES ${values}`;

        try {
          await execAsync(`wrangler d1 execute ${databaseName} --command "${insertSQL}" --remote`);
          disbursementsAdded += batch.length;
          process.stdout.write(`Disbursements: ${disbursementsAdded}/${jsonData.disbursements.length}\n`);
        } catch (error) {
          console.error(`    ❌ Disbursement batch failed:`, error.message.substring(0, 100));
        }
      }

      totalCollectionsAdded += collectionsAdded;
      totalDisbursementsAdded += disbursementsAdded;
      console.log(`  ✅ ${date}: Added ${collectionsAdded} collections, ${disbursementsAdded} disbursements`);
      
    } catch (error) {
      console.error(`❌ Error processing ${date}:`, error.message);
    }
  }

  console.log(`\n🎉 Backfill completed!`);
  console.log(`📊 Total added: ${totalCollectionsAdded} collections, ${totalDisbursementsAdded} disbursements`);
  
  // Verify the results
  console.log('\n🔍 Verifying database counts...');
  try {
    const { stdout } = await execAsync(`curl -s "https://563d11f5.cemes.pages.dev/api/verify-database"`);
    const data = JSON.parse(stdout);
    console.log(`📊 Database now contains:`);
    console.log(`   Collections: ${data.tables.collections.count} (was 428)`);
    console.log(`   Disbursements: ${data.tables.disbursements.count} (was 359)`);
    console.log(`   Date range: ${data.tables.collections.dateRange?.earliest} → ${data.tables.collections.dateRange?.latest}`);
  } catch (error) {
    console.error('Verification failed:', error.message);
  }
}

backfillJuly10to18(); 