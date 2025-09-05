#!/usr/bin/env tsx
import 'dotenv/config';
import fs from 'fs';

const ORIGIN = process.env.LOCAL_ORIGIN || 'https://mybranch.cemesportal.com';
const EXTERNAL_ORIGIN = process.env.EXTERNAL_ORIGIN || 'https://api.cemesportal.com';
const INVESTOR_ID = process.env.INVESTOR_ID || '33906';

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
  return args as { start: string; end: string; out?: string; retries?: string; retryDelayMs?: string; branch?: string };
}

function toISO(d: Date) { return d.toISOString().split('T')[0]; }

function pctDiff(expected: number, actual: number): number {
  if (expected === 0 && actual === 0) return 0;
  if (expected === 0) return Infinity;
  return Math.abs(actual - expected) / Math.abs(expected);
}

function fmt(n: number) { return n.toLocaleString(undefined, { maximumFractionDigits: 2 }); }

function daysArray(startISO: string, endISO: string): string[] {
  const out: string[] = [];
  const s = new Date(startISO);
  const e = new Date(endISO);
  for (let d = new Date(s); d <= e; d.setDate(d.getDate() + 1)) {
    out.push(toISO(d));
  }
  return out;
}

async function fetchBranches(startISO: string, endISO: string): Promise<string[]> {
  // Try internal branches endpoint first
  try {
    const url = `${ORIGIN}/api/branches/cemes-branches`;
    const resp = await fetchWithRetry(url);
    if (resp.ok) {
      const data = await resp.json();
      const list = (data?.branches || []).map((b: any) => b.name).filter(Boolean);
      const unique = Array.from(new Set(list)).sort();
      if (unique.length > 0) return unique;
    }
  } catch (_) {}

  // Fallback: derive active branches from external endpoints across the range
  const branchSet = new Set<string>();
  const days = daysArray(startISO, endISO);
  for (const iso of days) {
    const makeUrl = (path: string) => {
      const u = new URL(`${EXTERNAL_ORIGIN}${path}`);
      u.searchParams.set('startDate', iso);
      u.searchParams.set('endDate', iso);
      u.searchParams.set('investorId', INVESTOR_ID);
      return u.toString();
    };
    try {
      const [colsResp, disbResp] = await Promise.all([
        fetchWithRetry(makeUrl('/api/Franchise/CollectionsToday'), { method: 'POST', body: '', headers: { 'accept': '*/*' } }),
        fetchWithRetry(makeUrl('/api/Franchise/DisbursementsToday'), { method: 'POST', body: '', headers: { 'accept': '*/*' } }),
      ]);
      if (colsResp.ok) {
        const cols = await colsResp.json();
        if (Array.isArray(cols)) cols.forEach((r: any) => r?.branchName && branchSet.add(String(r.branchName)));
      }
      if (disbResp.ok) {
        const disb = await disbResp.json();
        if (Array.isArray(disb)) disb.forEach((r: any) => r?.branchName && branchSet.add(String(r.branchName)));
      }
    } catch (_) {}
    await delay(120);
  }
  return Array.from(branchSet).sort();
}

async function fetchInternalHistorical(branch: string): Promise<Array<{ date: string; collections: number; disbursements: number }>> {
  const url = new URL(`${ORIGIN}/api/cashflow/historical`);
  url.searchParams.set('period', 'daily');
  url.searchParams.set('branch', branch);
  const resp = await fetchWithRetry(url.toString());
  if (!resp.ok) throw new Error(`internal failed: ${resp.status}`);
  const data = await resp.json();
  return (Array.isArray(data) ? data : []).map((d: any) => ({
    date: d.date,
    collections: Number(d.collections || 0),
    disbursements: Number(d.disbursements || 0),
  }));
}

function mapHistoricalByISO(
  daily: Array<{ date: string; collections: number; disbursements: number }>,
  year: number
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

async function fetchExternalRange(startISO: string, endISO: string, branch: string): Promise<DayTotals> {
  const makeUrl = (path: string) => {
    const u = new URL(`${EXTERNAL_ORIGIN}${path}`);
    u.searchParams.set('startDate', startISO);
    u.searchParams.set('endDate', endISO);
    u.searchParams.set('branchName', branch);
    u.searchParams.set('investorId', INVESTOR_ID);
    return u;
  };
  const [colsResp, disbResp] = await Promise.all([
    fetchWithRetry(makeUrl('/api/Franchise/CollectionsToday').toString(), { method: 'POST', body: '', headers: { 'accept': '*/*' } }),
    fetchWithRetry(makeUrl('/api/Franchise/DisbursementsToday').toString(), { method: 'POST', body: '', headers: { 'accept': '*/*' } }),
  ]);
  if (!colsResp.ok) throw new Error(`collections failed: ${colsResp.status}`);
  if (!disbResp.ok) throw new Error(`disbursements failed: ${disbResp.status}`);
  const [cols, disb] = await Promise.all([colsResp.json(), disbResp.json()]);
  const totalCols = Array.isArray(cols) ? cols.reduce((s: number, r: any) => s + Number(r.transAmount || 0), 0) : 0;
  const totalDisb = Array.isArray(disb) ? disb.reduce((s: number, r: any) => s + Number(r.disbursedAmount || r.transAmount || 0), 0) : 0;
  return { collections: totalCols, disbursements: totalDisb };
}

// Fetch all external rows once and aggregate per branch to minimize requests
async function fetchExternalAll(startISO: string, endISO: string): Promise<Record<string, DayTotals>> {
  // Chunk by 2-day windows to reduce payload/rate-limit issues
  const byBranch: Record<string, DayTotals> = {};
  const allDays = daysArray(startISO, endISO);
  for (let i = 0; i < allDays.length; i += 2) {
    const s = allDays[i];
    const e = allDays[Math.min(i + 1, allDays.length - 1)];
    const makeUrl = (path: string) => {
      const u = new URL(`${EXTERNAL_ORIGIN}${path}`);
      u.searchParams.set('startDate', s);
      u.searchParams.set('endDate', e);
      u.searchParams.set('investorId', INVESTOR_ID);
      return u.toString();
    };
    const [colsResp, disbResp] = await Promise.all([
      fetchWithRetry(makeUrl('/api/Franchise/CollectionsToday'), { method: 'POST', body: '', headers: { 'accept': '*/*' } }),
      fetchWithRetry(makeUrl('/api/Franchise/DisbursementsToday'), { method: 'POST', body: '', headers: { 'accept': '*/*' } }),
    ]);
    if (!colsResp.ok) throw new Error(`collections failed: ${colsResp.status}`);
    if (!disbResp.ok) throw new Error(`disbursements failed: ${disbResp.status}`);
    const [cols, disb] = await Promise.all([colsResp.json(), disbResp.json()]);
    if (Array.isArray(cols)) {
      for (const r of cols) {
        const b = String(r?.branchName || '');
        if (!b) continue;
        byBranch[b] = byBranch[b] || { collections: 0, disbursements: 0 };
        byBranch[b].collections += Number(r.transAmount || 0);
      }
    }
    if (Array.isArray(disb)) {
      for (const r of disb) {
        const b = String(r?.branchName || '');
        if (!b) continue;
        byBranch[b] = byBranch[b] || { collections: 0, disbursements: 0 };
        byBranch[b].disbursements += Number(r.disbursedAmount || r.transAmount || 0);
      }
    }
    // brief pacing to avoid 503s
    await delay(200);
  }
  return byBranch;
}

// Fetch with retry/backoff for transient 5xx and network errors
async function fetchWithRetry(url: string, options?: RequestInit, retries = defaultRetries, retryDelayMs = defaultRetryDelayMs): Promise<Response> {
  let attempt = 0;
  // eslint-disable-next-line no-constant-condition
  while (true) {
    try {
      const resp = await fetch(url, options);
      if (resp.ok) return resp;
      const status = resp.status;
      if ((status >= 500 && status < 600) || status === 429) {
        if (attempt < retries) {
          await delay(retryDelayMs * Math.pow(2, attempt));
          attempt++;
          continue;
        }
      }
      return resp;
    } catch (e) {
      if (attempt < retries) {
        await delay(retryDelayMs * Math.pow(2, attempt));
        attempt++;
        continue;
      }
      throw e;
    }
  }
}

function delay(ms: number) { return new Promise(res => setTimeout(res, ms)); }

let defaultRetries = 2;
let defaultRetryDelayMs = 600;

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const start = new Date(args.start);
  const end = new Date(args.end);
  if (isNaN(start.getTime()) || isNaN(end.getTime())) {
    console.error('Usage: compare-branches --start YYYY-MM-DD --end YYYY-MM-DD [--out report.csv]');
    process.exit(1);
  }
  const startISO = toISO(start);
  const endISO = toISO(end);
  const year = start.getFullYear();

  const retriesArg = args.retries ? Number(args.retries) : undefined;
  const retryDelayArg = args.retryDelayMs ? Number(args.retryDelayMs) : undefined;
  if (Number.isFinite(retriesArg as number)) defaultRetries = Number(retriesArg);
  if (Number.isFinite(retryDelayArg as number)) defaultRetryDelayMs = Number(retryDelayArg);

  // Build external once and derive branch list for speed
  const externalAll = await fetchExternalAll(startISO, endISO);
  const externalBranchNames = Object.keys(externalAll).sort();
  const branches = args.branch ? externalBranchNames.filter(b => b.toUpperCase().includes(args.branch!.toUpperCase())) : externalBranchNames;
  console.log(`# Comparing internal (${ORIGIN}) vs external (${EXTERNAL_ORIGIN}) per-branch totals ${startISO} to ${endISO}`);
  const header = ['branch','internal_collections','external_collections','diff_collections','pct_collections','internal_disbursements','external_disbursements','diff_disbursements','pct_disbursements'];
  const lines: string[] = [header.join(',')];
  
  // Simple progress bar
  const total = branches.length;
  let processed = 0;
  function renderProgress(label?: string) {
    const width = 30;
    const ratio = total ? processed / total : 1;
    const filled = Math.round(ratio * width);
    const bar = `[${'#'.repeat(filled)}${'.'.repeat(width - filled)}]`;
    const pct = (ratio * 100).toFixed(1).padStart(5);
    const info = label ? ` ${label}` : '';
    process.stderr.write(`\r${bar} ${pct}% (${processed}/${total})${info}   `);
  }
  renderProgress('starting...');

  // Concurrency pool for internal calls
  const concurrency = 8;
  let nextIndex = 0;
  const outLines: string[] = new Array(branches.length);
  async function worker() {
    while (true) {
      const i = nextIndex++;
      if (i >= branches.length) break;
      const branch = branches[i];
      try {
        const internalSeries = await fetchInternalHistorical(branch);
        const internalMap = mapHistoricalByISO(internalSeries, year);
        let intCols = 0, intDisb = 0;
        for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
          const k = toISO(d);
          const v = internalMap[k];
          if (v) { intCols += v.collections; intDisb += v.disbursements; }
        }
        const extTotals = externalAll[branch] || { collections: 0, disbursements: 0 };
        const extCols = extTotals.collections;
        const extDisb = extTotals.disbursements;
        const diffCols = intCols - extCols;
        const diffDisb = intDisb - extDisb;
        const pctCols = pctDiff(extCols, intCols);
        const pctDisb = pctDiff(extDisb, intDisb);
        outLines[i] = [branch, String(intCols), String(extCols), String(diffCols), (pctCols*100).toFixed(2), String(intDisb), String(extDisb), String(diffDisb), (pctDisb*100).toFixed(2)].join(',');
      } catch (e: any) {
        outLines[i] = [branch,'ERROR',JSON.stringify(e?.message||e)].join(',');
      }
      processed++;
      renderProgress(branch);
    }
  }
  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  for (const line of outLines) {
    if (line) lines.push(line);
  }
  process.stderr.write('\n');
  process.stderr.write('\n');

  const csv = lines.join('\n');
  if (args.out) {
    fs.writeFileSync(args.out, csv);
    console.log(`Wrote ${args.out}`);
  } else {
    console.log(csv);
  }
}

main().catch(e => { console.error(e); process.exit(1); });


