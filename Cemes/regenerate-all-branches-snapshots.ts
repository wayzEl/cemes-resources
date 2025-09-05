#!/usr/bin/env tsx
import 'dotenv/config';
import { PostgresStorage } from './functions/_shared/storage.js';
import { neon } from '@neondatabase/serverless';

const INTERNAL_ORIGIN = process.env.INTERNAL_ORIGIN || 'https://mybranch.cemesportal.com';

interface Branch {
  id: string;
  name: string;
  entityUnit: number;
  entity?: number;
}

interface BranchesApiResponse {
  success: boolean;
  count: number;
  branches: Branch[];
  lastUpdated: string;
  error?: string;
}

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

async function fetchAllBranches(): Promise<Branch[]> {
  console.log('🔄 Fetching all branches from API...');
  
  const response = await fetch(`${INTERNAL_ORIGIN}/api/branches/cemes-branches`);
  if (!response.ok) {
    throw new Error(`Failed to fetch branches: ${response.status}`);
  }
  
  const data: BranchesApiResponse = await response.json();
  console.log(`✅ Received ${data.count} branches from API`);
  
  return data.branches;
}

async function regenerateSnapshots(sql: any, startDate: string, endDate: string) {
  const branches = await fetchAllBranches();
  const days = daysArray(startDate, endDate);
  
  console.log(`🏢 Branches: ${branches.length} total from API`);
  console.log(`📅 Days: ${days.length} (${startDate} to ${endDate})`);
  console.log(`🔢 Maximum snapshots to process: ${branches.length * days.length}`);
  
  let processedCount = 0;
  let successCount = 0;
  let skippedCount = 0;
  
  for (const day of days) {
    console.log(`\n📅 Processing ${day}:`);
    
    for (const branch of branches) {
      try {
        // Get collections for this branch/day
        const collectionsResult = await sql`
          SELECT COALESCE(SUM(trans_amount), 0) as total
          FROM collections 
          WHERE branch_name = ${branch.name} 
          AND entity_unit = ${branch.entityUnit}
          AND DATE(trans_time) = ${day}
        `;
        const totalCollections = parseFloat(collectionsResult[0]?.total || '0');
        
        // Get disbursements for this branch/day  
        const disbursementsResult = await sql`
          SELECT COALESCE(SUM(disbursed_amount), 0) as total
          FROM disbursements 
          WHERE branch_name = ${branch.name} 
          AND entity_unit = ${branch.entityUnit}
          AND DATE(trans_time) = ${day}
        `;
        const totalDisbursements = parseFloat(disbursementsResult[0]?.total || '0');
        
        // Skip branches with no activity on this day
        if (totalCollections === 0 && totalDisbursements === 0) {
          skippedCount++;
          continue;
        }
        
        // Get opening balance from previous day's closing balance
        const prevDay = new Date(day);
        prevDay.setDate(prevDay.getDate() - 1);
        const prevDayISO = toISO(prevDay);
        
        let openingBalance = 0;
        try {
          const prevSnapshotResult = await sql`
            SELECT closing_balance
            FROM daily_snapshots 
            WHERE branch_name = ${branch.name} 
            AND entity_unit = ${branch.entityUnit}
            AND snapshot_date = ${prevDayISO}
            ORDER BY snapshot_date DESC 
            LIMIT 1
          `;
          if (prevSnapshotResult.length > 0) {
            openingBalance = parseFloat(prevSnapshotResult[0].closing_balance || '0');
          }
        } catch (e) {
          // No previous snapshot, start with 0
        }
        
        const netCashFlow = totalCollections - totalDisbursements;
        const closingBalance = openingBalance + netCashFlow;
        
        // UPSERT snapshot to handle duplicates
        await sql`
          INSERT INTO daily_snapshots (
            branch_name, entity_unit, snapshot_date,
            opening_balance, collections, disbursements, withdrawals,
            transaction_charges, net_cash_flow, closing_balance
          ) VALUES (
            ${branch.name}, ${branch.entityUnit}, ${day},
            ${openingBalance}, ${totalCollections}, ${totalDisbursements}, 0,
            0, ${netCashFlow}, ${closingBalance}
          )
          ON CONFLICT (snapshot_date, entity_unit) 
          DO UPDATE SET
            branch_name = EXCLUDED.branch_name,
            opening_balance = EXCLUDED.opening_balance,
            collections = EXCLUDED.collections,
            disbursements = EXCLUDED.disbursements,
            withdrawals = EXCLUDED.withdrawals,
            transaction_charges = EXCLUDED.transaction_charges,
            net_cash_flow = EXCLUDED.net_cash_flow,
            closing_balance = EXCLUDED.closing_balance
        `;
        
        console.log(`  ✅ ${branch.name}: O:${openingBalance.toLocaleString()} C:${totalCollections.toLocaleString()} D:${totalDisbursements.toLocaleString()} → ${closingBalance.toLocaleString()}`);
        successCount++;
        
      } catch (error) {
        console.error(`  ❌ Error processing ${branch.name} for ${day}:`, error);
      }
      
      processedCount++;
      
      // Progress update every 50 branches
      if (processedCount % 50 === 0) {
        const progress = ((processedCount / (branches.length * days.length)) * 100).toFixed(1);
        console.log(`  📈 Progress: ${progress}% (${processedCount}/${branches.length * days.length})`);
      }
    }
  }
  
  console.log(`\n📊 Final Summary:`);
  console.log(`   • Processed: ${processedCount} branch-day combinations`);
  console.log(`   • Successful: ${successCount} snapshots created/updated`);
  console.log(`   • Skipped: ${skippedCount} (no activity)`);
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
  
  try {
    await regenerateSnapshots(sql, startDate, endDate);
    
    console.log('\n✅ Daily snapshots regeneration completed!');
    console.log('💡 Run the comparison script to validate corrections.');
    
  } catch (error) {
    console.error('❌ Error during snapshot regeneration:', error);
    process.exit(1);
  }
}

main().catch(console.error);
