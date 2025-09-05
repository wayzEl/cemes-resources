#!/usr/bin/env node
/**
 * Compute opening balances anchored to an admin baseline CSV (e.g., 2025-08-25 CB)
 * by rolling forward net transactions over a configurable date window.
 *
 * Example:
 *   node Cemes/scripts/compute-opening-from-baseline.cjs \
 *     --baseline "/Users/lunani/Downloads/25th-august-balances-simple.csv" \
 *     --baselineDate 2025-08-25 \
 *     --netStart 2025-08-26 \
 *     --netEnd 2025-08-31 \
 *     --label Sep1 \
 *     --expected "Cemes/analysis-reports/sep1-opening-balances.csv"
 *
 * Notes:
 * - If --expected is omitted, EXPECTED_TARGET/DIFFERENCE/ACCURACY columns will be blank.
 * - BRANCH matching is case-insensitive and normalized.
 */

const fs = require('fs');
const path = require('path');

const DEFAULT_BASE = process.env.CEMES_BASE_URL || 'https://mybranch.cemesportal.com';
const INVESTOR_ID = String(process.env.INVESTOR_ID || '33906');

function normalizeName(s) {
  return String(s || '')
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .replace(/[^A-Z0-9 ]/g, '')
    .trim();
}

function sleep(ms) { return new Promise(res => setTimeout(res, ms)); }

async function retry(fn, retries = 3, baseDelayMs = 500) {
  let lastErr;
  for (let i = 0; i < retries; i++) {
    try { return await fn(); }
    catch (e) { lastErr = e; if (i < retries - 1) await sleep(baseDelayMs * (i + 1)); }
  }
  throw lastErr;
}

async function httpJson(url, timeoutMs = 30000) {
  const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`${url} -> ${res.status}`);
  return res.json();
}

async function getProxyCollectionsTotal(entityUnit, startDate, endDate, baseUrl = DEFAULT_BASE) {
  const qs = new URLSearchParams({ investorId: INVESTOR_ID, branch: String(entityUnit), startDate, endDate });
  const url = `${baseUrl}/api/cemes/collections-today?${qs.toString()}`;
  const data = await httpJson(url);
  const list = Array.isArray(data) ? data : Array.isArray(data?.data) ? data.data : Array.isArray(data?.result) ? data.result : [];
  return list.reduce((sum, t) => sum + (Number.isFinite(Number(t?.transAmount || t?.transactionAmount || t?.amountCollected || t?.amount || t?.value)) ? Number(t?.transAmount || t?.transactionAmount || t?.amountCollected || t?.amount || t?.value) : 0), 0);
}

async function getProxyDisbursementsSummary(entityUnit, startDate, endDate, baseUrl = DEFAULT_BASE) {
  const qs = new URLSearchParams({ investorId: INVESTOR_ID, branch: String(entityUnit), startDate, endDate });
  const url = `${baseUrl}/api/cemes/disbursements-today?${qs.toString()}`;
  const data = await httpJson(url);
  const list = Array.isArray(data) ? data : Array.isArray(data?.data) ? data.data : Array.isArray(data?.result) ? data.result : [];
  const amount = list.reduce((sum, d) => sum + (Number.isFinite(Number(d?.disbursedAmount || d?.transAmount || d?.amount || d?.value)) ? Number(d?.disbursedAmount || d?.transAmount || d?.amount || d?.value) : 0), 0);
  const charges = list.reduce((sum, d) => sum + (Number.isFinite(Number(d?.mpesaCharges || d?.charges || d?.transactionCharges)) ? Number(d?.mpesaCharges || d?.charges || d?.transactionCharges) : 0), 0);
  return { amount, charges };
}

async function getWithdrawalsSummary(entityUnit, branchName, startDate, endDate, baseUrl = DEFAULT_BASE) {
  try {
    const url = `${baseUrl}/api/cemes/withdrawals-hybrid`;
    const data = await httpJson(url, 20000);
    const list = Array.isArray(data) ? data : Array.isArray(data?.data) ? data.data : Array.isArray(data?.result) ? data.result : [];
    const filtered = list.filter(w => {
      const wDate = new Date(w?.createDate || w?.dateTime || w?.date || w?.createdAt);
      if (!(wDate instanceof Date) || isNaN(wDate.getTime())) return false;
      const iso = wDate.toISOString().slice(0, 10);
      if (iso < startDate || iso > endDate) return false;
      const unit = Number(w?.entityUnit);
      const bname = String(w?.branchName || '').toUpperCase();
      return (Number.isFinite(unit) && unit === Number(entityUnit)) || (bname === String(branchName).toUpperCase());
    });
    const amount = filtered.reduce((s, w) => s + (Number.isFinite(Number(w?.amount)) ? Number(w?.amount) : 0), 0);
    const charges = filtered.reduce((s, w) => s + (Number.isFinite(Number(w?.mpesaCharges || w?.charges || w?.transactionCharges)) ? Number(w?.mpesaCharges || w?.charges || w?.transactionCharges) : 0), 0);
    return { amount, charges };
  } catch (e) {
    return { amount: 0, charges: 0 };
  }
}

async function loadBranchesFromAPI(baseUrl = DEFAULT_BASE) {
  try {
    const url = `${baseUrl}/api/branches/cemes-branches`;
    const data = await httpJson(url, 20000);
    const list = Array.isArray(data?.branches) ? data.branches : Array.isArray(data) ? data : [];
    return list.map(b => ({ name: String(b.name), entityUnit: Number(b.entityUnit), entity: Number(b.entity) }))
               .filter(b => b.name && Number.isFinite(b.entityUnit));
  } catch (e) {
    return [];
  }
}

function buildResolver(apiList) {
  const adminMappings = new Map([
    ['NAIVASHA', 57], ['NAKURU', 96], ['NAMANGA', 102], ['NANDI HILLS', 84], ['NJORO', 68],
    ['NYAHURURU', 66], ['NYERI', 157], ['OYUGIS', 190], ['RONGO', 186], ['RUAI', 112],
    ['RUIRU', 72], ['RUNYENJES', 100], ['SAMBURU', 114], ['SIAYA', 188], ['SUBUKIA', 92],
    ['TALA', 39], ['THIKA', 56], ['WEBUYE', 158], ['KAGIO', 110], ['KENOL', 151],
    ['LITEIN', 86], ['BONDO', 189], ['BUNGOMA', 153], ['CHAKA', 181], ['CHUKA', 89],
    ['ELDAMA RAVINE', 70], ['ENGINEER', 170], ['GILGIL', 58], ['HOMABAY', 182], ['ISIBANIA', 173],
    ['KABARNET', 85], ['KACHIBORA', 90], ['KAJIADO', 28], ['KAKAMEGA', 119], ['KAPENGURIA', 103],
    ['KAPSABET', 101], ['KARATINA', 166], ['NGONG', 116], ['UGUNJA', 180], ['MARALAL', 177],
    ['BISIL', 43], ['KASARANI', 162], ['KEHANCHA', 174], ['KIAMBU', 187], ['KIKUYU', 176],
    ['KILGORIS', 196], ['KIMILILI', 117], ['KISII', 168], ['KISUMU', 160], ['KITALE', 75],
    ['KWALE', 52], ['LIMURU', 183], ['LOITOKTOK', 50], ['LUANDA', 152], ['MACHAKOS', 40],
    ['MALABA', 154], ['MARIGAT', 172], ['MAU NAROK', 192], ['MAKINDU', 34], ['MBALE', 165],
    ['MIGORI', 164], ['MLOLONGO', 24], ['MOLO', 67], ['MURANGA', 167], ['MUMIAS', 169],
    ['MWEA', 88], ['MWINGI', 79], ['SOTIK', 193]
  ]);

  const byNorm = new Map();
  for (const b of apiList) {
    byNorm.set(normalizeName(b.name), b);
  }

  return (branchName) => {
    const target = normalizeName(branchName);
    const direct = byNorm.get(target);
    if (direct) return direct.entityUnit;
    const admin = adminMappings.get(target);
    if (typeof admin === 'number' && Number.isFinite(admin)) return admin;
    // basic fuzzy match
    for (const b of byNorm.values()) {
      const n = normalizeName(b.name);
      if (n === target || n.startsWith(target) || target.startsWith(n)) return b.entityUnit;
    }
    throw new Error(`Unable to resolve entityUnit for branch ${branchName}`);
  };
}

function add(a, b) { return Number((Number(a) + Number(b)).toFixed(2)); }

function datesBetween(start, end) {
  const res = [];
  const d = new Date(start);
  const e = new Date(end);
  for (let cur = new Date(d); cur <= e; cur.setDate(cur.getDate() + 1)) {
    res.push(cur.toISOString().slice(0, 10));
  }
  return res;
}

function readSimpleAmountCsv(filePath) {
  const text = fs.readFileSync(filePath, 'utf8').trim();
  const lines = text.split(/\r?\n/).filter(Boolean);
  const header = lines[0].split(',');
  const idxB = header.indexOf('BRANCH');
  const idxA = header.indexOf('AMOUNT');
  if (idxB < 0 || idxA < 0) throw new Error('Missing BRANCH/AMOUNT columns');
  const map = new Map();
  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(',');
    const b = normalizeName(cols[idxB] || '');
    const a = Number(String(cols[idxA] || '0').replace(/,/g, ''));
    if (b) map.set(b, Number.isFinite(a) ? a : 0);
  }
  return map;
}

async function netForDay(entityUnit, branchName, date, baseUrl) {
  const collections = await retry(() => getProxyCollectionsTotal(entityUnit, date, date, baseUrl));
  const { amount: disbursements, charges: disbCharges } = await retry(() => getProxyDisbursementsSummary(entityUnit, date, date, baseUrl));
  const { amount: withdrawals, charges: wdCharges } = await getWithdrawalsSummary(entityUnit, branchName, date, date, baseUrl);
  const charges = disbCharges + wdCharges;
  const net = collections - disbursements - withdrawals - charges;
  return { collections, disbursements, withdrawals, charges, net };
}

async function main() {
  // args
  const args = process.argv.slice(2);
  const getArg = (k, def) => {
    const idx = args.indexOf(`--${k}`);
    return idx >= 0 ? args[idx + 1] : def;
  };

  const baselinePath = getArg('baseline');
  const baselineDate = getArg('baselineDate');
  const netStart = getArg('netStart');
  const netEnd = getArg('netEnd');
  const expectedPath = getArg('expected', '');
  const label = getArg('label', 'TARGET');
  const baseUrl = process.env.CEMES_BASE_URL || DEFAULT_BASE;

  if (!baselinePath) throw new Error('--baseline path is required');
  if (!baselineDate) throw new Error('--baselineDate (YYYY-MM-DD) is required');
  if (!netStart || !netEnd) throw new Error('--netStart and --netEnd (YYYY-MM-DD) are required');
  if (!fs.existsSync(baselinePath)) throw new Error(`Baseline file not found: ${baselinePath}`);

  const baseline = readSimpleAmountCsv(baselinePath);
  const expected = expectedPath && fs.existsSync(expectedPath) ? readSimpleAmountCsv(expectedPath) : new Map();

  const apiBranches = await loadBranchesFromAPI(baseUrl);
  const resolveUnit = buildResolver(apiBranches);

  const dates = datesBetween(netStart, netEnd);
  const results = [];

  console.log(`Anchoring to baseline ${baselineDate} from ${path.basename(baselinePath)}; applying nets ${netStart}..${netEnd}`);

  for (const [branch, baselineAmount] of baseline.entries()) {
    let netSum = 0;
    const perDay = [];
    try {
      const entityUnit = resolveUnit(branch);
      for (const d of dates) {
        const day = await netForDay(entityUnit, branch, d, baseUrl);
        perDay.push({ date: d, ...day });
        netSum = add(netSum, day.net);
        await sleep(120); // throttle
      }
      const computed = add(baselineAmount, netSum);
      const expectedTarget = expected.get(branch) ?? '';
      const diff = expected.has(branch) ? Number((expectedTarget - computed).toFixed(2)) : '';
      const accuracy = expected.has(branch)
        ? (Math.abs(diff) > 0.01 ? (diff > 0 ? 'SHORTFALL' : 'EXCESS') : 'PERFECT')
        : '';
      results.push({ branch, entityUnit, baselineDate, baselineAmount, perDay, computed, expectedTarget, diff, accuracy });
    } catch (e) {
      console.warn(`${branch.padEnd(16)} ⚠️ ${e.message}`);
    }
  }

  const outDir = path.join(process.cwd(), 'Cemes', 'analysis-reports');
  fs.mkdirSync(outDir, { recursive: true });
  const ts = new Date().toISOString().replace(/[:TZ.-]/g, '').slice(0, 14);
  const outFile = path.join(outDir, `opening-from-baseline-${label}-${ts}.csv`);

  // Build header: BRANCH, BASELINE_DATE, BASELINE_AMOUNT, NET_YYYY-MM-DD..., COMPUTED_LABEL, EXPECTED_LABEL, DIFF, ACCURACY
  const header = ['BRANCH', 'BASELINE_DATE', 'BASELINE_AMOUNT', ...dates.map(d => `NET_${d}`), `COMPUTED_${label.toUpperCase()}`, `EXPECTED_${label.toUpperCase()}`, 'DIFFERENCE', 'ACCURACY'];
  const lines = [header.join(',')];
  for (const r of results) {
    const nets = dates.map(d => (r.perDay.find(x => x.date === d)?.net ?? ''));
    lines.push([
      r.branch,
      r.baselineDate,
      r.baselineAmount,
      ...nets,
      r.computed,
      r.expectedTarget,
      r.diff,
      r.accuracy
    ].join(','));
  }
  fs.writeFileSync(outFile, lines.join('\n'));
  console.log(`Saved report -> ${outFile}`);

  const withExpected = results.filter(r => r.accuracy);
  if (withExpected.length) {
    const perfect = withExpected.filter(r => r.accuracy === 'PERFECT').length;
    console.log(`With expected provided: Perfect matches ${perfect}/${withExpected.length}`);
  }

  // Optional per-branch breakdowns
  const dbg = (getArg('debug-branches', '') || '').split(',').map(s => normalizeName(s.trim())).filter(Boolean);
  const debugSet = new Set(dbg);
  if (debugSet.size > 0) {
    for (const r of results) {
      if (!debugSet.has(r.branch)) continue;
      const bfile = path.join(outDir, `baseline-breakdown-${r.branch.replace(/[^A-Z0-9]+/g, '_')}-${label}-${ts}.csv`);
      const bLines = [
        ['BRANCH','ENTITY_UNIT','DATE','COLLECTIONS','DISBURSEMENTS','WITHDRAWALS','CHARGES','NET'].join(',')
      ];
      for (const d of r.perDay) {
        bLines.push([
          r.branch,
          r.entityUnit,
          d.date,
          d.collections,
          d.disbursements,
          d.withdrawals,
          d.charges,
          d.net
        ].join(','));
      }
      const tot = r.perDay.reduce((acc, d) => ({
        collections: add(acc.collections, d.collections),
        disbursements: add(acc.disbursements, d.disbursements),
        withdrawals: add(acc.withdrawals, d.withdrawals),
        charges: add(acc.charges, d.charges),
        net: add(acc.net, d.net),
      }), { collections: 0, disbursements: 0, withdrawals: 0, charges: 0, net: 0 });
      bLines.push(['TOTAL','', '', tot.collections, tot.disbursements, tot.withdrawals, tot.charges, tot.net].join(','));
      fs.writeFileSync(bfile, bLines.join('\n'));
      console.log(`Saved breakdown -> ${bfile}`);
    }
  }
}

main().catch(err => { console.error('Failed:', err.message); process.exit(1); });
