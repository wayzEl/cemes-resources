#!/usr/bin/env tsx
import 'dotenv/config';
import { neon } from '@neondatabase/serverless';
import { PostgresStorage } from './functions/_shared/storage.js';

// Dynamic branch-to-entity mapping fetched from API
let BRANCH_ENTITY_MAP: Record<string, number> = {};

// Fetch official branch mapping from API
async function fetchBranchMapping(): Promise<void> {
  try {
    const response = await fetch('https://7177099a.cemes.pages.dev/api/branches/cemes-branches');
    if (!response.ok) throw new Error(`API error: ${response.status}`);
    
    const data = await response.json();
    if (data.success && data.branches) {
      BRANCH_ENTITY_MAP = {};
      for (const branch of data.branches) {
        BRANCH_ENTITY_MAP[branch.name.toUpperCase().trim()] = branch.entityUnit;
      }
      console.log(`✅ Fetched ${Object.keys(BRANCH_ENTITY_MAP).length} branches from API`);
    } else {
      throw new Error('Invalid API response structure');
    }
  } catch (error) {
    console.error('⚠️ Failed to fetch branch mapping from API:', error);
    console.log('📋 Using fallback static mapping with known branches');
    
    // Fallback to essential branches only if API fails
    BRANCH_ENTITY_MAP = {
      "KAKAMEGA": 119, "KISII": 168, "KWALE": 52, "MALABA": 154, "HOMABAY": 60,
      "KAJIADO": 28, "NAKURU": 49, "KITALE": 75, "THIKA": 101, "NAIVASHA": 57,
      "GILGIL": 67, "NYAHURURU": 123, "MOLO": 87, "NJORO": 121, "ELDAMA RAVINE": 63,
      "RUIRU": 147, "MWINGI": 79, "NANDI HILLS": 91, "KABARNET": 73, "LITEIN": 86,
      "MWEA": 93, "CHUKA": 59, "KACHIBORA": 71, "SUBUKIA": 149, "RUNYENJES": 145,
      "KAPSABET": 74, "KAPENGURIA": 103, "KAGIO": 72, "RUAI": 146, "NGONG": 122,
      "KIMILILI": 117, "KISUMU": 160, "KASARANI": 162, "MURANGA": 167,
      "LIMURU": 183, "KIAMBU": 187, "KILGORIS": 196
    };
  }
}

function daysArray(startISO: string, endISO: string): string[] {
  const out: string[] = [];
  const s = new Date(startISO);
  const e = new Date(endISO);
  for (let d = new Date(s); d <= e; d.setDate(d.getDate() + 1)) {
    out.push(d.toISOString().split('T')[0]);
  }
  return out;
}

// Opening balance logic moved to PostgresStorage.calculateDynamicOpeningBalance

async function generateSnapshotForDate(sql: any, storage: any, branchName: string, entityUnit: number, date: string, dryRun: boolean): Promise<void> {
  try {
    const normalized = branchName.toUpperCase().trim();

    // Africa/Nairobi day boundaries via AT TIME ZONE
    const collections = await sql(`
      SELECT COALESCE(SUM(trans_amount), 0) AS total
      FROM collections
      WHERE UPPER(TRIM(branch_name)) = $1 AND entity_unit = $2
        AND (to_timestamp(trans_time/1000) AT TIME ZONE 'Africa/Nairobi')::date = $3
    `, [normalized, entityUnit, date]);

    const disbursements = await sql(`
      SELECT 
        COALESCE(SUM(disbursed_amount), 0) AS total,
        COALESCE(SUM(mpesa_charges), 0) AS charges
      FROM disbursements
      WHERE UPPER(TRIM(branch_name)) = $1 AND entity_unit = $2
        AND (to_timestamp(trans_time/1000) AT TIME ZONE 'Africa/Nairobi')::date = $3
    `, [normalized, entityUnit, date]);

    const withdrawals = await sql(`
      SELECT 
        COALESCE(SUM(amount), 0) AS total,
        COALESCE(SUM(mpesa_charges), 0) AS charges
      FROM withdrawals
      WHERE UPPER(TRIM(branch_name)) = $1 AND entity_unit = $2
        AND (to_timestamp(create_date/1000) AT TIME ZONE 'Africa/Nairobi')::date = $3
    `, [normalized, entityUnit, date]);

    const collectionsTotal = parseFloat(collections[0].total.toString());
    const disbursementsTotal = parseFloat(disbursements[0].total.toString());
    const withdrawalsTotal = parseFloat(withdrawals[0].total.toString());
    const withdrawalCharges = parseFloat(withdrawals[0].charges.toString());
    const transactionCharges = parseFloat(disbursements[0].charges.toString()) + withdrawalCharges;

    // Dynamic opening balance via PostgresStorage (with forward cascade)
    const openingBalance = await storage.calculateDynamicOpeningBalance(normalized, entityUnit, new Date(date));

    // Calculate net cash flow and closing balance
    const netCashFlow = collectionsTotal - disbursementsTotal - withdrawalsTotal - transactionCharges;
    const closingBalance = openingBalance + netCashFlow;

    if (dryRun) {
      console.log(`  ✳️ DRY RUN ${normalized}: O:${openingBalance.toLocaleString()} C:${collectionsTotal.toLocaleString()} D:${disbursementsTotal.toLocaleString()} W:${withdrawalsTotal.toLocaleString()} Chg:${transactionCharges.toLocaleString()} → ${closingBalance.toLocaleString()}`);
      return;
    }

    // Clear existing snapshot for this specific entityUnit/date (matches unique constraint)
    await sql(`
      DELETE FROM daily_snapshots 
      WHERE entity_unit = $1 AND snapshot_date = $2
    `, [entityUnit, date]);

    // Insert snapshot
    await sql(`
      INSERT INTO daily_snapshots (
        snapshot_date, 
        branch_name, 
        entity_unit,
        opening_balance,
        collections,
        disbursements, 
        withdrawals,
        transaction_charges,
        net_cash_flow,
        closing_balance,
        created_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
    `, [
      date,
      normalized,
      entityUnit,
      openingBalance,
      collectionsTotal,
      disbursementsTotal,
      withdrawalsTotal,
      transactionCharges,
      netCashFlow,
      closingBalance,
      new Date().toISOString()
    ]);

    console.log(`  ✅ ${normalized}: O:${openingBalance.toLocaleString()} C:${collectionsTotal.toLocaleString()} D:${disbursementsTotal.toLocaleString()} W:${withdrawalsTotal.toLocaleString()} Chg:${transactionCharges.toLocaleString()} → ${closingBalance.toLocaleString()}`);

  } catch (error) {
    console.error(`  ❌ Error generating snapshot for ${branchName} on ${date}:`, error);
  }
}

async function regenerateSnapshots(startISO: string, endISO: string, opts?: { dryRun?: boolean }): Promise<void> {
  const POSTGRES_URL = process.env.POSTGRES_URL || process.env.DATABASE_URL;
  if (!POSTGRES_URL) {
    console.error('❌ No POSTGRES_URL or DATABASE_URL found in environment');
    process.exit(1);
  }

  // Fetch latest branch mapping from API
  await fetchBranchMapping();

  const sql = neon(POSTGRES_URL);
  const storage = new PostgresStorage(process.env as any);
  const dryRun = !!(opts && opts.dryRun);
  
  console.log(`\n📊 Regenerating Daily Snapshots: ${startISO} to ${endISO}`);
  console.log('='.repeat(60));
  console.log(`🕒 Timezone: Africa/Nairobi`);
  if (dryRun) console.log(`🚧 DRY RUN enabled — no DB writes will be performed`);

  try {
    // Get all branches that have data in the corrected period (including withdrawals)
    const branches = await sql(`
      SELECT DISTINCT UPPER(TRIM(branch_name)) AS branch_name
      FROM collections 
      WHERE (to_timestamp(trans_time/1000) AT TIME ZONE 'Africa/Nairobi')::date >= $1 
        AND (to_timestamp(trans_time/1000) AT TIME ZONE 'Africa/Nairobi')::date <= $2
      UNION
      SELECT DISTINCT UPPER(TRIM(branch_name)) AS branch_name
      FROM disbursements
      WHERE (to_timestamp(trans_time/1000) AT TIME ZONE 'Africa/Nairobi')::date >= $1 
        AND (to_timestamp(trans_time/1000) AT TIME ZONE 'Africa/Nairobi')::date <= $2
      UNION
      SELECT DISTINCT UPPER(TRIM(branch_name)) AS branch_name
      FROM withdrawals
      WHERE (to_timestamp(create_date/1000) AT TIME ZONE 'Africa/Nairobi')::date >= $1 
        AND (to_timestamp(create_date/1000) AT TIME ZONE 'Africa/Nairobi')::date <= $2
      ORDER BY branch_name
    `, [startISO, endISO]);
    let branchNames = branches.map((b: any) => b.branch_name);
    
    // Optional branch filter via CLI
    const includeBranchesArg = (process.argv.includes('--branch') ? (process.argv[process.argv.indexOf('--branch') + 1] || '') : '') ||
                               (process.argv.includes('--branches') ? (process.argv[process.argv.indexOf('--branches') + 1] || '') : '');
    if (includeBranchesArg && !includeBranchesArg.startsWith('--')) {
      const includeSet = new Set(includeBranchesArg.split(',').map(s => s.trim().toUpperCase()).filter(Boolean));
      const before = branchNames.length;
      const filtered = branchNames.filter(b => includeSet.has(b.toUpperCase().trim()));
      const missing = Array.from(includeSet).filter(b => !branchNames.includes(b));
      branchNames = filtered;
      console.log(`🔎 Branch filter enabled: processing ${filtered.length}/${before} branches`);
      if (missing.length) console.log(`⚠️  Requested but not present in range: ${missing.join(', ')}`);
    }
    const days = daysArray(startISO, endISO);

    console.log(`🏢 Branches: ${branchNames.length} (${branchNames.join(', ')})`);
    console.log(`📅 Days: ${days.length} (${startISO} to ${endISO})`);
    console.log(`🔢 Total snapshots to generate: ${branchNames.length * days.length}\n`);

    let processed = 0;
    const total = branchNames.length * days.length;

    for (const day of days) {
      console.log(`📅 Processing ${day}:`);
      
      for (const branchName of branchNames) {
        // Normalize branch name to uppercase and trim
        const normalizedBranch = branchName.toUpperCase().trim();
        let entityUnit = BRANCH_ENTITY_MAP[normalizedBranch];
        if (!entityUnit) {
          // Fallback to storage lookup from opening_balances
          try {
            const info = await storage.getBranchByName(normalizedBranch);
            if (info?.entityUnit != null) {
              entityUnit = Number(info.entityUnit);
              BRANCH_ENTITY_MAP[normalizedBranch] = entityUnit; // cache for later
            }
          } catch {}
        }
        if (!entityUnit) {
          console.log(`  ⚠️  No entity unit found for ${normalizedBranch}, skipping`);
          continue;
        }

        await generateSnapshotForDate(sql, storage, normalizedBranch, entityUnit, day, dryRun);
        processed++;
      }
      
      const progress = ((processed / total) * 100).toFixed(1);
      console.log(`  📈 Progress: ${progress}% (${processed}/${total})\n`);
    }

    console.log(`✅ Daily snapshots regeneration completed!`);
    console.log(`📊 Generated ${processed} snapshots across ${days.length} days for ${branchNames.length} branches\n`);
    console.log(`💡 Run the comparison script again to validate the corrections.`);

  } catch (error) {
    console.error('❌ Snapshot regeneration failed:', error);
    process.exit(1);
  }
}

async function main() {
  const args = process.argv.slice(2);
  const getArg = (key: string) => {
    const i = args.indexOf(`--${key}`);
    if (i === -1) return undefined;
    const v = args[i + 1];
    return v && !v.startsWith('--') ? v : undefined;
  };
  const startISO = getArg('start');
  const endISO = getArg('end');
  const dryRun = args.includes('--dry-run');

  if (!startISO || !endISO) {
    console.error('Usage: regenerate-daily-snapshots.ts --start YYYY-MM-DD --end YYYY-MM-DD [--dry-run]');
    process.exit(1);
  }

  await regenerateSnapshots(startISO, endISO, { dryRun });
}

main().catch(console.error);
