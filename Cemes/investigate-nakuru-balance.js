import { neon } from '@neondatabase/serverless';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
dotenv.config();

// Helper: POST to CEMES API (generic JSON body)
async function cemesPost(url, body = {}) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', accept: '*/*' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) throw new Error(`CEMES API ${url} -> ${res.status}`);
  const text = await res.text();
  return text ? JSON.parse(text) : [];
}

// Resolve entityUnit for a branch using DB first, then proxy branches endpoint, with normalization and fuzzy match
function normalizeName(s) {
  return String(s || '')
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .replace(/[^A-Z0-9 ]/g, '')
    .trim();
}

// Lightweight CSV parser for branches fallback
function parseBranchesCSV(text) {
  if (!text) return [];
  const lines = text.split(/\r?\n/).filter(l => l.trim().length > 0);
  if (lines.length < 2) return [];
  const header = lines[0].split(',').map(h => h.trim().replace(/^"|"$/g, '').toLowerCase());
  const nameIdx = [header.indexOf('name'), header.indexOf('branch'), header.indexOf('branch_name')].find(i => i >= 0) ?? -1;
  const unitIdx = [header.indexOf('entityunit'), header.indexOf('entity_unit'), header.indexOf('unit'), header.indexOf('entity')].find(i => i >= 0) ?? -1;
  if (nameIdx < 0 || unitIdx < 0) return [];
  const out = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(',').map(c => c.trim().replace(/^"|"$/g, ''));
    const nm = cols[nameIdx];
    const un = Number(cols[unitIdx]);
    if (nm && Number.isFinite(un)) out.push({ name: nm, entityUnit: un });
  }
  return out;
}

async function resolveEntityUnit(branchName, sql, baseUrl = process.env.CEMES_BASE_URL || 'https://mybranch.cemesportal.com') {
  // Env override if provided
  if (process.env.BRANCH_ENTITY_UNIT && Number.isFinite(Number(process.env.BRANCH_ENTITY_UNIT))) {
    console.log(`⚙️ Using BRANCH_ENTITY_UNIT override: ${process.env.BRANCH_ENTITY_UNIT}`);
    return Number(process.env.BRANCH_ENTITY_UNIT);
  }

  const target = normalizeName(branchName);

  // Try DB with multiple strategies
  try {
    const rows = await sql`SELECT name, entity_unit FROM branches`;
    if (Array.isArray(rows) && rows.length) {
      const enhanced = rows.map(r => ({ name: r.name, unit: Number(r.entity_unit), norm: normalizeName(r.name) }))
        .filter(r => Number.isFinite(r.unit));
      let hit = enhanced.find(r => r.norm === target) ||
                enhanced.find(r => r.norm.startsWith(target)) ||
                enhanced.find(r => target.startsWith(r.norm)) ||
                enhanced.find(r => r.norm.includes(target)) ||
                enhanced.find(r => target.includes(r.norm));
      if (hit) return hit.unit;
    }
  } catch (_) {
    // ignore and try HTTP fallback
  }

  // HTTP fallback
  try {
    const resp = await fetch(`${baseUrl}/api/branches/cemes-branches`, { 
      headers: { Accept: 'application/json, text/csv;q=0.9, */*;q=0.8' },
      signal: AbortSignal.timeout(15000) 
    });
    if (resp.ok) {
      const contentType = String(resp.headers.get('content-type') || '').toLowerCase();
      const bodyText = await resp.text();
      let rawList = [];
      try {
        const parsed = bodyText ? JSON.parse(bodyText) : null;
        rawList = Array.isArray(parsed) ? parsed : (parsed && Array.isArray(parsed.branches)) ? parsed.branches : [];
      } catch {
        if (contentType.includes('csv') || /\n/.test(bodyText)) {
          rawList = parseBranchesCSV(bodyText);
        }
      }
      if (Array.isArray(rawList) && rawList.length) {
        const enhanced = rawList.map(b => ({ 
          name: b.name ?? b.branch ?? b.branch_name, 
          unit: Number(b.entityUnit ?? b.entity_unit ?? b.unit ?? b.entity), 
          norm: normalizeName(b.name ?? b.branch ?? b.branch_name) 
        })).filter(b => b.name && Number.isFinite(b.unit));
        let hit = enhanced.find(r => r.norm === target) ||
                  enhanced.find(r => r.norm.startsWith(target)) ||
                  enhanced.find(r => target.startsWith(r.norm)) ||
                  enhanced.find(r => r.norm.includes(target)) ||
                  enhanced.find(r => target.includes(r.norm));
        if (hit) return hit.unit;
        const suggestions = enhanced
          .filter(e => e.norm.includes(target.slice(0, 4)))
          .slice(0, 5)
          .map(e => `${e.name} -> ${e.unit}`);
        console.warn(`🔎 Could not match '${branchName}'. Example branches: ${suggestions.join(', ')}`);
      }
    }
  } catch (_) {}

  console.warn(`⚠️ Unable to resolve entityUnit for branch ${branchName}, returning 0`);
  return 0;
}

// Proxy collections via the same endpoint used by charts (no auth needed here)
async function getProxyCollectionsTotal(entityUnit, startDate, endDate, baseUrl = process.env.CEMES_BASE_URL || 'https://mybranch.cemesportal.com') {
  const qs = new URLSearchParams({
    investorId: '33906',
    branch: String(entityUnit),
    startDate,
    endDate,
  });
  const url = `${baseUrl}/api/cemes/collections-today?${qs.toString()}`;
  const res = await fetch(url, { method: 'GET', signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`Proxy collections failed: ${res.status}`);
  const data = await res.json();
  const list = Array.isArray(data) ? data : Array.isArray(data?.data) ? data.data : Array.isArray(data?.result) ? data.result : [];
  return list.reduce((sum, t) => {
    const amt = Number(t?.transAmount || t?.transactionAmount || t?.amountCollected || t?.amount || t?.value || 0);
    return sum + (Number.isFinite(amt) ? amt : 0);
  }, 0);
}

// Proxy disbursements via the same endpoint used by charts (no auth needed here)
async function getProxyDisbursementsSummary(entityUnit, startDate, endDate, baseUrl = process.env.CEMES_BASE_URL || 'https://mybranch.cemesportal.com') {
  const qs = new URLSearchParams({
    investorId: '33906',
    branch: String(entityUnit),
    startDate,
    endDate,
  });
  const url = `${baseUrl}/api/cemes/disbursements-today?${qs.toString()}`;
  const res = await fetch(url, { method: 'GET', signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`Proxy disbursements failed: ${res.status}`);
  const data = await res.json();
  const list = Array.isArray(data) ? data : Array.isArray(data?.data) ? data.data : Array.isArray(data?.result) ? data.result : [];
  const amount = list.reduce((sum, d) => {
    const amt = Number(d?.disbursedAmount || d?.transAmount || d?.amount || d?.value || 0);
    return sum + (Number.isFinite(amt) ? amt : 0);
  }, 0);
  const charges = list.reduce((sum, d) => {
    const ch = Number(d?.mpesaCharges || d?.charges || d?.transactionCharges || 0);
    return sum + (Number.isFinite(ch) ? ch : 0);
  }, 0);
  return { amount, charges };
}

// Withdrawals summary: try proxy (live-only), then DB for historical windows
async function getWithdrawalsSummary(entityUnit, branchName, startDate, endDate, sql, baseUrl = process.env.CEMES_BASE_URL || 'https://mybranch.cemesportal.com') {
  try {
    const url = `${baseUrl}/api/cemes/withdrawals-hybrid`;
    const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
    if (res.ok) {
      const data = await res.json();
      const list = Array.isArray(data) ? data : Array.isArray(data?.data) ? data.data : Array.isArray(data?.result) ? data.result : [];
      // Filter by date range and entityUnit/branchName
      const filtered = list.filter((w) => {
        const wDate = new Date(w?.createDate || w?.dateTime || w?.date || w?.createdAt);
        if (!(wDate instanceof Date) || isNaN(wDate.getTime())) return false;
        const iso = wDate.toISOString().slice(0,10);
        if (iso < startDate || iso > endDate) return false;
        const unit = Number(w?.entityUnit);
        const bname = String(w?.branchName || '').toUpperCase();
        return (Number.isFinite(unit) && unit === Number(entityUnit)) || (bname === String(branchName).toUpperCase());
      });
      const amount = filtered.reduce((s, w) => s + (Number.isFinite(Number(w?.amount)) ? Number(w?.amount) : 0), 0);
      const charges = filtered.reduce((s, w) => s + (Number.isFinite(Number(w?.mpesaCharges || w?.charges || w?.transactionCharges)) ? Number(w?.mpesaCharges || w?.charges || w?.transactionCharges) : 0), 0);
      if (amount || charges) return { amount, charges };
    }
  } catch (_) {}
  // DB fallback
  try {
    const rows = await sql`
      SELECT 
        COALESCE(SUM(amount),0) AS total_amount,
        COALESCE(SUM(mpesa_charges),0) AS total_charges
      FROM withdrawals
      WHERE entity_unit = ${entityUnit}
        AND create_date::date >= ${startDate}::date
        AND create_date::date <= ${endDate}::date
    `;
    const amt = Number(rows?.[0]?.total_amount || 0);
    const chg = Number(rows?.[0]?.total_charges || 0);
    return { amount: amt, charges: chg };
  } catch (_) {
    return { amount: 0, charges: 0 };
  }
}

// Compute rolling balances using endpoints only (no snapshots)
async function computeRollingBalancesEndpointsOnly({ sql, entityUnit, branchName, dates, openingBalances }) {
  // Determine starting OB and effective date
  const effectiveDate = process.env.EFFECTIVE_DATE || '2025-08-25';
  let startOB = Number(process.env.START_OB);
  if (!Number.isFinite(startOB)) {
    // pick latest admin OB on/before effectiveDate
    const candidates = (openingBalances || []).filter(ob => String(ob.effective_date) <= effectiveDate);
    if (candidates.length) startOB = Number(candidates[0].amount);
  }
  if (!Number.isFinite(startOB)) {
    console.warn('⚠️ START_OB not provided and no admin OB found; defaulting to 0');
    startOB = 0;
  }

  console.log('\n6️⃣ Endpoints-only Rolling Balance');
  console.log('='.repeat(50));
  console.log(`   Effective start: ${effectiveDate}`);
  console.log(`   Starting OB: ${startOB.toLocaleString()}`);

  // Process dates in chronological order from effectiveDate onwards
  const runDates = dates.filter(d => d >= effectiveDate).sort();
  let ob = startOB;
  for (const date of runDates) {
    const collections = await getProxyCollectionsTotal(entityUnit, date, date);
    const { amount: disb, charges: disbCh } = await getProxyDisbursementsSummary(entityUnit, date, date);
    const { amount: wd, charges: wdCh } = await getWithdrawalsSummary(entityUnit, branchName, date, date, sql);
    const charges = disbCh + wdCh;
    const net = collections - disb - wd - charges;
    const cb = ob + net;
    console.log(`\n   ${date}:`);
    console.log(`     OB: ${ob.toLocaleString()}`);
    console.log(`     Collections: ${collections.toLocaleString()}`);
    console.log(`     Disbursements: ${disb.toLocaleString()} (charges: ${disbCh.toLocaleString()})`);
    console.log(`     Withdrawals: ${wd.toLocaleString()} (charges: ${wdCh.toLocaleString()})`);
    console.log(`     Net: ${net.toLocaleString()}`);
    console.log(`     CB: ${cb.toLocaleString()}`);
    ob = cb; // roll forward
  }
}

// Auth: same as dashboard uses via cemes-api.ts (TestInvestor)
async function cemesLogin(username = 'TestInvestor', password = '@Cemes2030.') {
  const res = await fetch('https://api.cemesportal.com/api/Franchise/User/Login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ username, password }),
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) throw new Error(`Login failed: ${res.status}`);
  const data = await res.json();
  if (data.statusCode === 200 && data.message === 'Login Succeeded') {
    return { token: data.token, userId: data.userDataViewModel?.userId };
  }
  throw new Error(`Login failed: ${data?.message || 'Unknown'}`);
}

async function getCollectionsTotalByBranchName(auth, branchName, startDate, endDate) {
  const qs = new URLSearchParams({
    investorId: String(auth.userId ?? ''),
    startDate,
    endDate,
    branchName,
  });
  const res = await fetch(`https://api.cemesportal.com/api/Franchise/CollectionsToday?${qs.toString()}`, {
    method: 'POST',
    headers: {
      Accept: '*/*',
      'Content-Type': 'application/json',
      ...(auth.token ? { Authorization: `Bearer ${auth.token}` } : {}),
    },
    body: JSON.stringify({ investorId: auth.userId, startDate, endDate }),
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) throw new Error(`CollectionsToday failed: ${res.status}`);
  const data = await res.json();
  const list = Array.isArray(data) ? data : [];
  const bn = (branchName || '').toUpperCase();
  const filtered = list.filter((it) => (it?.branchName || '').toUpperCase() === bn);
  return filtered.reduce((sum, it) => sum + Number(it?.transAmount ?? 0), 0);
}

async function getDisbursementsTotalByBranchName(auth, branchName, startDate, endDate) {
  // Ensure auth present like cemes-api.ts does; if missing, attempt login
  if (!auth?.token || !auth?.userId) {
    const refreshed = await cemesLogin();
    auth.token = refreshed.token;
    auth.userId = refreshed.userId;
  }
  const qs = new URLSearchParams({
    investorId: String(auth.userId),
    startDate,
    endDate,
    branchName,
  });
  const res = await fetch(`https://api.cemesportal.com/api/Franchise/DisbursementsToday?${qs.toString()}`, {
    method: 'POST',
    headers: {
      Accept: '*/*',
      'Content-Type': 'application/json',
      Authorization: `Bearer ${auth.token}`,
    },
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) throw new Error(`DisbursementsToday failed: ${res.status}`);
  const text = await res.text();
  if (text.startsWith('Error')) throw new Error(text);
  const data = text ? JSON.parse(text) : [];
  const list = Array.isArray(data) ? data : [];
  const bn = (branchName || '').toUpperCase();
  const filtered = list.filter((it) => (it?.branchName || '').toUpperCase() === bn);
  const total = filtered.reduce((sum, it) => {
    const amt = Number(
      it?.disbursedAmount ?? it?.transAmount ?? it?.amount ?? it?.value ?? 0
    );
    return sum + (Number.isFinite(amt) ? amt : 0);
  }, 0);
  if (total > 0) return { total, charges: 0 };

  // Fallback: try 'branch' param instead of 'branchName'
  const qsAlt = new URLSearchParams({
    investorId: String(auth.userId),
    startDate,
    endDate,
    branch: branchName,
  });
  const resAlt = await fetch(`https://api.cemesportal.com/api/Franchise/DisbursementsToday?${qsAlt.toString()}`, {
    method: 'POST',
    headers: {
      Accept: '*/*',
      'Content-Type': 'application/json',
      Authorization: `Bearer ${auth.token}`,
    },
    signal: AbortSignal.timeout(30000),
  });
  if (!resAlt.ok) return { total: 0, charges: 0 };
  const textAlt = await resAlt.text();
  if (textAlt.startsWith('Error')) return { total: 0, charges: 0 };
  const dataAlt = textAlt ? JSON.parse(textAlt) : [];
  const listAlt = Array.isArray(dataAlt) ? dataAlt : [];
  const filteredAlt = listAlt.filter((it) => (it?.branchName || '').toUpperCase() === bn);
  const totalAlt = filteredAlt.reduce((sum, it) => {
    const amt = Number(
      it?.disbursedAmount ?? it?.transAmount ?? it?.amount ?? it?.value ?? 0
    );
    return sum + (Number.isFinite(amt) ? amt : 0);
  }, 0);
  return { total: totalAlt, charges: 0 };
}

/**
 * Investigate branch opening balance disparity for August 25th
 * Can be configured via environment variables
 */
async function investigateNakuruBalance() {
  if (!process.env.POSTGRES_URL && !process.env.DATABASE_URL) {
    console.error('❌ No database URL found in environment variables');
    throw new Error('Database connection required');
  }
  
  const sql = neon(process.env.POSTGRES_URL || process.env.DATABASE_URL);
  
  const branchName = process.env.BRANCH_NAME || 'NAIVASHA';
  const expectedOB = Number(process.env.EXPECTED_OB) || 667091;
  
  console.log(`🔍 ${branchName} OPENING BALANCE INVESTIGATION`);
  console.log('='.repeat(60));
  console.log('📅 Focus: August 25th-27th, 2025');
  console.log(`🏛️ Branch: ${branchName}`);
  console.log(`💰 Expected OB: ${expectedOB.toLocaleString()}`);
  // Resolve entity unit dynamically to avoid hardcoding
  const entityUnit = await resolveEntityUnit(branchName, sql, 'https://ec9016bf.cemes.pages.dev');
  const dates = ['2025-08-25', '2025-08-26', '2025-08-27'];
  
  try {
    // Login and use branchName filter like dashboard charts
    console.log('\n1️⃣ Logging into CEMES API (same flow as charts)...');
    const auth = await cemesLogin();
    console.log(`✅ Authenticated. userId=${auth.userId}`);
    
    // Check opening balance setup
    console.log('\n2️⃣ Checking admin-set opening balances...');
    const openingBalances = await sql`
      SELECT effective_date, amount, created_by, created_at
      FROM opening_balances 
      WHERE branch_name = ${branchName}
        AND entity_unit = ${entityUnit}
        AND effective_date <= '2025-08-27'
      ORDER BY effective_date DESC, created_at DESC
    `;
    
    if (openingBalances.length > 0) {
      console.log('📋 Admin-set opening balances:');
      openingBalances.forEach(ob => {
        console.log(`   ${ob.effective_date}: ${parseFloat(ob.amount).toLocaleString()} (by: ${ob.created_by})`);
      });
    } else {
      console.log('ℹ️  No admin-set opening balances found');
    }
    
    // Check daily snapshots
    console.log('\n3️⃣ Checking daily snapshots...');
    const snapshots = await sql`
      SELECT 
        snapshot_date, 
        opening_balance, 
        closing_balance, 
        net_cash_flow,
        created_at
      FROM daily_snapshots 
      WHERE branch_name = ${branchName}
        AND entity_unit = ${entityUnit}
        AND snapshot_date >= '2025-08-24'
        AND snapshot_date <= '2025-08-27'
      ORDER BY snapshot_date
    `;
    
    console.log('\n📊 Daily Snapshots:');
    snapshots.forEach(snap => {
      console.log(`   ${snap.snapshot_date}:`);
      console.log(`      Opening: ${parseFloat(snap.opening_balance).toLocaleString()}`);
      console.log(`      Net Flow: ${parseFloat(snap.net_cash_flow).toLocaleString()}`);
      console.log(`      Closing: ${parseFloat(snap.closing_balance).toLocaleString()}`);
      console.log(`      Created: ${snap.created_at}`);
    });
    
    // Now check actual transaction data for each date via same endpoints/params as charts
    console.log('\n4️⃣ Analyzing transaction data (external API)...');
    
    for (const date of dates) {
      console.log(`\n📅 ${date} Transaction Analysis:`);
      
      // External totals for that exact date using same proxy endpoints as charts
      const collectionsTotal = await getProxyCollectionsTotal(entityUnit, date, date);
      const { amount: disbursementsTotal, charges: disbCharges } = await getProxyDisbursementsSummary(entityUnit, date, date);
      const { amount: withdrawalsTotal, charges: wdCharges } = await getWithdrawalsSummary(entityUnit, branchName, date, date, sql);
      const totalCharges = disbCharges + wdCharges;
      console.log(`   💰 Collections (external): ${collectionsTotal.toLocaleString()}`);
      console.log(`   📤 Disbursements (external): ${disbursementsTotal.toLocaleString()} (charges: ${disbCharges.toLocaleString()})`);
      console.log(`   🏧 Withdrawals (external/DB): ${withdrawalsTotal.toLocaleString()} (charges: ${wdCharges.toLocaleString()})`);
      console.log(`   💳 Total Charges: ${totalCharges.toLocaleString()}`);
      const netCashFlow = collectionsTotal - disbursementsTotal - withdrawalsTotal - totalCharges;
      console.log(`   🔄 Net Cash Flow (external scope): ${netCashFlow.toLocaleString()}`);

      // Debug: list distinct disbursement branch names for this date
      try {
        const qs = new URLSearchParams({
          investorId: String(auth.userId),
          startDate: date,
          endDate: date,
        });
        const probe = await fetch(`https://api.cemesportal.com/api/Franchise/DisbursementsToday?${qs.toString()}`, {
          method: 'POST',
          headers: {
            Accept: '*/*',
            'Content-Type': 'application/json',
            Authorization: `Bearer ${auth.token}`,
          },
          signal: AbortSignal.timeout(30000),
        });
        const txt = await probe.text();
        const arr = txt && !txt.startsWith('Error') ? JSON.parse(txt) : [];
        if (Array.isArray(arr)) {
          const branches = Array.from(new Set(arr.map((r) => (r?.branchName || '').toUpperCase()))).filter(Boolean);
          console.log(`   🧭 Disbursement branches present: ${branches.slice(0, 10).join(', ') || 'none'}`);
        }
      } catch {}
    }
    
    // Manual calculation comparison
    console.log('\n5️⃣ MANUAL CALCULATION COMPARISON');
    console.log('='.repeat(50));
    
    console.log('\n📋 Your Manual Calculation:');
    console.log('   26TH OB: 646,607.00');
    console.log('   26TH COLLECTIONS: 142,068.00');
    console.log('   27TH COLLECTIONS: 110,646.00');
    console.log('   Subtotal: 899,321.00');
    console.log('');
    console.log('   Less:');
    console.log('   26th Disbursements: 136,000.00');
    console.log('   27th Disbursements: 96,000.00');
    console.log('   M-pesa charges: 230.00');
    console.log('   Total Deductions: 232,230.00');
    console.log('');
    console.log('   Expected 27th C.B: 667,091.00');
    console.log('   System shows: 646,607.5');
    console.log('   Difference: ~20,483.5');
    
    // Get system's actual values for comparison
    const aug26Collections = await getProxyCollectionsTotal(entityUnit, '2025-08-26', '2025-08-26');
    const aug27Collections = await getProxyCollectionsTotal(entityUnit, '2025-08-27', '2025-08-27');
    const aug26DisbSum = await getProxyDisbursementsSummary(entityUnit, '2025-08-26', '2025-08-26');
    const aug27DisbSum = await getProxyDisbursementsSummary(entityUnit, '2025-08-27', '2025-08-27');
    const aug26WDSum = await getWithdrawalsSummary(entityUnit, branchName, '2025-08-26', '2025-08-26', sql);
    const aug27WDSum = await getWithdrawalsSummary(entityUnit, branchName, '2025-08-27', '2025-08-27', sql);
    
    console.log('\n📊 External API Totals:');
    console.log(`   26TH COLLECTIONS: ${aug26Collections.toLocaleString()}`);
    console.log(`   27TH COLLECTIONS: ${aug27Collections.toLocaleString()}`);
    console.log(`   26th Disbursements: ${aug26DisbSum.amount.toLocaleString()} (charges: ${aug26DisbSum.charges.toLocaleString()})`);
    console.log(`   27th Disbursements: ${aug27DisbSum.amount.toLocaleString()} (charges: ${aug27DisbSum.charges.toLocaleString()})`);
    console.log(`   26th Withdrawals: ${aug26WDSum.amount.toLocaleString()} (charges: ${aug26WDSum.charges.toLocaleString()})`);
    console.log(`   27th Withdrawals: ${aug27WDSum.amount.toLocaleString()} (charges: ${aug27WDSum.charges.toLocaleString()})`);
    
    // Identify discrepancies
    console.log('\n🎯 DISCREPANCY ANALYSIS:');
    console.log('='.repeat(40));
    
    const expectedCollections26 = 142068;
    const actualCollections26 = aug26Collections;
    const collectionsDiff26 = actualCollections26 - expectedCollections26;
    
    const expectedCollections27 = 110646;
    const actualCollections27 = aug27Collections;
    const collectionsDiff27 = actualCollections27 - expectedCollections27;
    
    const expectedDisb26 = 136000;
    const actualDisb26 = aug26DisbSum.amount;
    const disbDiff26 = actualDisb26 - expectedDisb26;
    
    const expectedDisb27 = 96000;
    const actualDisb27 = aug27DisbSum.amount;
    const disbDiff27 = actualDisb27 - expectedDisb27;
    
    const expectedCharges = 230;
    const actualCharges = (aug26DisbSum.charges + aug27DisbSum.charges + aug26WDSum.charges + aug27WDSum.charges);
    const chargesDiff = actualCharges - expectedCharges;
    
    console.log(`26th Collections: Expected ${expectedCollections26.toLocaleString()}, Actual ${actualCollections26.toLocaleString()}, Diff: ${collectionsDiff26.toLocaleString()}`);
    console.log(`27th Collections: Expected ${expectedCollections27.toLocaleString()}, Actual ${actualCollections27.toLocaleString()}, Diff: ${collectionsDiff27.toLocaleString()}`);
    console.log(`26th Disbursements: Expected ${expectedDisb26.toLocaleString()}, Actual ${actualDisb26.toLocaleString()}, Diff: ${disbDiff26.toLocaleString()}`);
    console.log(`27th Disbursements: Expected ${expectedDisb27.toLocaleString()}, Actual ${actualDisb27.toLocaleString()}, Diff: ${disbDiff27.toLocaleString()}`);
    console.log(`Total Charges: Expected ${expectedCharges.toLocaleString()}, Actual ${actualCharges.toLocaleString()}, Diff: ${chargesDiff.toLocaleString()}`);
    
    const totalDifference = collectionsDiff26 + collectionsDiff27 - disbDiff26 - disbDiff27 - chargesDiff;
    console.log(`\n🔍 Total Net Difference: ${totalDifference.toLocaleString()}`);
    console.log(`📊 Expected vs Actual Balance Difference: ${(667091 - 646607.5).toLocaleString()}`);
    
    // Check if there are any withdrawals that might explain the difference
    const allWithdrawals = await sql`
      SELECT 
        create_date::date as date,
        COUNT(*) as count,
        COALESCE(SUM(amount), 0) as total,
        COALESCE(SUM(mpesa_charges), 0) as charges
      FROM withdrawals 
      WHERE branch_name = ${branchName}
        AND create_date::date >= '2025-08-26'
        AND create_date::date <= '2025-08-27'
      GROUP BY create_date::date
      ORDER BY date
    `;
    
    if (allWithdrawals.length > 0) {
      console.log('\n🏧 Withdrawals found (not included in your manual calc):');
      allWithdrawals.forEach(w => {
        console.log(`   ${w.date}: ${parseFloat(w.total).toLocaleString()} (${w.count} transactions, charges: ${parseFloat(w.charges).toLocaleString()})`);
      });
    }
    // Endpoints-only rolling balance (no snapshots)
    await computeRollingBalancesEndpointsOnly({ sql, entityUnit, branchName, dates, openingBalances });
    
  } catch (error) {
    console.error('\n❌ Investigation failed:', error);
    throw error;
  }
}

// Run investigation
if (fileURLToPath(import.meta.url) === process.argv[1]) {
  investigateNakuruBalance()
    .then(() => {
      console.log('\n🎉 Investigation completed!');
    })
    .catch((error) => {
      console.error('Investigation failed:', error);
      process.exit(1);
    });
}

export { investigateNakuruBalance };
