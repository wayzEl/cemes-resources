import { exec } from 'child_process';
import { promisify } from 'util';

const execAsync = promisify(exec);

async function captureTodaysData() {
  console.log('🚀 Capturing today\'s live data from CEMES API...');
  
  const today = new Date().toISOString().split('T')[0];
  const todayTimestamp = Date.now();
  console.log(`📅 Today: ${today}`);
  
  try {
    // Get current counts
    console.log('📊 Checking current database state...');
    const beforeCollections = await execAsync(`wrangler d1 execute cemes --command "SELECT COUNT(*) as count FROM collections" --remote`);
    const beforeDisbursements = await execAsync(`wrangler d1 execute cemes --command "SELECT COUNT(*) as count FROM disbursements" --remote`);
    
    const beforeCollectionsCount = parseInt(beforeCollections.stdout.match(/(\d+)/)[1]);
    const beforeDisbursementsCount = parseInt(beforeDisbursements.stdout.match(/(\d+)/)[1]);
    
    console.log(`  Current collections: ${beforeCollectionsCount}`);
    console.log(`  Current disbursements: ${beforeDisbursementsCount}`);

    // Fetch today's live data
    console.log('\n🔄 Fetching live data from CEMES API...');
    
    const collectionsResponse = await execAsync(`curl -s "https://mybranch.cemesportal.com/api/cemes/collections-today"`);
    const disbursementsResponse = await execAsync(`curl -s "https://mybranch.cemesportal.com/api/cemes/disbursements-today"`);
    
    const collectionsData = JSON.parse(collectionsResponse.stdout);
    const disbursementsData = JSON.parse(disbursementsResponse.stdout);
    
    console.log(`  📈 Live collections available: ${collectionsData.length}`);
    console.log(`  📈 Live disbursements available: ${disbursementsData.length}`);

    if (collectionsData.length === 0 && disbursementsData.length === 0) {
      console.log('⚠️  No live data available to capture today');
      return;
    }

    // Process collections
    let collectionsAdded = 0;
    if (collectionsData.length > 0) {
      console.log('\n💾 Storing today\'s collections...');
      
      for (let i = 0; i < collectionsData.length; i += 50) {
        const batch = collectionsData.slice(i, i + 50);
        
        const values = batch.map(c => {
          const ro = (c.ro || '').replace(/'/g, "''");
          const branchName = (c.branchName || '').replace(/'/g, "''");
          const transTimeUnix = Date.parse(c.transTime || new Date().toISOString());
          const apiSyncId = `live_${today}_${c.entityUnit}_${transTimeUnix}_${c.transAmount}`;
          return `(${c.entityUnit}, '${ro}', '${branchName}', ${c.transAmount}, ${transTimeUnix}, ${c.loanId || 0}, ${todayTimestamp}, '${apiSyncId}')`;
        }).join(', ');
        
        const insertSQL = `INSERT OR IGNORE INTO collections (entity_unit, ro, branch_name, trans_amount, trans_time, loan_id, date_stored, api_sync_id) VALUES ${values}`;

        try {
          await execAsync(`wrangler d1 execute cemes --command "${insertSQL}" --remote`);
          collectionsAdded += batch.length;
          process.stdout.write(`    ✅ Collections: ${collectionsAdded}/${collectionsData.length} `);
        } catch (error) {
          console.error(`    ❌ Collection batch failed:`, error.message.substring(0, 100));
        }
      }
      console.log(`\n  ✅ Stored ${collectionsAdded} collections for ${today}`);
    }

    // Process disbursements
    let disbursementsAdded = 0;
    if (disbursementsData.length > 0) {
      console.log('\n💾 Storing today\'s disbursements...');
      
      for (let i = 0; i < disbursementsData.length; i += 50) {
        const batch = disbursementsData.slice(i, i + 50);
        
        const values = batch.map(d => {
          const ro = (d.ro || '').replace(/'/g, "''");
          const branchName = (d.branchName || '').replace(/'/g, "''");
          const transTimeUnix = Date.parse(d.disbursmentDate || new Date().toISOString());
          const disbursmentDateUnix = Date.parse(d.disbursmentDate || new Date().toISOString());
          const apiSyncId = `live_disb_${today}_${d.entityUnit}_${transTimeUnix}_${d.disbursedAmount}`;
          return `(${d.entityUnit}, '${ro}', '${branchName}', ${d.disbursedAmount}, ${transTimeUnix}, ${d.loanId || 0}, ${d.disbursedAmount}, ${d.mpesaCharges || 0}, ${disbursmentDateUnix}, ${todayTimestamp}, '${apiSyncId}')`;
        }).join(', ');
        
        const insertSQL = `INSERT OR IGNORE INTO disbursements (entity_unit, ro, branch_name, trans_amount, trans_time, loan_id, disbursed_amount, mpesa_charges, disbursment_date, date_stored, api_sync_id) VALUES ${values}`;

        try {
          await execAsync(`wrangler d1 execute cemes --command "${insertSQL}" --remote`);
          disbursementsAdded += batch.length;
          process.stdout.write(`Disbursements: ${disbursementsAdded}/${disbursementsData.length}\n`);
        } catch (error) {
          console.error(`    ❌ Disbursement batch failed:`, error.message.substring(0, 100));
        }
      }
      console.log(`  ✅ Stored ${disbursementsAdded} disbursements for ${today}`);
    }

    console.log(`\n🎉 Today's data capture completed!`);
    console.log(`📊 Added: ${collectionsAdded} collections, ${disbursementsAdded} disbursements`);

    // Verify results
    console.log('\n🔍 Verifying updated database...');
    const afterResult = await execAsync(`curl -s "https://mybranch.cemesportal.com/api/verify-database"`);
    const data = JSON.parse(afterResult.stdout);
    
    console.log(`📊 Database now contains:`);
    console.log(`   Collections: ${data.tables.collections.count} (was ${beforeCollectionsCount})`);
    console.log(`   Disbursements: ${data.tables.disbursements.count} (was ${beforeDisbursementsCount})`);
    console.log(`   Latest date: ${data.tables.collections.dateRange?.latest}`);
    console.log(`   Coverage: ${data.tables.collections.dateRange?.earliest} → ${data.tables.collections.dateRange?.latest}`);

  } catch (error) {
    console.error('❌ Error capturing today\'s data:', error.message);
  }
}

captureTodaysData(); 