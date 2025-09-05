#!/usr/bin/env tsx
import 'dotenv/config';

const ORIGIN = process.env.LOCAL_ORIGIN || 'http://localhost:8787';

type DayTotals = { collections: number; disbursements: number };

function parseArgs(argv: string[]) {
  const args: Record<string, string> = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const val = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : 'true';
      args[key] = val;
    }
  }
  return args as { start: string; end: string; branch?: string; tolerance?: string };
}

function toISO(d: Date) { return d.toISOString().split('T')[0]; }
function daysInRange(start: Date, end: Date): string[] {
  const dates: string[] = [];
  const cur = new Date(start);
  cur.setHours(0, 0, 0, 0);
  const endD = new Date(end);
  endD.setHours(0, 0, 0, 0);
  while (cur <= endD) {
    dates.push(toISO(cur));
    cur.setDate(cur.getDate() + 1);
  }
  return dates;
}

async function fetchInternalHistorical(branch?: string): Promise<Array<{ date: string; collections: number; disbursements: number }>> {
  const url = new URL(`${ORIGIN}/api/cashflow/historical`);
  url.searchParams.set('period', 'daily');
  if (branch) url.searchParams.set('branch', branch);
  const resp = await fetch(url, { method: 'GET' });
  if (!resp.ok) throw new Error(`internal historical failed: ${resp.status}`);
  const data = await resp.json();
  // data[].date is like "Jul 28"; map it into 2025 for alignment
  return (Array.isArray(data) ? data : []).map((d: any) => ({
    date: d.date,
    collections: Number(d.collections || 0),
    disbursements: Number(d.disbursements || 0),
  }));
}

function mapHistoricalByISO(
  daily: Array<{ date: string; collections: number; disbursements: number }>,
  year = 2025
): Record<string, DayTotals> {
  const monthMap: Record<string, number> = {
    Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5,
    Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11,
  };
  const map: Record<string, DayTotals> = {};
  for (const row of daily) {
    const [monStr, dayStr] = String(row.date).split(' ');
    const m = monthMap[monStr as keyof typeof monthMap];
    const d = Number(dayStr);
    if (m == null || !Number.isFinite(d)) continue;
    const utc = new Date(Date.UTC(year, m, d, 12, 0, 0));
    const key = utc.toISOString().split('T')[0];
    map[key] = { collections: row.collections, disbursements: row.disbursements };
  }
  return map;
}

async function fetchExternalForDate(isoDate: string, branch?: string): Promise<DayTotals> {
  const qs = (path: string) => {
    const url = new URL(`${ORIGIN}${path}`);
    url.searchParams.set('startDate', isoDate);
    url.searchParams.set('endDate', isoDate);
    if (branch) url.searchParams.set('branch', branch);
    return url;
  };
  const [colsResp, disbResp] = await Promise.all([
    fetch(qs('/api/cemes/collections-today'), { method: 'GET' }),
    fetch(qs('/api/cemes/disbursements-today'), { method: 'GET' }),
  ]);
  if (!colsResp.ok) throw new Error(`collections endpoint failed: ${colsResp.status}`);
  if (!disbResp.ok) throw new Error(`disbursements endpoint failed: ${disbResp.status}`);
  const [cols, disb] = await Promise.all([colsResp.json(), disbResp.json()]);
  const totalCols = Array.isArray(cols) ? cols.reduce((s: number, r: any) => s + Number(r.transAmount || 0), 0) : 0;
  const totalDisb = Array.isArray(disb) ? disb.reduce((s: number, r: any) => s + Number(r.disbursedAmount || r.transAmount || 0), 0) : 0;
  return { collections: totalCols, disbursements: totalDisb };
}

function pctDiff(expected: number, actual: number): number {
  if (expected === 0 && actual === 0) return 0;
  if (expected === 0) return Infinity;
  return Math.abs(actual - expected) / Math.abs(expected);
}

function fmt(n: number) { return `KES ${n.toLocaleString(undefined, { maximumFractionDigits: 2 })}`; }

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const start = new Date(args.start);
  const end = new Date(args.end);
  const branch = args.branch;
  const tolerance = args.tolerance ? Number(args.tolerance) : 0.01;
  if (isNaN(start.getTime()) || isNaN(end.getTime())) throw new Error('Invalid --start/--end');

  const internalSeries = await fetchInternalHistorical(branch);
  const internalByDate = mapHistoricalByISO(internalSeries, start.getFullYear());

  console.log(`\nCompare Internal endpoint (/api/cashflow/historical) vs CEMES proxies (/api/cemes/*)`);
  console.log(`Range: ${args.start} to ${args.end}  Branch: ${branch ?? 'ALL'}  Tolerance: ${(tolerance*100).toFixed(2)}%`);
  console.log('-'.repeat(96));

  let sumIntCols = 0, sumExtCols = 0, sumIntDisb = 0, sumExtDisb = 0;

  for (const iso of daysInRange(start, end)) {
    const internal = internalByDate[iso] || { collections: 0, disbursements: 0 };
    const external = await fetchExternalForDate(iso, branch);

    sumIntCols += internal.collections;
    sumExtCols += external.collections;
    sumIntDisb += internal.disbursements;
    sumExtDisb += external.disbursements;

    const colsPct = pctDiff(external.collections, internal.collections);
    const disbPct = pctDiff(external.disbursements, internal.disbursements);
    const colsStatus = colsPct <= tolerance ? 'PASS' : 'FAIL';
    const disbStatus = disbPct <= tolerance ? 'PASS' : 'FAIL';

    console.log([
      iso,
      `Collections ${colsStatus}`, `${fmt(internal.collections)} vs ${fmt(external.collections)}`,
      `Δ ${fmt(internal.collections - external.collections)} (${(colsPct*100).toFixed(2)}%)`, '|',
      `Disbursements ${disbStatus}`, `${fmt(internal.disbursements)} vs ${fmt(external.disbursements)}`,
      `Δ ${fmt(internal.disbursements - external.disbursements)} (${(disbPct*100).toFixed(2)}%)`
    ].join('  '));
  }

  const totalColsPct = pctDiff(sumExtCols, sumIntCols);
  const totalDisbPct = pctDiff(sumExtDisb, sumIntDisb);
  console.log('\nTotals');
  console.log('------');
  console.log(`Collections: ${fmt(sumIntCols)} vs ${fmt(sumExtCols)}  Δ ${fmt(sumIntCols - sumExtCols)} (${(totalColsPct*100).toFixed(2)}%)`);
  console.log(`Disbursements: ${fmt(sumIntDisb)} vs ${fmt(sumExtDisb)}  Δ ${fmt(sumIntDisb - sumExtDisb)} (${(totalDisbPct*100).toFixed(2)}%)`);
}

main().catch(err => { console.error(err); process.exit(1); });


