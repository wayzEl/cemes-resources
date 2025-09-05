#!/usr/bin/env node
/**
 * Compute Sep 1 Opening Balances by rolling forward from Expected 29th OB
 * using net transactions for Aug 29–31 from proxy APIs.
 *
 * Usage:
 *   node Cemes/scripts/compute-sep1-opening-balances.cjs \
 *     --ob29 "Cemes/analysis-reports/29th-august-opening-balance-comparison-20250829092811.csv" \
 *     --sep1 "Cemes/analysis-reports/sep1-opening-balances.csv" \
 *     --start 2025-08-29 --end 2025-08-31 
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

function readOb29Csv(filePath) {
  const text = fs.readFileSync(filePath, 'utf8');
  const lines = text.split(/\r?\n/).filter(Boolean);
  // header: BRANCH,OB_28TH,...,EXPECTED_29TH,...
  const header = lines[0].split(',');
  const idxBranch = header.indexOf('BRANCH');
  const idxExpected29 = header.indexOf('EXPECTED_29TH');
  if (idxBranch < 0 || idxExpected29 < 0) throw new Error('Missing columns in OB29 CSV');
  const map = new Map();
  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(',');
    const b = normalizeName(cols[idxBranch] || '');
    const exp = Number(String(cols[idxExpected29] || '0').replace(/,/g, ''));
    if (b) map.set(b, Number.isFinite(exp) ? exp : 0);
  }
  return map;
}

function readSep1Csv(filePath) {
  const text = fs.readFileSync(filePath, 'utf8');
  const lines = text.split(/\r?\n/).filter(Boolean);
  const header = lines[0].split(',');
  const idxB = header.indexOf('BRANCH');
  const idxA = header.indexOf('AMOUNT');
  if (idxB < 0 || idxA < 0) throw new Error('Missing columns in Sep1 CSV');
  const map = new Map();
  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(',');
    const b = normalizeName(cols[idxB] || '');
    const a = Number(String(cols[idxA] || '0').replace(/,/g, ''));
    if (b) map.set(b, Number.isFinite(a) ? a : 0);
  }
  return map;
}

function add(a, b) { return Number((Number(a) + Number(b)).toFixed(2)); }

async function netForDay(entityUnit, branchName, date, baseUrl) {
  const collections = await retry(() => getProxyCollectionsTotal(entityUnit, date, date, baseUrl));
  const { amount: disbursements, charges: disbCharges } = await retry(() => getProxyDisbursementsSummary(entityUnit, date, date, baseUrl));
  const { amount: withdrawals, charges: wdCharges } = await getWithdrawalsSummary(entityUnit, branchName, date, date, baseUrl);
  const charges = disbCharges + wdCharges;
  const net = collections - disbursements - withdrawals - charges;
  return { collections, disbursements, withdrawals, charges, net };
}

function datesBetween(start, end) {
  const res = [];
  const d = new Date(start);
  const e = new Date(end);
  for (let cur = new Date(d); cur <= e; cur.setDate(cur.getDate() + 1)) {
    res.push(cur.toISOString().slice(0, 10));
  }
  return res;
}

async function main() {
  // args
  const args = process.argv.slice(2);
  const getArg = (k, def) => {
    const idx = args.indexOf(`--${k}`);
    return idx >= 0 ? args[idx + 1] : def;
  };
  const ob29Path = getArg('ob29', path.join(process.cwd(), 'Cemes', 'analysis-reports', '29th-august-opening-balance-comparison-20250829092811.csv'));
  const sep1Path = getArg('sep1', path.join(process.cwd(), 'Cemes', 'analysis-reports', 'sep1-opening-balances.csv'));
  const startDate = getArg('start', '2025-08-29');
  const endDate = getArg('end', '2025-08-31');
  const baseUrl = process.env.CEMES_BASE_URL || DEFAULT_BASE;
  // Optional: use a custom anchor CSV (BRANCH,AMOUNT) instead of the OB29 comparison file
  const anchorPath = getArg('anchor', '');
  const anchorLabel = getArg('anchorLabel', anchorPath ? 'EXPECTED_25TH' : 'EXPECTED_29TH');
  const debugBranchesArg = getArg('debug-branches', '');
  const debugSet = new Set(
    debugBranchesArg
      ? debugBranchesArg.split(',').map(s => normalizeName(s.trim())).filter(Boolean)
      : []
  );

  if (anchorPath) {
    if (!fs.existsSync(anchorPath)) throw new Error(`Anchor file not found: ${anchorPath}`);
  } else {
    if (!fs.existsSync(ob29Path)) throw new Error(`OB29 file not found: ${ob29Path}`);
  }
  if (!fs.existsSync(sep1Path)) throw new Error(`Sep1 file not found: ${sep1Path}`);

  const ob29 = anchorPath ? readSep1Csv(anchorPath) : readOb29Csv(ob29Path);
  const sep1 = readSep1Csv(sep1Path);
  const branches = Array.from(new Set([...ob29.keys(), ...sep1.keys()])).sort();

  console.log(`Computing Sep 1 OB for ${branches.length} branches using ${startDate}..${endDate}`);

  const apiBranches = await loadBranchesFromAPI(baseUrl);
  const resolveUnit = buildResolver(apiBranches);

  const dates = datesBetween(startDate, endDate);
  const results = [];

  for (const branch of branches) {
    const anchorAmount = ob29.get(branch) || 0;
    const expectedSep1 = sep1.get(branch) || 0;
    let netSum = 0;
    const perDay = [];

    try {
      const entityUnit = resolveUnit(branch);
      for (const d of dates) {
        const day = await netForDay(entityUnit, branch, d, baseUrl);
        perDay.push({ date: d, ...day });
        netSum = add(netSum, day.net);
        await sleep(120); // be gentle
      }
      const computedSep1 = add(anchorAmount, netSum);
      const diff = Number((expectedSep1 - computedSep1).toFixed(2));
      const accuracy = Math.abs(diff) > 0.01 ? (diff > 0 ? 'SHORTFALL' : 'EXCESS') : 'PERFECT';
      results.push({ branch, entityUnit, anchorAmount, expectedSep1, computedSep1, diff, accuracy, perDay });
      console.log(`${branch.padEnd(16)} anchor=${anchorAmount.toLocaleString()} + net=${netSum.toLocaleString()} => compSep1=${computedSep1.toLocaleString()} | expSep1=${expectedSep1.toLocaleString()} | Δ=${diff.toLocaleString()} [${accuracy}]`);
    } catch (e) {
      console.warn(`${branch.padEnd(16)} ⚠️ ${e.message}`);
    }
  }

  const outDir = path.join(process.cwd(), 'Cemes', 'analysis-reports');
  fs.mkdirSync(outDir, { recursive: true });
  const ts = new Date().toISOString().replace(/[:TZ.-]/g, '').slice(0, 14);
  const outFile = path.join(outDir, `sep1-opening-balance-comparison-${ts}.csv`);

  const header = ['BRANCH', anchorLabel, ...dates.map(d => `NET_${d}`), 'COMPUTED_SEP1','EXPECTED_SEP1','DIFFERENCE','ACCURACY'];
  const lines = [header.join(',')];
  for (const r of results) {
    const nets = dates.map(d => r.perDay.find(x => x.date === d)?.net ?? '');
    lines.push([r.branch, r.anchorAmount, ...nets, r.computedSep1, r.expectedSep1, r.diff, r.accuracy].join(','));
  }
  fs.writeFileSync(outFile, lines.join('\n'));
  console.log(`\nSaved report -> ${outFile}`);

  const perfect = results.filter(r => r.accuracy === 'PERFECT').length;
  console.log(`Perfect matches: ${perfect}/${results.length}`);

  // Export per-branch breakdowns if requested
  if (debugSet.size > 0) {
    for (const r of results) {
      if (!debugSet.has(r.branch)) continue;
      const bfile = path.join(outDir, `sep1-breakdown-${r.branch.replace(/[^A-Z0-9]+/g, '_')}-${ts}.csv`);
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
      // Totals row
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

  // Print top mismatches summary
  const top = [...results].sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff)).slice(0, 10);
  if (top.length) {
    console.log('\nTop mismatches:');
    for (const t of top) {
      console.log(`- ${t.branch} (unit ${t.entityUnit}): Δ=${t.diff.toLocaleString()} | anchor=${t.anchorAmount.toLocaleString()} -> compSep1=${t.computedSep1.toLocaleString()} vs expSep1=${t.expectedSep1.toLocaleString()}`);
    }
  }
}

main().catch(err => { console.error('Failed:', err.message); process.exit(1); });
