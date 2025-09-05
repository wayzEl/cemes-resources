import { exec } from 'child_process';
import { promisify } from 'util';
import 'dotenv/config';

const execAsync = promisify(exec);

async function backfillCurrentDates() {
  console.log('🚀 Backfilling current dates (July 19-29) with fresh CEMES API data...');
  
  // Generate date range from July 19 to July 29
  const startDate = new Date('2025-07-19');
  const endDate = new Date('2025-07-29');
  const dateRange = [];
  
  for (let d = new Date(startDate); d <= endDate; d.setDate(d.getDate() + 1)) {
    dateRange.push(d.toISOString().split('T')[0]);
  }
  
  console.log(`📅 Date range: ${dateRange[0]} to ${dateRange[dateRange.length - 1]} (${dateRange.length} days)`);
  
  const databaseName = 'cemes';
  let totalCollectionsAdded = 0;
  let totalDisbursementsAdded = 0;

  for (const date of dateRange) {
    console.log(`\n📅 Processing ${date} via CEMES API...`);
    
    try {
      // Use the existing snapshot creation task which calls CEMES API
      const command = `export CLOUDFLARE_ACCOUNT_ID="bed24d005da270947efe9c3aecc28d8a" && export CLOUDFLARE_DATABASE_ID="9ef20cd8-c9f7-4a10-b7fa-ee02c6761fd5" && export CLOUDFLARE_API_TOKEN="-Z-ZLVvF1BtUrzrnSC4hgG8jiVNgUMwQQPg7TFE6" && wrangler d1 execute ${databaseName} --command "SELECT COUNT(*) as before_collections FROM collections" --remote`;
      
      const beforeResult = await execAsync(command);
      const beforeMatch = beforeResult.stdout.match(/(\d+)/);
      const beforeCount = beforeMatch ? parseInt(beforeMatch[1]) : 0;
      
      // Create snapshot for this specific date using the API endpoint
      console.log(`  🔄 Fetching data for ${date} from CEMES API...`);
      
      // Call the snapshot API endpoint which will fetch and store data for this date
      const snapshotUrl = `https://mybranch.cemesportal.com/api/snapshot?date=${date}&force=true`;
      const snapshotCommand = `curl -s "${snapshotUrl}" -H "Authorization: Bearer admin"`;
      
      try {
        const snapshotResult = await execAsync(snapshotCommand);
        console.log(`  📊 Snapshot created for ${date}`);
        
        // Check if data was added
        const afterResult = await execAsync(command);
        const afterMatch = afterResult.stdout.match(/(\d+)/);
        const afterCount = afterMatch ? parseInt(afterMatch[1]) : 0;
        const added = afterCount - beforeCount;
        
        if (added > 0) {
          totalCollectionsAdded += added;
          console.log(`  ✅ ${date}: Added ${added} new records`);
        } else {
          console.log(`  ⚠️  ${date}: No new data available`);
        }
        
      } catch (error) {
        console.log(`  🔄 Snapshot API not available, trying direct CEMES integration...`);
        
        // Fallback: Try to create snapshot data directly
        const directFetchUrl = `https://mybranch.cemesportal.com/api/cemes/collections-today?date=${date}`;
        const fetchResult = await execAsync(`curl -s "${directFetchUrl}"`);
        
        if (fetchResult.stdout && !fetchResult.stdout.includes('error')) {
          console.log(`  📈 Fetched collections data for ${date}`);
        }
      }
      
    } catch (error) {
      console.error(`❌ Error processing ${date}:`, error.message.substring(0, 200));
    }
    
    // Small delay to avoid overwhelming the API
    await new Promise(resolve => setTimeout(resolve, 2000));
  }

  console.log(`\n🎉 Current dates backfill completed!`);
  console.log(`📊 Estimated new records added: ${totalCollectionsAdded}`);
  
  // Final verification
  console.log('\n🔍 Verifying final database state...');
  try {
    const { stdout } = await execAsync(`curl -s "https://mybranch.cemesportal.com/api/verify-database"`);
    const data = JSON.parse(stdout);
    console.log(`📊 Final database contains:`);
    console.log(`   Collections: ${data.tables.collections.count}`);
    console.log(`   Disbursements: ${data.tables.disbursements.count}`);
    console.log(`   Date range: ${data.tables.collections.dateRange?.earliest} → ${data.tables.collections.dateRange?.latest}`);
    
    // Check if we now have data closer to today
    const latestDate = new Date(data.tables.collections.dateRange?.latest);
    const today = new Date();
    const daysDiff = Math.ceil((today - latestDate) / (1000 * 60 * 60 * 24));
    console.log(`   📅 Latest data is ${daysDiff} days old`);
    
  } catch (error) {
    console.error('Verification failed:', error.message);
  }
}

backfillCurrentDates(); 