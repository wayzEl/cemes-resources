import { exec } from 'child_process';
import { promisify } from 'util';
import 'dotenv/config';

const execAsync = promisify(exec);

async function backfillFromJuly21() {
  const startDate = new Date('2025-07-21');
  const endDate = new Date(); // Today (July 29)
  const promises = [];

  console.log('🚀 Backfilling data from July 21st to today...');
  console.log(`Period: ${startDate.toISOString().split('T')[0]} to ${endDate.toISOString().split('T')[0]}`);
  
  if (!process.env.CLOUDFLARE_ACCOUNT_ID || !process.env.CLOUDFLARE_DATABASE_ID || !process.env.CLOUDFLARE_API_TOKEN) {
    console.error("❌ Missing Cloudflare credentials. Please set CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_DATABASE_ID, and CLOUDFLARE_API_TOKEN in your environment.");
    process.exit(1);
  }

  console.log(`✅ Using Account: ${process.env.CLOUDFLARE_ACCOUNT_ID}`);
  console.log(`✅ Using Database: ${process.env.CLOUDFLARE_DATABASE_ID}`);
  console.log(`✅ API Token: ${process.env.CLOUDFLARE_API_TOKEN ? 'Set' : 'Missing'}`);

  for (let d = new Date(startDate); d <= endDate; d.setDate(d.getDate() + 1)) {
    const dateStr = d.toISOString().split('T')[0];
    console.log(`📅 Queueing backfill for ${dateStr}`);
    
    // Execute the snapshot script for each day
    const command = `node tasks/create-daily-snapshot.js --date=${dateStr}`;
    
    const promise = execAsync(command)
      .then(({ stdout, stderr }) => {
        console.log(`\n✅ --- Success for ${dateStr} ---`);
        if (stdout) console.log(stdout);
        if (stderr) console.error(stderr);
        console.log(`--- End of Output for ${dateStr} ---\n`);
      })
      .catch(error => {
        console.error(`❌ Failed to backfill data for ${dateStr}:`, error);
      });
    promises.push(promise);
  }

  console.log(`⏳ Waiting for ${promises.length} backfill tasks to complete...`);
  await Promise.all(promises);
  console.log('🎉 All backfill tasks completed!');
  
  // Verify the data was added
  console.log('🔍 Verifying data was added to database...');
  try {
    const verifyCommand = `curl -s "https://46ed1d31.cemes.pages.dev/api/debug-data" | head -c 200`;
    const { stdout } = await execAsync(verifyCommand);
    console.log('Database verification:', stdout);
  } catch (error) {
    console.error('Verification failed:', error);
  }
}

backfillFromJuly21(); 