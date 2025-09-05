#!/usr/bin/env tsx
import 'dotenv/config';
import { PostgresStorage } from './functions/_shared/storage.js';
import { neon } from '@neondatabase/serverless';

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

async function regenerateSnapshots(storage: PostgresStorage, startDate: string, endDate: string) {
  const branches = Object.keys(BRANCH_ENTITY_MAP);
  const days = daysArray(startDate, endDate);
  
  console.log(`🏢 Branches: ${branches.length} (${branches.join(', ')})`);
  console.log(`📅 Days: ${days.length} (${startDate} to ${endDate})`);
  console.log(`🔢 Total snapshots to generate: ${branches.length * days.length}`);
  
  let processedCount = 0;
  const totalSnapshots = branches.length * days.length;
  
  for (const day of days) {
    console.log(`\n📅 Processing ${day}:`);
    
    for (const branch of branches) {
      const entityUnit = BRANCH_ENTITY_MAP[branch];
      
      try {
        // Get collections for this branch/day
        const collections = await storage.getCollections(branch, entityUnit, day, day);
        const totalCollections = collections.reduce((sum, c) => sum + (c.trans_amount || 0), 0);
        
        // Get disbursements for this branch/day  
        const disbursements = await storage.getDisbursements(branch, entityUnit, day, day);
        const totalDisbursements = disbursements.reduce((sum, d) => sum + (d.disbursed_amount || d.trans_amount || 0), 0);
        
        // Get withdrawals (may be 0)
        const withdrawals = await storage.getWithdrawals(branch, entityUnit, day, day);
        const totalWithdrawals = withdrawals.reduce((sum, w) => sum + (w.withdrawal_amount || 0), 0);
        
        // Calculate opening balance from previous day's closing balance
        const prevDay = new Date(day);
        prevDay.setDate(prevDay.getDate() - 1);
        const prevDayISO = toISO(prevDay);
        
        let openingBalance = 0;
        try {
          const prevSnapshot = await storage.getBranchSnapshotData(branch, entityUnit, prevDayISO, prevDayISO);
          if (prevSnapshot.length > 0) {
            openingBalance = prevSnapshot[0].closing_balance || 0;
          }
        } catch (e) {
          // No previous snapshot, start with 0
        }
        
        const netCashFlow = totalCollections - totalDisbursements - totalWithdrawals;
        const closingBalance = openingBalance + netCashFlow;
        
        // Insert/update snapshot
        await storage.insertDailySnapshot({
          branch_name: branch,
          entity_unit: entityUnit,
          snapshot_date: day,
          total_collections: totalCollections,
          total_disbursements: totalDisbursements,
          total_withdrawals: totalWithdrawals,
          net_cash_flow: netCashFlow,
          opening_balance: openingBalance,
          closing_balance: closingBalance
        });
        
        console.log(`  ✅ ${branch}: O:${openingBalance.toLocaleString()} C:${totalCollections.toLocaleString()} D:${totalDisbursements.toLocaleString()} → ${closingBalance.toLocaleString()}`);
        
      } catch (error) {
        console.error(`  ❌ Error processing ${branch} for ${day}:`, error);
      }
      
      processedCount++;
    }
    
    const progress = ((processedCount / totalSnapshots) * 100).toFixed(1);
    console.log(`  📈 Progress: ${progress}% (${processedCount}/${totalSnapshots})`);
  }
}

async function main() {
  const startDate = '2025-08-01';
  const endDate = '2025-08-22';
  
  console.log(`📊 Regenerating Daily Snapshots: ${startDate} to ${endDate}`);
  console.log('============================================================');
  
  const databaseUrl = process.env.POSTGRES_URL || process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error('❌ Database URL not found in environment variables');
    process.exit(1);
  }
  
  const sql = neon(databaseUrl);
  const storage = new PostgresStorage(sql);
  
  try {
    await regenerateSnapshots(storage, startDate, endDate);
    
    console.log('\n✅ Daily snapshots regeneration completed!');
    console.log(`📊 Generated snapshots for full August across ${Object.keys(BRANCH_ENTITY_MAP).length} branches`);
    console.log('\n💡 Run the comparison script again to validate the corrections.');
    
  } catch (error) {
    console.error('❌ Error during snapshot regeneration:', error);
    process.exit(1);
  }
}

main().catch(console.error);
