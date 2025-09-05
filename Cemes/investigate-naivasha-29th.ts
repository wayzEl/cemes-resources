import { neon } from '@neondatabase/serverless';
import dotenv from 'dotenv';

dotenv.config();

const DEFAULT_BASE = process.env.CEMES_BASE_URL || 'https://mybranch.cemesportal.com';
const INVESTOR_ID = String(process.env.INVESTOR_ID || '33906');
const NAIVASHA_ENTITY_UNIT = 57; // From admin mappings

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
  // Try HTTP endpoint first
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
  
  // DB fallback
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
  console.log('🔍 NAIVASHA Balance Investigation');
  console.log('=====================================');
  
  // Known values from comparison test  
  const ob28 = 667091.49; // From 28th OB CSV (actually this was the 28th OB, not 25th)
  const expected29 = 508209.49; // From expected CSV
  const computed29 = 728531.49; // From system calculation
  const difference = computed29 - expected29;
  
  console.log(`📊 28th Opening Balance: ${ob28.toLocaleString()}`);
  console.log(`🎯 Expected 29th OB: ${expected29.toLocaleString()}`);
  console.log(`💻 System Computed 29th OB: ${computed29.toLocaleString()}`);
  console.log(`⚠️  Difference: ${difference.toLocaleString()}`);
  
  // Connect to DB if available
  const dbUrl = process.env.POSTGRES_URL || process.env.DATABASE_URL || '';
  const sql = dbUrl ? neon(dbUrl) : undefined;
  
  console.log('\n📅 Aug 28th Transaction Analysis:');
  console.log('==================================');
  
  const date = '2025-08-28';
  let runningBalance = ob28;
  
  try {
    console.log(`\n📅 ${date}:`);
    
    const collections = await retry(() => getCollections(NAIVASHA_ENTITY_UNIT, date));
    const { amount: disbursements, charges: disbCharges } = await retry(() => getDisbursements(NAIVASHA_ENTITY_UNIT, date));
    const { amount: withdrawals, charges: wdCharges } = await getWithdrawals(NAIVASHA_ENTITY_UNIT, date, sql);
    
    const totalCharges = disbCharges + wdCharges;
    const dayNet = collections - disbursements - withdrawals - totalCharges;
    const endBalance = runningBalance + dayNet;
    
    console.log(`   Collections: ${collections.toLocaleString()}`);
    console.log(`   Disbursements: ${disbursements.toLocaleString()}`);
    console.log(`   Withdrawals: ${withdrawals.toLocaleString()}`);
    console.log(`   Charges: ${totalCharges.toLocaleString()}`);
    console.log(`   Day Net: ${dayNet.toLocaleString()}`);
    console.log(`   Starting: ${runningBalance.toLocaleString()}`);
    console.log(`   Ending: ${endBalance.toLocaleString()}`);
    
    runningBalance = endBalance;
  } catch (e: any) {
    console.error(`   ❌ Error on ${date}: ${e.message}`);
  }
  
  console.log('\n🔢 Final Analysis:');
  console.log('==================');
  console.log(`Final computed balance: ${runningBalance.toLocaleString()}`);
  console.log(`Expected 29th balance: ${expected29.toLocaleString()}`);
  console.log(`Difference: ${(runningBalance - expected29).toLocaleString()}`);
  
  if (Math.abs(runningBalance - computed29) < 0.01) {
    console.log('✅ Calculation matches previous comparison test');
  } else {
    console.log('❌ Calculation differs from previous test - possible data inconsistency');
  }
  
  // Analysis of the gap
  const expectedIncrease = expected29 - ob28;
  const actualIncrease = runningBalance - ob28;
  
  console.log('\n📈 Growth Analysis:');
  console.log('==================');
  console.log(`Expected increase (28th→29th): ${expectedIncrease.toLocaleString()}`);
  console.log(`Actual increase (28th→29th): ${actualIncrease.toLocaleString()}`);
  console.log(`Excess growth: ${(actualIncrease - expectedIncrease).toLocaleString()}`);
  
  if (expectedIncrease < 0) {
    console.log('🔍 Expected balance was supposed to DECREASE from 25th to 29th');
    console.log('🚨 But system shows INCREASE - major discrepancy in expected data');
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch(err => {
    console.error('❌ Failed:', err);
    process.exit(1);
  });
}
