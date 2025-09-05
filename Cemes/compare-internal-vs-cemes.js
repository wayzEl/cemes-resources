#!/usr/bin/env node

// Compare internal DB (Postgres) vs direct CEMES API for Collections and Disbursements
// Usage examples:
//   node Cemes/compare-internal-vs-cemes.js --start 2025-07-27 --end 2025-08-05 --branches KAJIADO,NAKURU --tolerance 0.01
// Env:
//   DATABASE_URL or POSTGRES_URL (required for internal DB)
//   CEMES_USERNAME, CEMES_PASSWORD (optional; defaults to TestInvestor/@Cemes2030.)

import fetch from 'node-fetch';
import { neon } from '@neondatabase/serverless';

const BASE_URL = 'https://api.cemesportal.com/api';

function parseArgs() {
  const args = process.argv.slice(2);
  const opts = {};
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--start' || a === '-s') opts.start = args[++i];
    else if (a === '--end' || a === '-e') opts.end = args[++i];
    else if (a === '--branch' || a === '-b') opts.branches = [args[++i]];
    else if (a === '--branches') opts.branches = args[++i].split(',').map(s => s.trim()).filter(Boolean);
    else if (a === '--tolerance' || a === '-t') opts.tolerance = parseFloat(args[++i]);
    else if (a === '--json') opts.json = true;
  }
  if (!opts.start || !opts.end) {
    console.error('Missing --start YYYY-MM-DD and/or --end YYYY-MM-DD');
    process.exit(2);
  }
  if (!opts.branches || opts.branches.length === 0) {
    console.error('Missing --branch BRANCH or --branches CSV');
    process.exit(2);
  }
  if (isNaN(new Date(opts.start))) {
    console.error('Invalid --start date');
    process.exit(2);
  }
  if (isNaN(new Date(opts.end))) {
    console.error('Invalid --end date');
    process.exit(2);
  }
  opts.tolerance = Number.isFinite(opts.tolerance) ? opts.tolerance : 0.01; // 1%
  return opts;
}

function dateRange(startStr, endStr) {
  const dates = [];
  const start = new Date(startStr);
  const end = new Date(endStr);
  for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
    dates.push(new Date(d));
  }
  return dates;
}

function fmtDate(d) { return d.toISOString().split('T')[0]; }

async function loginCemes(username, password) {
  const res = await fetch(`${BASE_URL}/Franchise/User/Login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
    body: JSON.stringify({ username, password })
  });
  if (!res.ok) throw new Error(`CEMES login failed: ${res.status} ${res.statusText}`);
  const data = await res.json();
  if (data.statusCode !== 200) throw new Error(`CEMES login error: ${data.message || 'unknown'}`);
  return { token: data.token, userId: data.userDataViewModel.userId };
}

async function fetchCemesCollections(userId, token, branchName, dateStr) {
  const q = new URLSearchParams({ investorId: String(userId), startDate: dateStr, endDate: dateStr, branchName });
  const res = await fetch(`${BASE_URL}/Franchise/CollectionsToday?${q}`, {
    method: 'POST', headers: { 'Accept': '*/*', 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` }, body: JSON.stringify({ investorId: userId, startDate: dateStr, endDate: dateStr })
  });
  if (!res.ok) throw new Error(`CEMES Collections ${dateStr} ${branchName} failed: ${res.status}`);
  const data = await res.json();
  const arr = Array.isArray(data) ? data : [];
  const total = arr.reduce((s, r) => s + Number(r.transAmount || 0), 0);
  return { total, count: arr.length };
}

async function fetchCemesDisbursements(userId, token, branchName, dateStr) {
  const q = new URLSearchParams({ investorId: String(userId), startDate: dateStr, endDate: dateStr, branchName });
  const res = await fetch(`${BASE_URL}/Franchise/DisbursementsToday?${q}`, {
    method: 'POST', headers: { 'Accept': '*/*', 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` }, body: JSON.stringify({ investorId: userId, startDate: dateStr, endDate: dateStr })
  });
  if (!res.ok) throw new Error(`CEMES Disbursements ${dateStr} ${branchName} failed: ${res.status}`);
  const text = await res.text();
  const data = text ? JSON.parse(text) : [];
  const arr = Array.isArray(data) ? data : [];
  const total = arr.reduce((s, r) => s + Number(r.disbursedAmount ?? r.transAmount ?? 0), 0);
  const charges = arr.reduce((s, r) => s + Number(r.mpesaCharges || 0), 0);
  return { total, count: arr.length, charges };
}

function pctDiff(a, b) {
  if (a === 0 && b === 0) return 0;
  if (a === 0 || b === 0) return 1;
  return Math.abs(a - b) / Math.abs(a);
}

async function queryDbCollections(sql, branchName, dateStr) {
  const rows = await sql(
    `SELECT COALESCE(SUM(CAST(trans_amount AS DECIMAL)),0) AS total, COUNT(*) AS cnt
     FROM collections WHERE DATE(trans_time) = $1 AND branch_name = $2`,
    [dateStr, branchName]
  );
  return { total: parseFloat(rows[0]?.total || '0'), count: Number(rows[0]?.cnt || 0) };
}

async function queryDbDisbursements(sql, branchName, dateStr) {
  const rows = await sql(
    `SELECT COALESCE(SUM(CAST(disbursed_amount AS DECIMAL)),0) AS total,
            COALESCE(SUM(CAST(mpesa_charges AS DECIMAL)),0) AS charges,
            COUNT(*) AS cnt
     FROM disbursements WHERE DATE(trans_time) = $1 AND branch_name = $2`,
    [dateStr, branchName]
  );
  return { total: parseFloat(rows[0]?.total || '0'), charges: parseFloat(rows[0]?.charges || '0'), count: Number(rows[0]?.cnt || 0) };
}

async function main() {
  const { start, end, branches, tolerance, json } = parseArgs();
  const dbUrl = process.env.POSTGRES_URL || process.env.DATABASE_URL;
  if (!dbUrl) {
    console.error('DATABASE_URL or POSTGRES_URL is required in env');
    process.exit(2);
  }
  const sql = neon(dbUrl);

  const username = process.env.CEMES_USERNAME || 'TestInvestor';
  const password = process.env.CEMES_PASSWORD || '@Cemes2030.';
  const { token, userId } = await loginCemes(username, password);

  const dates = dateRange(start, end);
  const results = [];
  let failures = 0;

  for (const branch of branches) {
    for (const d of dates) {
      const dateStr = fmtDate(d);

      const [dbCol, dbDisb, cemesCol, cemesDisb] = await Promise.all([
        queryDbCollections(sql, branch, dateStr),
        queryDbDisbursements(sql, branch, dateStr),
        fetchCemesCollections(userId, token, branch, dateStr),
        fetchCemesDisbursements(userId, token, branch, dateStr)
      ]);

      const colPct = pctDiff(dbCol.total, cemesCol.total);
      const disbPct = pctDiff(dbDisb.total, cemesDisb.total);

      const passCollections = colPct <= tolerance;
      const passDisbursements = disbPct <= tolerance;
      if (!passCollections || !passDisbursements) failures++;

      const row = {
        date: dateStr,
        branch,
        collections: {
          internalTotal: Number(dbCol.total.toFixed(2)),
          externalTotal: Number(cemesCol.total.toFixed(2)),
          diff: Number((dbCol.total - cemesCol.total).toFixed(2)),
          pctDiff: Number((colPct * 100).toFixed(2)),
          internalCount: dbCol.count,
          externalCount: cemesCol.count,
          status: passCollections ? 'PASS' : 'FAIL'
        },
        disbursements: {
          internalTotal: Number(dbDisb.total.toFixed(2)),
          externalTotal: Number(cemesDisb.total.toFixed(2)),
          diff: Number((dbDisb.total - cemesDisb.total).toFixed(2)),
          pctDiff: Number((disbPct * 100).toFixed(2)),
          internalCount: dbDisb.count,
          externalCount: cemesDisb.count,
          internalCharges: Number(dbDisb.charges?.toFixed?.(2) || 0),
          externalCharges: Number(cemesDisb.charges?.toFixed?.(2) || 0),
          status: passDisbursements ? 'PASS' : 'FAIL'
        }
      };
      results.push(row);

      if (!json) {
        console.log(`${dateStr} ${branch}`);
        console.log(`  Collections: INT ${row.collections.internalTotal.toLocaleString()} (${row.collections.internalCount}) vs EXT ${row.collections.externalTotal.toLocaleString()} (${row.collections.externalCount}) -> ${row.collections.status} [Δ ${row.collections.diff.toLocaleString()} | ${row.collections.pctDiff}%]`);
        console.log(`  Disbursmts: INT ${row.disbursements.internalTotal.toLocaleString()} (${row.disbursements.internalCount}) vs EXT ${row.disbursements.externalTotal.toLocaleString()} (${row.disbursements.externalCount}) -> ${row.disbursements.status} [Δ ${row.disbursements.diff.toLocaleString()} | ${row.disbursements.pctDiff}%]`);
      }
    }
  }

  if (json) {
    console.log(JSON.stringify({ tolerance, failures, results }, null, 2));
  } else {
    console.log(`\nSummary: ${results.length} rows, failures: ${failures}, tolerance: ${(tolerance * 100).toFixed(2)}%`);
  }

  process.exit(failures > 0 ? 1 : 0);
}

main().catch(err => {
  console.error('Error:', err.message);
  process.exit(1);
});




