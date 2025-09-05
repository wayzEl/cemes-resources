import { neon } from '@neondatabase/serverless';
import dotenv from 'dotenv';
import { promises as fs } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

dotenv.config();

// ---------- Config & Helpers ----------
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function normalizeName(s: string): string {
  return String(s || '')
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .replace(/[^A-Z0-9 ]/g, '')
    .trim();
}

function sleep(ms: number) { return new Promise(res => setTimeout(res, ms)); }

// Simple retry/backoff helper for flaky HTTP calls (e.g., 503s)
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

function parseArgs(argv: string[]) {
  const out: Record<string, string> = {};
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const nxt = argv[i + 1];
      if (nxt && !nxt.startsWith('--')) { out[key] = nxt; i++; }
      else out[key] = 'true';
    }
  }
  return out;
}

async function readCsvAmounts(filePath: string): Promise<Map<string, number>> {
  const content = await fs.readFile(filePath, 'utf8');
  const lines = content.split(/\r?\n/).filter(Boolean);
  const map = new Map<string, number>();
  // Expect header BRANCH,AMOUNT
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    if (i === 0 && /BRANCH\s*,\s*AMOUNT/i.test(line)) continue;
    const [b, a] = line.split(',');
    const branch = normalizeName(b || '');
    if (!branch) continue;
    const raw = String(a || '').replace(/,/g, '').trim();
    const num = Number(raw);
    if (Number.isFinite(num)) map.set(branch, num);
  }
  return map;
}

// Read opening_balances backup CSV to build a branch->entityUnit map
// Expected headers include: id,branch_name,entity_unit,amount,effective_date,created_at,created_by
async function readObBackupEntityUnits(filePath: string): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  try {
    const content = await fs.readFile(filePath, 'utf8');
    const lines = content.split(/\r?\n/).filter(Boolean);
    if (lines.length === 0) return out;
    const header = lines[0].split(',').map(h => h.trim().toLowerCase());
    const nameIdx = header.indexOf('branch_name');
    const unitIdx = header.indexOf('entity_unit');
    if (nameIdx === -1 || unitIdx === -1) return out;
    for (let i = 1; i < lines.length; i++) {
      const cols = lines[i].split(',');
      const name = normalizeName(cols[nameIdx] || '');
      const unit = Number((cols[unitIdx] || '').trim());
      if (name && Number.isFinite(unit)) out.set(name, unit);
    }
  } catch (e) {
    // Non-fatal: just return empty map
  }
  return out;
}
// ---------- HTTP proxies used by dashboard ----------
const DEFAULT_BASE = process.env.CEMES_BASE_URL || 'https://mybranch.cemesportal.com';
const INVESTOR_ID = String(process.env.INVESTOR_ID || '33906');

async function getProxyCollectionsTotal(entityUnit: number, startDate: string, endDate: string, baseUrl = DEFAULT_BASE) {
  const qs = new URLSearchParams({ investorId: INVESTOR_ID, branch: String(entityUnit), startDate, endDate });
  const url = `${baseUrl}/api/cemes/collections-today?${qs.toString()}`;
  const res = await fetch(url, { method: 'GET', signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`collections ${res.status}`);
  const data = await res.json();
  const list = Array.isArray(data) ? data : Array.isArray((data as any)?.data) ? (data as any).data : Array.isArray((data as any)?.result) ? (data as any).result : [];
  return list.reduce((sum: number, t: any) => sum + (Number.isFinite(Number(t?.transAmount || t?.transactionAmount || t?.amountCollected || t?.amount || t?.value)) ? Number(t?.transAmount || t?.transactionAmount || t?.amountCollected || t?.amount || t?.value) : 0), 0);
}

async function getProxyDisbursementsSummary(entityUnit: number, startDate: string, endDate: string, baseUrl = DEFAULT_BASE) {
  const qs = new URLSearchParams({ investorId: INVESTOR_ID, branch: String(entityUnit), startDate, endDate });
  const url = `${baseUrl}/api/cemes/disbursements-today?${qs.toString()}`;
  const res = await fetch(url, { method: 'GET', signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`disbursements ${res.status}`);
  const data = await res.json();
  const list = Array.isArray(data) ? data : Array.isArray((data as any)?.data) ? (data as any).data : Array.isArray((data as any)?.result) ? (data as any).result : [];
  const amount = list.reduce((sum: number, d: any) => sum + (Number.isFinite(Number(d?.disbursedAmount || d?.transAmount || d?.amount || d?.value)) ? Number(d?.disbursedAmount || d?.transAmount || d?.amount || d?.value) : 0), 0);
  const charges = list.reduce((sum: number, d: any) => sum + (Number.isFinite(Number(d?.mpesaCharges || d?.charges || d?.transactionCharges)) ? Number(d?.mpesaCharges || d?.charges || d?.transactionCharges) : 0), 0);
  return { amount, charges };
}

async function getWithdrawalsSummary(entityUnit: number, branchName: string, startDate: string, endDate: string, sql?: any, baseUrl = DEFAULT_BASE) {
  // Try HTTP hybrid endpoint first (public, no auth)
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
        if (iso < startDate || iso > endDate) return false;
        const unit = Number(w?.entityUnit);
        const bname = String(w?.branchName || '').toUpperCase();
        return (Number.isFinite(unit) && unit === Number(entityUnit)) || (bname === String(branchName).toUpperCase());
      });
      const amount = filtered.reduce((s: number, w: any) => s + (Number.isFinite(Number(w?.amount)) ? Number(w?.amount) : 0), 0);
      const charges = filtered.reduce((s: number, w: any) => s + (Number.isFinite(Number(w?.mpesaCharges || w?.charges || w?.transactionCharges)) ? Number(w?.mpesaCharges || w?.charges || w?.transactionCharges) : 0), 0);
      if (amount || charges) return { amount, charges };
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
          AND create_date::date >= ${startDate}::date
          AND create_date::date <= ${endDate}::date
      `;
      const amt = Number(rows?.[0]?.total_amount || 0);
      const chg = Number(rows?.[0]?.total_charges || 0);
      return { amount: amt, charges: chg };
    } catch {}
  }
  return { amount: 0, charges: 0 };
}

// ---------- Branch mapping ----------
interface BranchRec { name: string; entityUnit: number; entity?: number }

async function loadBranchesFromAPI(baseUrl = DEFAULT_BASE): Promise<BranchRec[]> {
  try {
    const resp = await fetch(`${baseUrl}/api/branches/cemes-branches`, { signal: AbortSignal.timeout(20000) });
    if (!resp.ok) throw new Error(String(resp.status));
    const data = await resp.json();
    const list: any[] = Array.isArray(data?.branches) ? data.branches : Array.isArray(data) ? data : [];
    return list
      .map(b => ({ name: String(b.name), entityUnit: Number(b.entityUnit), entity: Number(b.entity) }))
      .filter(b => b.name && Number.isFinite(b.entityUnit));
  } catch (e) {
    console.warn('⚠️ Failed to load branches from API:', (e as Error).message);
    return [];
  }
}

async function loadBranchesFromDB(sql?: any): Promise<BranchRec[]> {
  if (!sql) return [];
  try {
    const rows: any = await (sql as any)`SELECT name, entity_unit AS "entityUnit", entity FROM branches`;
    const arr: any[] = Array.isArray(rows) ? rows : (rows?.rows || []);
    return arr
      .map(r => ({ name: String(r.name), entityUnit: Number(r.entityUnit), entity: Number(r.entity) }))
      .filter(r => r.name && Number.isFinite(r.entityUnit));
  } catch (e) {
    console.warn('⚠️ Failed to load branches from DB:', (e as Error).message);
    return [];
  }
}

function buildResolver(dbList: BranchRec[], apiList: BranchRec[], csvMap?: Map<string, number>) {
  // Admin-verified mappings (Aug 2025) - takes precedence over outdated backup CSV
  const adminMappings = new Map<string, number>([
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

  const byNorm = new Map<string, BranchRec>();
  const enhance = (arr: BranchRec[]) => {
    for (const b of arr) {
      byNorm.set(normalizeName(b.name), b);
    }
  };
  // Prioritize API data over DB data (API is more current)
  enhance(dbList);
  enhance(apiList);

  const csvLookup = (name: string): number | undefined => {
    if (!csvMap) return undefined;
    const norm = normalizeName(name);
    const direct = csvMap.get(norm);
    if (typeof direct === 'number' && Number.isFinite(direct)) return direct;
    const keys = Array.from(csvMap.keys());
    const k =
      keys.find(k => k === norm) ||
      keys.find(k => k.startsWith(norm)) ||
      keys.find(k => norm.startsWith(k)) ||
      keys.find(k => k.includes(norm)) ||
      keys.find(k => norm.includes(k));
    if (k) return csvMap.get(k);
    return undefined;
  };

  return (branchName: string): number => {
    const target = normalizeName(branchName);

    // 1. Prefer exact DB/API match (API has most current data)
    const direct = byNorm.get(target);
    if (direct) return direct.entityUnit;

    // 2. Fallback to admin-verified mappings (Aug 2025)
    const adminUnit = adminMappings.get(target);
    if (typeof adminUnit === 'number' && Number.isFinite(adminUnit)) {
      return adminUnit;
    }

    // 3. Fuzzy across DB/API (prioritize API) 
    const values = Array.from(byNorm.values()).map(b => ({ ...b, norm: normalizeName(b.name) }));
    let hit = values.find(r => r.norm === target) ||
              values.find(r => r.norm.startsWith(target)) ||
              values.find(r => target.startsWith(r.norm)) ||
              values.find(r => r.norm.includes(target)) ||
              values.find(r => target.includes(r.norm));
    if (hit) return hit.entityUnit;

    // 4. LAST RESORT: CSV fallback (backup CSV may have outdated mappings)
    const fromCsv = csvLookup(target);
    if (typeof fromCsv === 'number' && Number.isFinite(fromCsv)) {
      console.warn(`⚠️ Using backup CSV entityUnit for ${branchName}: ${fromCsv} (may be outdated)`);
      return fromCsv;
    }

    throw new Error(`Unable to resolve entityUnit for branch ${branchName}`);
  };
}

function add(a: number, b: number) { return Number((a + b).toFixed(2)); }

function generateDates(start: string, end: string): string[] {
  const out: string[] = [];
  const s = new Date(start);
  const e = new Date(end);
  for (let d = new Date(s); d <= e; d.setDate(d.getDate() + 1)) {
    out.push(d.toISOString().slice(0,10));
  }
  return out;
}

// ---------- Main ----------
async function main() {
  const args = parseArgs(process.argv);
  const file25 = args.csv25 || process.env.CSV_25 || '/Users/lunani/Downloads/25th-august-balances-simple.csv';
  const file28 = args.csv28 || process.env.CSV_28 || '/Users/lunani/Downloads/28th-august-opening-balances-simple.csv';
  let startDate = args.start || process.env.START_DATE || '2025-08-25';  // Include 25th through 27th to align with dashboard OB28
  const endDate = args.end || process.env.END_DATE || '2025-08-27';        // End at 27th (exclude 28th)
  const baseUrl = args.base || process.env.CEMES_BASE_URL || DEFAULT_BASE;
  const debugBranch = normalizeName(args.debug || process.env.DEBUG_BRANCH || 'NAIVASHA');
  const obCsvFile = args.obcsv || process.env.OB_BACKUP_CSV || path.join(__dirname, 'backups', '2025-08-05', 'opening_balances_backup.csv');
  const csv25Closing = (
    args['csv25-closing'] === 'true' ||
    args['csv25Closing'] === 'true' ||
    String(process.env.CSV25_CLOSING || '').toLowerCase() === 'true'
  );
  if (csv25Closing) {
    const d = new Date(startDate);
    d.setDate(d.getDate() + 1);
    startDate = d.toISOString().slice(0, 10);
  }

  console.log('🔧 Config');
  console.log(`   InvestorId: ${INVESTOR_ID}`);
  console.log(`   Base URL: ${baseUrl}`);
  console.log(`   CSV (25th): ${file25}`);
  console.log(`   CSV (28th): ${file28}`);
  console.log(`   Window: ${startDate} .. ${endDate}`);
  console.log(`   Debug branch: ${debugBranch}`);
  console.log(`   OB backup CSV: ${obCsvFile}`);
  if (csv25Closing) {
    console.log(`   CSV25 closing mode: ON (effective startDate shifted by +1 day)`);
  }

  // Connect DB if available
  const dbUrl = process.env.POSTGRES_URL || process.env.DATABASE_URL || '';
  const sql = dbUrl ? neon(dbUrl) : undefined;

  // Load branch maps once
  let obCsvMap = new Map<string, number>();
  try {
    obCsvMap = await readObBackupEntityUnits(obCsvFile);
    if (obCsvMap.size) {
      console.log(`   OB CSV entity map: ${obCsvMap.size} entries`);
    }
  } catch (e) {
    console.warn('⚠️ Failed to read OB backup CSV; continuing without it');
  }

  const [dbBranches, apiBranches] = await Promise.all([
    loadBranchesFromDB(sql),
    loadBranchesFromAPI(baseUrl),
  ]);
  const resolveUnit = buildResolver(dbBranches, apiBranches, obCsvMap);

  // Read CSVs
  const map25 = await readCsvAmounts(file25);
  const map28 = await readCsvAmounts(file28);

  const branches = Array.from(new Set([...map25.keys(), ...map28.keys()])).sort();
  const dates = generateDates(startDate, endDate);

  const reportRows: Array<{ branch: string; startOB: number; net: number; computed: number; expected: number; diff: number }>[] = [] as any;
  const results: Array<{ branch: string; startOB: number; net: number; computed: number; expected: number; diff: number }>= [];

  console.log(`\n🚦 Checking ${branches.length} branches in serial...`);

  const DEBUG_BRANCH = debugBranch;

  for (const branchNorm of branches) {
    const prettyName = branchNorm; // already uppercase
    const startOB = map25.get(branchNorm);
    const expected = map28.get(branchNorm);
    if (!Number.isFinite(startOB) && !Number.isFinite(expected)) {
      // no data in both CSVs
      continue;
    }
    try {
      const entityUnit = resolveUnit(prettyName);
      let net = 0;
      const dailyDetails: Array<{ date: string; collections: number; disb: number; wd: number; charges: number; net: number }> = [];
      for (const date of dates) {
        // serial sequence per date
        const collections = await retry(() => getProxyCollectionsTotal(entityUnit, date, date, baseUrl));
        const { amount: disb, charges: disbCh } = await retry(() => getProxyDisbursementsSummary(entityUnit, date, date, baseUrl));
        const { amount: wd, charges: wdCh } = await getWithdrawalsSummary(entityUnit, prettyName, date, date, sql, baseUrl);
        const charges = disbCh + wdCh;
        const dayNet = collections - disb - wd - charges;
        
        if (prettyName === DEBUG_BRANCH) {
          console.log(`   ${date}: Collections=${collections.toLocaleString()} Disb=${disb.toLocaleString()} Wd=${wd.toLocaleString()} Ch=${charges.toLocaleString()} → Net=${dayNet.toLocaleString()}`);
          dailyDetails.push({ date, collections, disb, wd, charges, net: dayNet });
        }
        
        net = add(net, dayNet);
        await sleep(120); // be gentle
      }
      if (prettyName === DEBUG_BRANCH && dailyDetails.length) {
        try {
          const outDir = path.join(__dirname, 'analysis-reports');
          await fs.mkdir(outDir, { recursive: true });
          const ts = new Date().toISOString().replace(/[:TZ.-]/g, '').slice(0, 14);
          const outFile = path.join(outDir, `daily-breakdown-${prettyName}-${startDate}_to_${endDate}-${ts}.csv`);
          const header = 'DATE,COLLECTIONS,DISBURSEMENTS,WITHDRAWALS,CHARGES,NET';
          const lines = [header, ...dailyDetails.map(d => [d.date, d.collections, d.disb, d.wd, d.charges, d.net].join(','))];
          await fs.writeFile(outFile, lines.join('\n'));
          console.log(`   🧾 Saved per-day breakdown CSV: ${outFile}`);
        } catch (e) {
          console.warn('   ⚠️ Failed to write per-day breakdown CSV:', (e as Error).message);
        }
      }
      const computed = add(Number(startOB || 0), net);
      const diff = Number.isFinite(expected as number) ? Number((Number(expected) - computed).toFixed(2)) : NaN;
      results.push({ branch: prettyName, startOB: Number(startOB || 0), net, computed, expected: Number(expected || 0), diff });
      console.log(`   ${prettyName.padEnd(16)} OB25=${(startOB||0).toLocaleString()} NET=${net.toLocaleString()} -> OB28=${computed.toLocaleString()} ${Number.isFinite(diff) ? `(exp ${Number(expected).toLocaleString()} | Δ=${diff.toLocaleString()})` : ''}`);
    } catch (e: any) {
      console.warn(`   ${prettyName.padEnd(16)} ⚠️ ${e.message}`);
    }
  }

  // Analyze results
  const shortfalls = results.filter(r => Number.isFinite(r.diff) && r.diff > 0).sort((a,b) => b.diff - a.diff);
  const ok = results.filter(r => Number.isFinite(r.diff) && Math.abs(r.diff) < 0.01);

  console.log('\n📌 Summary');
  console.log(`   Checked: ${results.length}`);
  console.log(`   Perfect matches: ${ok.length}`);
  console.log(`   Shortfalls: ${shortfalls.length}`);

  if (shortfalls.length) {
    console.log('\n❗ Branches that fall short (Expected - Computed > 0):');
    for (const r of shortfalls) {
      console.log(`   ${r.branch.padEnd(16)} exp=${r.expected.toLocaleString()} computed=${r.computed.toLocaleString()} short=${r.diff.toLocaleString()}`);
    }
  }

  // Write CSV report
  try {
    const outDir = path.join(__dirname, 'analysis-reports');
    await fs.mkdir(outDir, { recursive: true });
    const ts = new Date().toISOString().replace(/[:TZ.-]/g, '').slice(0, 14);
    const outFile = path.join(outDir, `ob-serial-check-${startDate}_to_${endDate}-${ts}.csv`);
    const header = `BRANCH,OB_25,NET_${startDate}_${endDate},OB_28_COMPUTED,OB_28_EXPECTED,SHORTFALL(Exp-Comp)`;
    const lines = [header, ...results.map(r => [r.branch, r.startOB, r.net, r.computed, r.expected, Number.isFinite(r.diff) ? r.diff : ''].join(','))];
    await fs.writeFile(outFile, lines.join('\n'));
    console.log(`\n📝 Report saved: ${outFile}`);
  } catch (e) {
    console.warn('⚠️ Failed to write CSV report:', (e as Error).message);
  }
}

if (fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch(err => {
    console.error('❌ Failed:', err);
    process.exit(1);
  });
}
