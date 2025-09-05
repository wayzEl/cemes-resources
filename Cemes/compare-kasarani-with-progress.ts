#!/usr/bin/env tsx

/*
  Compare KASARANI branch internal vs CEMES API with progress bar
  Usage: tsx --env-file .env compare-kasarani-with-progress.ts --start 2025-07-27 --end 2025-08-18
*/

import 'dotenv/config';

// Polyfill fetch for Node if needed
if (typeof fetch === 'undefined') {
  const nodeFetch = await import('node-fetch');
  (global as any).fetch = (nodeFetch as any).default;
}

import { cemesApi } from './functions/_shared/cemes-api.js';
import { PostgresStorage } from './functions/_shared/storage.js';

type CompareRow = {
  date: string;
  collections: { internal: number; external: number; diff: number; pct: number };
  disbursements: { internal: number; external: number; diff: number; pct: number };
};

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
  return args as { start?: string; end?: string; tolerance?: string };
}

function toISODate(d: Date): string {
  return d.toISOString().split('T')[0];
}

function daysInRange(start: Date, end: Date): Date[] {
  const dates: Date[] = [];
  const cur = new Date(start);
  cur.setUTCHours(0, 0, 0, 0);
  const endD = new Date(end);
  endD.setUTCHours(0, 0, 0, 0);
  while (cur <= endD) {
    dates.push(new Date(cur));
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return dates;
}

function sumCollectionsCemes(rows: any[]): number {
  return rows.reduce((s, r) => s + Number(r.transAmount || 0), 0);
}

function sumDisbursementsCemes(rows: any[]): number {
  return rows.reduce((s, r) => s + Number(r.disbursedAmount || r.transAmount || 0), 0);
}

function sumCollectionsInternal(rows: any[]): number {
  return rows.reduce((s, r) => s + Number(r.transAmount || 0), 0);
}

function sumDisbursementsInternal(rows: any[]): number {
  return rows.reduce((s, r) => s + Number(r.disbursedAmount || r.transAmount || 0), 0);
}

function pctDiff(expected: number, actual: number): number {
  if (expected === 0 && actual === 0) return 0;
  if (expected === 0) return Infinity;
  return Math.abs(actual - expected) / Math.abs(expected);
}

function formatCurrency(n: number): string {
  return `KES ${n.toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
}

function renderProgressBar(current: number, total: number, width: number = 30): string {
  const percentage = Math.round((current / total) * 100);
  const filled = Math.round((current / total) * width);
  const empty = width - filled;
  const bar = '█'.repeat(filled) + '░'.repeat(empty);
  return `[${bar}] ${percentage}% (${current}/${total})`;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const branch = 'KASARANI';
  const startStr = args.start || toISODate(new Date());
  const endStr = args.end || startStr;
  const tolerance = args.tolerance ? Number(args.tolerance) : 0.05; // 5%

  const startDate = new Date(startStr);
  const endDate = new Date(endStr);

  if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
    console.error('Invalid date(s). Use --start YYYY-MM-DD --end YYYY-MM-DD');
    process.exit(1);
  }
  if (!process.env.POSTGRES_URL && !process.env.DATABASE_URL) {
    console.error('Missing POSTGRES_URL or DATABASE_URL in environment (.env).');
    process.exit(1);
  }

  const env = { POSTGRES_URL: process.env.POSTGRES_URL, DATABASE_URL: process.env.DATABASE_URL } as any;
  const storage = new PostgresStorage(env);

  // Ensure CEMES auth
  console.log('🔐 Authenticating with CEMES API...');
  const login = await cemesApi.login({ username: 'TestInvestor', password: '@Cemes2030.' });
  if (!login.success) {
    console.error('❌ Failed to login to CEMES API:', login.error);
    process.exit(1);
  }
  console.log('✅ CEMES API authenticated successfully\n');

  const dateRange = daysInRange(startDate, endDate);
  const totalDays = dateRange.length;
  const rows: CompareRow[] = [];

  console.log(`🏢 KASARANI Branch Analysis`);
  console.log(`📅 ${startStr} to ${endStr} (${totalDays} days)`);
  console.log('─'.repeat(60));

  for (let i = 0; i < dateRange.length; i++) {
    const date = dateRange[i];
    const dayStr = toISODate(date);
    const dayStart = new Date(`${dayStr}T00:00:00.000Z`);
    const dayEnd = new Date(`${dayStr}T23:59:59.999Z`);
    const dayUTCNoon = new Date(`${dayStr}T12:00:00Z`);

    // Show progress
    const progress = renderProgressBar(i + 1, totalDays);
    process.stdout.write(`\r⏳ Processing ${dayStr}... ${progress}`);

    const [intCols, intDisbs, extColsRes, extDisbsRes] = await Promise.all([
      storage.getCollections(dayStart, dayEnd, branch),
      storage.getDisbursements(dayStart, dayEnd, branch),
      cemesApi.getCollectionsToday(branch, dayUTCNoon, dayUTCNoon),
      cemesApi.getDisbursementsToday(branch, dayUTCNoon, dayUTCNoon),
    ]);

    const extCols = extColsRes.success && Array.isArray(extColsRes.data) ? extColsRes.data : [];
    const extDisbs = extDisbsRes.success && Array.isArray(extDisbsRes.data) ? extDisbsRes.data : [];

    const internalCollections = sumCollectionsInternal(intCols);
    const externalCollections = sumCollectionsCemes(extCols);
    const internalDisbursements = sumDisbursementsInternal(intDisbs);
    const externalDisbursements = sumDisbursementsCemes(extDisbs);

    rows.push({
      date: dayStr,
      collections: {
        internal: internalCollections,
        external: externalCollections,
        diff: internalCollections - externalCollections,
        pct: pctDiff(externalCollections, internalCollections),
      },
      disbursements: {
        internal: internalDisbursements,
        external: externalDisbursements,
        diff: internalDisbursements - externalDisbursements,
        pct: pctDiff(externalDisbursements, internalDisbursements),
      },
    });
  }

  console.log('\n\n✅ Data collection complete! Analyzing results...\n');

  // Print detailed report
  const header = `KASARANI Branch Comparison | Range: ${startStr} to ${endStr} | Tolerance: ${(tolerance * 100).toFixed(2)}%`;
  console.log(header);
  console.log('═'.repeat(header.length));

  let totalIntCols = 0, totalExtCols = 0, totalIntDisb = 0, totalExtDisb = 0;
  let failedDays = 0;

  for (const r of rows) {
    totalIntCols += r.collections.internal;
    totalExtCols += r.collections.external;
    totalIntDisb += r.disbursements.internal;
    totalExtDisb += r.disbursements.external;

    const colsStatus = r.collections.pct <= tolerance ? '✅ PASS' : '❌ FAIL';
    const disbStatus = r.disbursements.pct <= tolerance ? '✅ PASS' : '❌ FAIL';

    if (r.collections.pct > tolerance || r.disbursements.pct > tolerance) {
      failedDays++;
    }

    console.log(
      [
        `📅 ${r.date}`,
        `Collections ${colsStatus}`,
        `${formatCurrency(r.collections.internal)} vs ${formatCurrency(r.collections.external)}`,
        `Δ ${formatCurrency(r.collections.diff)} (${(r.collections.pct * 100).toFixed(2)}%)`,
        '|',
        `Disbursements ${disbStatus}`,
        `${formatCurrency(r.disbursements.internal)} vs ${formatCurrency(r.disbursements.external)}`,
        `Δ ${formatCurrency(r.disbursements.diff)} (${(r.disbursements.pct * 100).toFixed(2)}%)`,
      ].join('  ')
    );
  }

  const totalColsDiff = totalIntCols - totalExtCols;
  const totalDisbDiff = totalIntDisb - totalExtDisb;
  const totalColsPct = pctDiff(totalExtCols, totalIntCols);
  const totalDisbPct = pctDiff(totalExtDisb, totalIntDisb);

  const summaryStatusCols = totalColsPct <= tolerance ? '✅ PASS' : '❌ FAIL';
  const summaryStatusDisb = totalDisbPct <= tolerance ? '✅ PASS' : '❌ FAIL';

  console.log('\n📊 SUMMARY TOTALS');
  console.log('═'.repeat(50));
  console.log(
    `Collections ${summaryStatusCols}: ${formatCurrency(totalIntCols)} vs ${formatCurrency(totalExtCols)}  Δ ${formatCurrency(totalColsDiff)} (${(totalColsPct * 100).toFixed(2)}%)`
  );
  console.log(
    `Disbursements ${summaryStatusDisb}: ${formatCurrency(totalIntDisb)} vs ${formatCurrency(totalExtDisb)}  Δ ${formatCurrency(totalDisbDiff)} (${(totalDisbPct * 100).toFixed(2)}%)`
  );

  console.log('\n🎯 ANALYSIS SUMMARY');
  console.log('─'.repeat(30));
  console.log(`📅 Days analyzed: ${totalDays}`);
  console.log(`❌ Days with issues: ${failedDays}`);
  console.log(`✅ Days passed: ${totalDays - failedDays}`);
  console.log(`📈 Success rate: ${(((totalDays - failedDays) / totalDays) * 100).toFixed(1)}%`);

  const exitCode = summaryStatusCols === '✅ PASS' && summaryStatusDisb === '✅ PASS' ? 0 : 2;
  process.exit(exitCode);
}

main().catch((e) => {
  console.error('❌ Unexpected error:', e);
  process.exit(1);
});
