import { neon } from '@neondatabase/serverless';
import dotenv from 'dotenv';

dotenv.config();

const DEFAULT_BASE = process.env.CEMES_BASE_URL || 'https://mybranch.cemesportal.com';
const INVESTOR_ID = String(process.env.INVESTOR_ID || '33906');
const NAIVASHA_ENTITY_UNIT = 57;

function sleep(ms: number) { return new Promise(res => setTimeout(res, ms)); }

async function retry<T>(fn: () => Promise<T>, retries = 3, baseDelayMs = 400): Promise<T> {
  let lastErr: any;
  for (let i = 0; i < retries; i++) {
    try {
      return await fn();
    } catch (e) {
      lastErr = e;
      if (i < retries - 1) await sleep(baseDelayMs * (i + 1));
    }
  }
  throw lastErr;
}

async function getCollections(entityUnit: number, date: string, baseUrl = DEFAULT_BASE) {
  const qs = new URLSearchParams({ investorId: INVESTOR_ID, branch: String(entityUnit), startDate: date, endDate: date });
  const url = `${baseUrl}/api/cemes/collections-today?${qs.toString()}`;
  const res = await fetch(url, { method: 'GET', signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`collections ${res.status}`);
  const data = await res.json();
  const list = Array.isArray(data) ? data : Array.isArray((data as any)?.data) ? (data as any).data : Array.isArray((data as any)?.result) ? (data as any).result : [];
  return list.reduce((sum: number, t: any) => sum + (Number.isFinite(Number(t?.transAmount || t?.transactionAmount || t?.amountCollected || t?.amount || t?.value)) ? Number(t?.transAmount || t?.transactionAmount || t?.amountCollected || t?.amount || t?.value) : 0), 0);
}

async function getDisbursements(entityUnit: number, date: string, baseUrl = DEFAULT_BASE) {
  const qs = new URLSearchParams({ investorId: INVESTOR_ID, branch: String(entityUnit), startDate: date, endDate: date });
  const url = `${baseUrl}/api/cemes/disbursements-today?${qs.toString()}`;
  const res = await fetch(url, { method: 'GET', signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`disbursements ${res.status}`);
  const data = await res.json();
  const list = Array.isArray(data) ? data : Array.isArray((data as any)?.data) ? (data as any).data : Array.isArray((data as any)?.result) ? (data as any).result : [];
  const amount = list.reduce((sum: number, d: any) => sum + (Number.isFinite(Number(d?.disbursedAmount || d?.transAmount || d?.amount || d?.value)) ? Number(d?.disbursedAmount || d?.transAmount || d?.amount || d?.value) : 0), 0);
  const charges = list.reduce((sum: number, d: any) => sum + (Number.isFinite(Number(d?.mpesaCharges || d?.charges || d?.transactionCharges)) ? Number(d?.mpesaCharges || d?.charges || d?.transactionCharges) : 0), 0);
  return { amount, charges };
}

async function getWithdrawals(entityUnit: number, date: string, sql?: any, baseUrl = DEFAULT_BASE) {
  try {
    const url = `${baseUrl}/api/cemes/withdrawals-hybrid`;
    const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
    if (res.ok) {
      const data = await res.json();
      const list = Array.isArray(data) ? data : Array.isArray((data as any)?.data) ? (data as any).data : Array.isArray((data as any)?.result) ? (data as any).result : [];
      const filtered = list.filter((w: any) => {
        const wDate = new Date(w?.createDate || w?.dateTime || w?.date || w?.createdAt);
        if (!(wDate instanceof Date) || isNaN(wDate.getTime())) return false;
        const iso = wDate.toISOString().slice(0, 10);
        if (iso !== date) return false;
        const unit = Number(w?.entityUnit);
        return Number.isFinite(unit) && unit === Number(entityUnit);
      });
      const amount = filtered.reduce((s: number, w: any) => s + (Number.isFinite(Number(w?.amount)) ? Number(w?.amount) : 0), 0);
      const charges = filtered.reduce((s: number, w: any) => s + (Number.isFinite(Number(w?.mpesaCharges || w?.charges || w?.transactionCharges)) ? Number(w?.mpesaCharges || w?.charges || w?.transactionCharges) : 0), 0);
      return { amount, charges };
    }
  } catch {}
  
  if (sql) {
    try {
      const rows: any = await sql`
        SELECT 
          COALESCE(SUM(amount),0) AS total_amount,
          COALESCE(SUM(mpesa_charges),0) AS total_charges
        FROM withdrawals
        WHERE entity_unit = ${entityUnit}
          AND create_date::date = ${date}::date
      `;
      const amt = Number(rows?.[0]?.total_amount || 0);
      const chg = Number(rows?.[0]?.total_charges || 0);
      return { amount: amt, charges: chg };
    } catch {}
  }
  return { amount: 0, charges: 0 };
}

async function main() {
  console.log('🔍 NAIVASHA DISCREPANCY INVESTIGATION');
  console.log('====================================');
  
  // Key balances
  const adminSet25th = 646607.49;    // From 25th CSV (admin panel)
  const computed28th = 667091.49;    // From 28th CSV  
  const expected29th = 508209.49;    // From 29th expected CSV
  const systemComputed29th = 728531.49; // From our comparison test
  
  console.log(`🏁 Starting (25th Admin): ${adminSet25th.toLocaleString()}`);
  console.log(`📊 System 28th OB: ${computed28th.toLocaleString()}`);
  console.log(`🎯 Expected 29th OB: ${expected29th.toLocaleString()}`);
  console.log(`💻 System Computed 29th: ${systemComputed29th.toLocaleString()}`);
  console.log(`⚠️  Total Discrepancy: ${(systemComputed29th - expected29th).toLocaleString()}`);
  
  // Connect to DB if available
  const dbUrl = process.env.POSTGRES_URL || process.env.DATABASE_URL || '';
  const sql = dbUrl ? neon(dbUrl) : undefined;
  
  console.log('\n📅 DAILY TRANSACTION TRACE');
  console.log('===========================');
  
  const dates = ['2025-08-25', '2025-08-26', '2025-08-27', '2025-08-28'];
  let runningBalance = adminSet25th;
  
  for (const date of dates) {
    try {
      console.log(`\n📅 ${date}:`);
      console.log(`   Opening: ${runningBalance.toLocaleString()}`);
      
      const collections = await retry(() => getCollections(NAIVASHA_ENTITY_UNIT, date));
      const { amount: disbursements, charges: disbCharges } = await retry(() => getDisbursements(NAIVASHA_ENTITY_UNIT, date));
      const { amount: withdrawals, charges: wdCharges } = await getWithdrawals(NAIVASHA_ENTITY_UNIT, date, sql);
      
      const totalCharges = disbCharges + wdCharges;
      const dayNet = collections - disbursements - withdrawals - totalCharges;
      const endBalance = runningBalance + dayNet;
      
      console.log(`   Collections: +${collections.toLocaleString()}`);
      console.log(`   Disbursements: -${disbursements.toLocaleString()}`);
      console.log(`   Withdrawals: -${withdrawals.toLocaleString()}`);
      console.log(`   Charges: -${totalCharges.toLocaleString()}`);
      console.log(`   NET: ${dayNet.toLocaleString()}`);
      console.log(`   Closing: ${endBalance.toLocaleString()}`);
      
      runningBalance = endBalance;
      
      await sleep(150); // Rate limiting
    } catch (e: any) {
      console.error(`   ❌ Error on ${date}: ${e.message}`);
    }
  }
  
  console.log('\n🔢 ANALYSIS');
  console.log('============');
  
  // Calculate the 29th balance using system logic (same as 28th + Aug 28th net)
  const finalSystemBalance = runningBalance;
  
  console.log(`System final (29th): ${finalSystemBalance.toLocaleString()}`);
  console.log(`Expected 29th: ${expected29th.toLocaleString()}`);
  console.log(`Difference: ${(finalSystemBalance - expected29th).toLocaleString()}`);
  
  // Key insights
  const growth25to28 = computed28th - adminSet25th;
  const expectedGrowth28to29 = expected29th - computed28th;
  const actualGrowth28to29 = finalSystemBalance - computed28th;
  
  console.log('\n📈 GROWTH ANALYSIS');
  console.log('==================');
  console.log(`25th→28th Growth: ${growth25to28.toLocaleString()}`);
  console.log(`Expected 28th→29th: ${expectedGrowth28to29.toLocaleString()}`);
  console.log(`Actual 28th→29th: ${actualGrowth28to29.toLocaleString()}`);
  
  console.log('\n🚨 DISCREPANCY SOURCES');
  console.log('=====================');
  
  if (expectedGrowth28to29 < 0) {
    console.log(`❗ Expected decrease of ${Math.abs(expectedGrowth28to29).toLocaleString()} from 28th→29th`);
    console.log(`❗ But system shows increase of ${actualGrowth28to29.toLocaleString()}`);
    console.log(`❗ Total swing: ${(actualGrowth28to29 - expectedGrowth28to29).toLocaleString()}`);
  }
  
  // Check if 28th balance itself is correct
  if (Math.abs(runningBalance - computed28th) > 0.01) {
    console.log(`⚠️  28th balance mismatch: computed=${runningBalance.toLocaleString()} vs CSV=${computed28th.toLocaleString()}`);
  } else {
    console.log(`✅ 28th balance matches CSV exactly`);
  }
  
  console.log('\n💡 CONCLUSION');
  console.log('=============');
  console.log('The 220K excess appears to come from either:');
  console.log('1. Expected 29th CSV has wrong starting assumptions');
  console.log('2. Missing transactions not reflected in expected data');
  console.log('3. Different calculation methodology for expected vs system');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch(err => {
    console.error('❌ Failed:', err);
    process.exit(1);
  });
}
