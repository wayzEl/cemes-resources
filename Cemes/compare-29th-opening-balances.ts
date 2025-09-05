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

// Simple retry/backoff helper for flaky HTTP calls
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
  // Try HTTP hybrid endpoint first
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

function buildResolver(dbList: BranchRec[], apiList: BranchRec[]) {
  // Admin-verified mappings (Aug 2025)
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
  // Prioritize API data over DB data
  enhance(dbList);
  enhance(apiList);

  return (branchName: string): number => {
    const target = normalizeName(branchName);

    // 1. Prefer exact DB/API match
    const direct = byNorm.get(target);
    if (direct) return direct.entityUnit;

    // 2. Fallback to admin-verified mappings
    const adminUnit = adminMappings.get(target);
    if (typeof adminUnit === 'number' && Number.isFinite(adminUnit)) {
      return adminUnit;
    }

    // 3. Fuzzy matching
    const values = Array.from(byNorm.values()).map(b => ({ ...b, norm: normalizeName(b.name) }));
    let hit = values.find(r => r.norm === target) ||
              values.find(r => r.norm.startsWith(target)) ||
              values.find(r => target.startsWith(r.norm)) ||
              values.find(r => r.norm.includes(target)) ||
              values.find(r => target.includes(r.norm));
    if (hit) return hit.entityUnit;

    throw new Error(`Unable to resolve entityUnit for branch ${branchName}`);
  };
}

function add(a: number, b: number) { return Number((a + b).toFixed(2)); }

// ---------- Main ----------
async function main() {
  const file28 = '/Users/lunani/Downloads/28th-august-opening-balances-simple.csv';
  const file29Expected = '/Users/lunani/Downloads/29th-august-opening-balances-simple.csv';
  const transactionDate = '2025-08-28'; // Calculate net flow for Aug 28th
  const baseUrl = process.env.CEMES_BASE_URL || DEFAULT_BASE;

  console.log('🔧 29th August Opening Balance Comparison');
  console.log(`   InvestorId: ${INVESTOR_ID}`);
  console.log(`   Base URL: ${baseUrl}`);
  console.log(`   28th OB (starting): ${file28}`);
  console.log(`   29th OB (expected): ${file29Expected}`);
  console.log(`   Transaction date: ${transactionDate}`);

  // Connect DB if available
  const dbUrl = process.env.POSTGRES_URL || process.env.DATABASE_URL || '';
  const sql = dbUrl ? neon(dbUrl) : undefined;

  // Load branch mapping
  const [dbBranches, apiBranches] = await Promise.all([
    loadBranchesFromDB(sql),
    loadBranchesFromAPI(baseUrl),
  ]);
  const resolveUnit = buildResolver(dbBranches, apiBranches);

  // Read CSV files
  const map28 = await readCsvAmounts(file28);
  const map29Expected = await readCsvAmounts(file29Expected);

  const branches = Array.from(new Set([...map28.keys(), ...map29Expected.keys()])).sort();
  const results: Array<{ 
    branch: string; 
    ob28: number; 
    collections: number;
    disbursements: number;
    withdrawals: number;
    charges: number;
    net: number;
    computed29: number; 
    expected29: number; 
    diff: number;
    accuracy: string;
  }> = [];

  console.log(`\n🚦 Checking ${branches.length} branches for Aug 28th transactions...`);

  for (const branchNorm of branches) {
    const prettyName = branchNorm;
    const ob28 = map28.get(branchNorm) || 0;
    const expected29 = map29Expected.get(branchNorm) || 0;
    
    try {
      const entityUnit = resolveUnit(prettyName);
      
      // Get Aug 28th transactions
      const collections = await retry(() => getProxyCollectionsTotal(entityUnit, transactionDate, transactionDate, baseUrl));
      const { amount: disbursements, charges: disbCharges } = await retry(() => getProxyDisbursementsSummary(entityUnit, transactionDate, transactionDate, baseUrl));
      const { amount: withdrawals, charges: wdCharges } = await getWithdrawalsSummary(entityUnit, prettyName, transactionDate, transactionDate, sql, baseUrl);
      
      const totalCharges = disbCharges + wdCharges;
      const net = collections - disbursements - withdrawals - totalCharges;
      const computed29 = add(ob28, net);
      const diff = Number((expected29 - computed29).toFixed(2));
      
      let accuracy = 'PERFECT';
      if (Math.abs(diff) > 0.01) {
        accuracy = diff > 0 ? 'SHORTFALL' : 'EXCESS';
      }
      
      results.push({
        branch: prettyName,
        ob28,
        collections,
        disbursements,
        withdrawals,
        charges: totalCharges,
        net,
        computed29,
        expected29,
        diff,
        accuracy
      });

      console.log(`   ${prettyName.padEnd(16)} OB28=${ob28.toLocaleString()} + Net=${net.toLocaleString()} = ${computed29.toLocaleString()} | Exp=${expected29.toLocaleString()} | Δ=${diff.toLocaleString()} [${accuracy}]`);
      
      await sleep(120); // Be gentle with API
    } catch (e: any) {
      console.warn(`   ${prettyName.padEnd(16)} ⚠️ ${e.message}`);
    }
  }

  // Analyze results
  const perfect = results.filter(r => r.accuracy === 'PERFECT');
  const shortfalls = results.filter(r => r.accuracy === 'SHORTFALL').sort((a,b) => b.diff - a.diff);
  const excess = results.filter(r => r.accuracy === 'EXCESS').sort((a,b) => a.diff - b.diff);

  console.log('\n📌 Summary');
  console.log(`   Total branches: ${results.length}`);
  console.log(`   Perfect matches: ${perfect.length}`);
  console.log(`   Shortfalls: ${shortfalls.length}`);
  console.log(`   Excess: ${excess.length}`);

  if (shortfalls.length) {
    console.log('\n❗ TOP 10 SHORTFALLS (Expected > Computed):');
    for (const r of shortfalls.slice(0, 10)) {
      console.log(`   ${r.branch.padEnd(16)} exp=${r.expected29.toLocaleString()} computed=${r.computed29.toLocaleString()} short=${r.diff.toLocaleString()}`);
    }
  }

  if (excess.length) {
    console.log('\n💰 TOP 10 EXCESS (Computed > Expected):');
    for (const r of excess.slice(0, 10)) {
      console.log(`   ${r.branch.padEnd(16)} exp=${r.expected29.toLocaleString()} computed=${r.computed29.toLocaleString()} excess=${Math.abs(r.diff).toLocaleString()}`);
    }
  }

  // Write detailed CSV report
  try {
    const outDir = path.join(__dirname, 'analysis-reports');
    await fs.mkdir(outDir, { recursive: true });
    const ts = new Date().toISOString().replace(/[:TZ.-]/g, '').slice(0, 14);
    const outFile = path.join(outDir, `29th-august-opening-balance-comparison-${ts}.csv`);
    
    const header = 'BRANCH,OB_28TH,COLLECTIONS_28TH,DISBURSEMENTS_28TH,WITHDRAWALS_28TH,CHARGES_28TH,NET_28TH,COMPUTED_29TH,EXPECTED_29TH,DIFFERENCE,ACCURACY';
    const lines = [header, ...results.map(r => [
      r.branch, r.ob28, r.collections, r.disbursements, r.withdrawals, r.charges, r.net, r.computed29, r.expected29, r.diff, r.accuracy
    ].join(','))];
    
    await fs.writeFile(outFile, lines.join('\n'));
    console.log(`\n📝 Detailed report saved: ${outFile}`);
  } catch (e) {
    console.warn('⚠️ Failed to write CSV report:', (e as Error).message);
  }

  // Calculate totals
  const totalExpected = results.reduce((sum, r) => sum + r.expected29, 0);
  const totalComputed = results.reduce((sum, r) => sum + r.computed29, 0);
  const totalDiff = totalExpected - totalComputed;

  console.log('\n🔢 Grand Totals');
  console.log(`   Expected 29th OB: ${totalExpected.toLocaleString()}`);
  console.log(`   Computed 29th OB: ${totalComputed.toLocaleString()}`);
  console.log(`   Total Difference: ${totalDiff.toLocaleString()}`);
  console.log(`   Accuracy Rate: ${((perfect.length / results.length) * 100).toFixed(1)}%`);
}

if (fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch(err => {
    console.error('❌ Failed:', err);
    process.exit(1);
  });
}
