import { exec } from 'child_process';
import { promisify } from 'util';
import 'dotenv/config';

const execAsync = promisify(exec);

async function backfill() {
  const startDate = new Date('2025-06-18');
  const endDate = new Date(); // Today
  const promises = [];

  console.log('Backfilling historical data from Cemes API to D1...');
  console.log(`Period: ${startDate.toISOString().split('T')[0]} to ${endDate.toISOString().split('T')[0]}`);
  
  if (!process.env.CLOUDFLARE_ACCOUNT_ID || !process.env.CLOUDFLARE_DATABASE_ID || !process.env.CLOUDFLARE_API_TOKEN) {
    console.error("❌ Missing Cloudflare credentials. Please set CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_DATABASE_ID, and CLOUDFLARE_API_TOKEN in your environment.");
    process.exit(1);
  }

  for (let d = new Date(startDate); d <= endDate; d.setDate(d.getDate() + 1)) {
    const dateStr = d.toISOString().split('T')[0];
    console.log(`Queueing backfill for ${dateStr}`);
    
    // Execute the new snapshot script for each day
    const command = `node tasks/create-daily-snapshot.js --date=${dateStr}`;
    
    const promise = execAsync(command)
      .then(({ stdout, stderr }) => {
        console.log(`\n--- Output for ${dateStr} ---`);
        if (stdout) console.log(stdout);
        if (stderr) console.error(stderr);
        console.log(`--- End of Output for ${dateStr} ---\n`);
      })
      .catch(error => {
        console.error(`Failed to backfill data for ${dateStr}:`, error);
      });
    promises.push(promise);
  }

  console.log(`Waiting for ${promises.length} backfill tasks to complete...`);
  await Promise.all(promises);
  console.log('All backfill tasks have been processed.');
}

backfill();
