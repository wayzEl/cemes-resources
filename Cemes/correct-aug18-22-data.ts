#!/usr/bin/env tsx
import 'dotenv/config';
import { PostgresStorage } from './functions/_shared/storage.js';
import { neon } from '@neondatabase/serverless';

const EXTERNAL_ORIGIN = process.env.EXTERNAL_ORIGIN || 'https://api.cemesportal.com';
const INVESTOR_ID = process.env.INVESTOR_ID || '35034';

// Branch-to-entity mapping from existing system
const BRANCH_ENTITY_MAP: Record<string, number> = {
  "KAKAMEGA": 119,
  "KISII": 168,
  "KWALE": 52,
  "MALABA": 154,
  "HOMABAY": 60,
  "KAJIADO": 28,
  "NAKURU": 49,
  "KITALE": 75,
  "THIKA": 101,
  "NAIVASHA": 57,
  "GILGIL": 67,
  "NYAHURURU": 123,
  "MOLO": 87,
  "NJORO": 121,
  "ELDAMA RAVINE": 63,
  "RUIRU": 147,
  "MWINGI": 79,
  "NANDI HILLS": 91,
  "KABARNET": 73,
  "LITEIN": 86,
  "MWEA": 93,
  "CHUKA": 59,
  "KACHIBORA": 71,
  "SUBUKIA": 149,
  "RUNYENJES": 145,
  "KAPSABET": 74,
  "KAPENGURIA": 103,
  "KAGIO": 72,
  "RUAI": 146,
  "Ngong": 122,
  "KIMILILI": 117,
  "KISUMU": 160,
  "KASARANI": 162,
  "MURANGA": 167,
  "LIMURU": 183,
  "KIAMBU": 187,
  "KILGORIS": 196
};

type ExternalCollection = {
  entityUnit: number;
  ro: string;
  branchName: string;
  transAmount: number;
  transTime: string;
};

type ExternalDisbursement = {
  entityUnit: number;
  loanId: number;
  ro: string;
  branchName: string;
  disbursedAmount: number;
  mpesaCharges: number;
  disbursmentDate: string;
};

function daysArray(startISO: string, endISO: string): string[] {
  const out: string[] = [];
  const s = new Date(startISO);
  const e = new Date(endISO);
  for (let d = new Date(s); d <= e; d.setDate(d.getDate() + 1)) {
    out.push(d.toISOString().split('T')[0]);
  }
  return out;
}

async function fetchWithRetry(url: string, options?: RequestInit, retries = 3): Promise<Response> {
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const resp = await fetch(url, options);
      if (resp.ok) return resp;
      if (resp.status >= 500 && resp.status < 600 && attempt < retries) {
        await delay(1000 * Math.pow(2, attempt));
        continue;
      }
      return resp;
    } catch (e) {
      if (attempt < retries) {
        await delay(1000 * Math.pow(2, attempt));
        continue;
      }
      throw e;
    }
  }
  throw new Error('Max retries exceeded');
}

function delay(ms: number) { return new Promise(res => setTimeout(res, ms)); }

async function fetchExternalDataForDateRange(startISO: string, endISO: string): Promise<{
  collections: ExternalCollection[];
  disbursements: ExternalDisbursement[];
}> {
  const collections: ExternalCollection[] = [];
  const disbursements: ExternalDisbursement[] = [];
  
  console.log(`\n🔄 Fetching external data from ${startISO} to ${endISO}...`);
  
  const days = daysArray(startISO, endISO);
  for (let i = 0; i < days.length; i++) {
    const day = days[i];
    console.log(`📅 Fetching ${day} (${i + 1}/${days.length})...`);
    
    const makeUrl = (path: string) => {
      const u = new URL(`${EXTERNAL_ORIGIN}${path}`);
      u.searchParams.set('investorId', INVESTOR_ID);
      u.searchParams.set('startDate', day);
      u.searchParams.set('endDate', day);
      return u.toString();
    };

    try {
      const [colsResp, disbResp] = await Promise.all([
        fetchWithRetry(makeUrl('/api/Franchise/CollectionsToday'), {
          method: 'POST',
          body: '',
          headers: { 'accept': '*/*' }
        }),
        fetchWithRetry(makeUrl('/api/Franchise/DisbursementsToday'), {
          method: 'POST',
          body: '',
          headers: { 'accept': '*/*' }
        }),
      ]);

      if (colsResp.ok) {
        const dayCollections = await colsResp.json() as ExternalCollection[];
        if (Array.isArray(dayCollections)) {
          collections.push(...dayCollections);
          console.log(`  ✅ Collections: ${dayCollections.length} records`);
        }
      } else {
        console.log(`  ❌ Collections failed: ${colsResp.status}`);
      }

      if (disbResp.ok) {
        const dayDisbursements = await disbResp.json() as ExternalDisbursement[];
        if (Array.isArray(dayDisbursements)) {
          disbursements.push(...dayDisbursements);
          console.log(`  ✅ Disbursements: ${dayDisbursements.length} records`);
        }
      } else {
        console.log(`  ❌ Disbursements failed: ${disbResp.status}`);
      }
    } catch (error) {
      console.log(`  ❌ Error fetching ${day}:`, error);
    }

    // Rate limiting
    if (i < days.length - 1) await delay(300);
  }

  console.log(`\n📊 Total fetched: ${collections.length} collections, ${disbursements.length} disbursements`);
  return { collections, disbursements };
}

async function clearExistingData(sql: any, startISO: string, endISO: string): Promise<void> {
  console.log(`\n🗑️ Clearing existing data from ${startISO} to ${endISO}...`);
  
  try {
    // Clear collections
    const collectionsResult = await sql(`
      DELETE FROM collections 
      WHERE trans_time::date >= $1 AND trans_time::date <= $2
    `, [startISO, endISO]);
    console.log(`  ✅ Cleared ${collectionsResult.length || 0} collections`);

    // Clear disbursements  
    const disbursementsResult = await sql(`
      DELETE FROM disbursements 
      WHERE trans_time::date >= $1 AND trans_time::date <= $2
    `, [startISO, endISO]);
    console.log(`  ✅ Cleared ${disbursementsResult.length || 0} disbursements`);

    // Clear withdrawals
    const withdrawalsResult = await sql(`
      DELETE FROM withdrawals 
      WHERE create_date::date >= $1 AND create_date::date <= $2
    `, [startISO, endISO]);
    console.log(`  ✅ Cleared ${withdrawalsResult.length || 0} withdrawals`);

    // Clear daily snapshots
    const snapshotsResult = await sql(`
      DELETE FROM daily_snapshots 
      WHERE snapshot_date >= $1 AND snapshot_date <= $2
    `, [startISO, endISO]);
    console.log(`  ✅ Cleared ${snapshotsResult.length || 0} daily snapshots`);

  } catch (error) {
    console.error('❌ Error clearing data:', error);
    throw error;
  }
}

async function insertCorrectData(sql: any, collections: ExternalCollection[], disbursements: ExternalDisbursement[]): Promise<void> {
  console.log(`\n💾 Inserting correct data...`);
  
  try {
    // Insert collections
    if (collections.length > 0) {
      console.log(`📥 Inserting ${collections.length} collections...`);
      
      for (let i = 0; i < collections.length; i += 100) {
        const batch = collections.slice(i, i + 100);
        const values = batch.map((c, idx) => {
          const paramOffset = idx * 6;
          return `($${paramOffset + 1}, $${paramOffset + 2}, $${paramOffset + 3}, $${paramOffset + 4}, $${paramOffset + 5}, $${paramOffset + 6})`;
        }).join(', ');
        
        const params: any[] = [];
        batch.forEach(c => {
          const entityUnit = BRANCH_ENTITY_MAP[c.branchName] || c.entityUnit;
          params.push(
            entityUnit,
            c.ro || '',
            c.branchName,
            c.transAmount,
            new Date(c.transTime).toISOString(),
            new Date().toISOString()
          );
        });
        
        await sql(`
          INSERT INTO collections (entity_unit, ro, branch_name, trans_amount, trans_time, date_stored)
          VALUES ${values}
        `, params);
        
        console.log(`  ✅ Batch ${Math.floor(i / 100) + 1}: ${batch.length} collections`);
      }
    }

    // Insert disbursements
    if (disbursements.length > 0) {
      console.log(`📥 Inserting ${disbursements.length} disbursements...`);
      
      for (let i = 0; i < disbursements.length; i += 100) {
        const batch = disbursements.slice(i, i + 100);
        const values = batch.map((d, idx) => {
          const paramOffset = idx * 9;
          return `($${paramOffset + 1}, $${paramOffset + 2}, $${paramOffset + 3}, $${paramOffset + 4}, $${paramOffset + 5}, $${paramOffset + 6}, $${paramOffset + 7}, $${paramOffset + 8}, $${paramOffset + 9})`;
        }).join(', ');
        
        const params: any[] = [];
        batch.forEach(d => {
          const entityUnit = BRANCH_ENTITY_MAP[d.branchName] || d.entityUnit;
          params.push(
            entityUnit,
            d.ro || '',
            d.branchName,
            d.disbursedAmount,
            d.disbursedAmount, // trans_amount = disbursed_amount
            new Date(d.disbursmentDate).toISOString(),
            d.loanId || null,
            d.mpesaCharges || 0,
            new Date().toISOString()
          );
        });
        
        await sql(`
          INSERT INTO disbursements (entity_unit, ro, branch_name, disbursed_amount, trans_amount, trans_time, loan_id, mpesa_charges, date_stored)
          VALUES ${values}
        `, params);
        
        console.log(`  ✅ Batch ${Math.floor(i / 100) + 1}: ${batch.length} disbursements`);
      }
    }

  } catch (error) {
    console.error('❌ Error inserting data:', error);
    throw error;
  }
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length < 4 || args[0] !== '--start' || args[2] !== '--end') {
    console.error('Usage: correct-aug18-22-data.ts --start YYYY-MM-DD --end YYYY-MM-DD');
    process.exit(1);
  }

  const startISO = args[1];
  const endISO = args[3];

  console.log(`🔧 Data Correction: ${startISO} to ${endISO}`);
  console.log('=====================================');

  // Initialize database connection
  const POSTGRES_URL = process.env.POSTGRES_URL || process.env.DATABASE_URL;
  if (!POSTGRES_URL) {
    console.error('❌ No POSTGRES_URL or DATABASE_URL found in environment');
    process.exit(1);
  }

  const sql = neon(POSTGRES_URL);

  try {
    // Step 1: Fetch correct external data
    const externalData = await fetchExternalDataForDateRange(startISO, endISO);

    // Step 2: Clear existing incorrect data
    await clearExistingData(sql, startISO, endISO);

    // Step 3: Insert correct external data
    await insertCorrectData(sql, externalData.collections, externalData.disbursements);

    console.log(`\n✅ Data correction completed successfully!`);
    console.log(`📊 Summary:`);
    console.log(`   • ${externalData.collections.length} collections corrected`);
    console.log(`   • ${externalData.disbursements.length} disbursements corrected`);
    console.log(`\n💡 Run the comparison script again to validate corrections.`);

  } catch (error) {
    console.error('❌ Data correction failed:', error);
    process.exit(1);
  }
}

main().catch(console.error);
