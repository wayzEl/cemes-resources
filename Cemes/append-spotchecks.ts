#!/usr/bin/env tsx
import 'dotenv/config';
import fs from 'fs';

const ORIGIN = process.env.LOCAL_ORIGIN || 'https://mybranch.cemesportal.com';

function toISO(d: Date) { return d.toISOString().split('T')[0]; }
function delay(ms: number) { return new Promise(res => setTimeout(res, ms)); }
function parseNumber(n: string): number { if (!n) return 0; const c = n.replace(/,/g,'').replace(/%/g,'').trim(); if (c.toLowerCase()==='infinity') return Infinity as any; const v = Number(c); return Number.isFinite(v)?v:0; }

function readTotalsCSV(path: string): { branch: string; pctCol: number; ec: number }[] {
  const txt = fs.readFileSync(path,'utf8').trim().split(/\r?\n/);
  const header = txt.shift(); if (!header) return [];
  return txt.map(l=>l.split(',')).filter(c=>c.length>=9).map(c=>({ branch: c[0], pctCol: parseNumber(c[4]), ec: parseNumber(c[2]) }));
}

function readDailyCSV(path: string): Array<{ branch: string; date: string }>{
  const txt = fs.readFileSync(path,'utf8').trim().split(/\r?\n/);
  const header = txt.shift(); if (!header) return [];
  return txt.map(l=>l.split(',')).filter(c=>c.length>=10 && c[0]!=='ERROR').map(c=>({ branch: c[0], date: c[1] }));
}

let defaultRetries = 4;
let defaultRetryDelayMs = 800;
async function fetchWithRetry(url: string, options?: RequestInit, retries = defaultRetries, retryDelayMs = defaultRetryDelayMs): Promise<Response> {
  let attempt = 0;
  // eslint-disable-next-line no-constant-condition
  while (true) {
    try {
      const resp = await fetch(url, options);
      if (resp.ok) return resp;
      if ((resp.status>=500 && resp.status<600) || resp.status===429) {
        if (attempt < retries) { await delay(retryDelayMs * Math.pow(2, attempt)); attempt++; continue; }
      }
      return resp;
    } catch(e) {
      if (attempt < retries) { await delay(retryDelayMs * Math.pow(2, attempt)); attempt++; continue; }
      throw e;
    }
  }
}

function mapHistoricalByISO(daily: Array<{ date: string; collections: number; disbursements: number }>, year: number): Record<string, { c: number; d: number }>{
  const monthMap: Record<string, number> = { Jan:0, Feb:1, Mar:2, Apr:3, May:4, Jun:5, Jul:6, Aug:7, Sep:8, Oct:9, Nov:10, Dec:11 };
  const map: Record<string, { c: number; d: number }> = {};
  for (const row of daily) {
    const [monStr, dayStr] = String(row.date).split(' ');
    const m = monthMap[monStr as keyof typeof monthMap];
    const d = Number(dayStr);
    if (m == null || !Number.isFinite(d)) continue;
    const utc = new Date(Date.UTC(year, m, d, 12, 0, 0));
    const key = utc.toISOString().split('T')[0];
    map[key] = { c: Number(row.collections||0), d: Number(row.disbursements||0) };
  }
  return map;
}

async function getInternalTotals(branch: string, isoDate: string): Promise<{ c: number; d: number } | null> {
  const url = new URL(`${ORIGIN}/api/cashflow/historical`);
  url.searchParams.set('period','daily'); url.searchParams.set('branch', branch);
  const resp = await fetchWithRetry(url.toString()); if (!resp.ok) return null;
  const arr = await resp.json(); const map = mapHistoricalByISO(Array.isArray(arr)?arr:[], new Date(isoDate).getFullYear());
  return map[isoDate] || { c: 0, d: 0 };
}

async function getExternalTotals(branch: string, isoDate: string): Promise<{ c: number; d: number } | null> {
  const makeUrl = (path: string) => { const u = new URL(`${ORIGIN}${path}`); u.searchParams.set('startDate', isoDate); u.searchParams.set('endDate', isoDate); u.searchParams.set('branch', branch); return u.toString(); };
  const [colsResp, disbResp] = await Promise.all([ fetchWithRetry(makeUrl('/api/cemes/collections-today')), fetchWithRetry(makeUrl('/api/cemes/disbursements-today')) ]);
  if (!colsResp.ok || !disbResp.ok) return null;
  const [cols, disb] = await Promise.all([colsResp.json(), disbResp.json()]);
  const c = Array.isArray(cols)? cols.reduce((s:number,r:any)=> s + Number(r.transAmount||0), 0) : 0;
  const d = Array.isArray(disb)? disb.reduce((s:number,r:any)=> s + Number(r.disbursedAmount||r.transAmount||0), 0) : 0;
  return { c, d };
}

async function main() {
  const totalsPath = 'per-branch_2025-07-27_to_2025-08-13.csv';
  const dailyPath = 'per-branch-daily-mismatches_2025-07-27_to_2025-08-13.csv';
  if (!fs.existsSync(totalsPath) || !fs.existsSync(dailyPath) || !fs.existsSync('findings-report.html')) {
    console.error('Missing inputs. Ensure findings-report.html and both CSVs exist.');
    process.exit(1);
  }
  const totals = readTotalsCSV(totalsPath).filter(t=>isFinite(t.pctCol) && t.ec>0).sort((a,b)=> b.pctCol - a.pctCol).slice(0,10);
  const daily = readDailyCSV(dailyPath);

  // Pick top dates by frequency
  const dateCount: Record<string, number> = {};
  for (const r of daily) dateCount[r.date] = (dateCount[r.date]||0)+1;
  const topDates = Object.entries(dateCount).sort((a,b)=> b[1]-a[1]).slice(0,6).map(([d])=>d);

  const rows: Array<{ branch: string; date: string; ic: number; ec: number; id: number; ed: number }>=[];
  for (const t of totals) {
    for (const date of topDates) {
      const [i,e] = await Promise.all([ getInternalTotals(t.branch, date), getExternalTotals(t.branch, date) ]);
      rows.push({ branch: t.branch, date, ic: i?.c ?? 0, ec: e?.c ?? 0, id: i?.d ?? 0, ed: e?.d ?? 0 });
      await delay(120);
    }
  }

  // Build section HTML
  const section = `\n<section class="card">\n<h2>Spot-check verification (Top 10 branches × key dates)</h2>\n<table><thead><tr><th>Branch</th><th>Date</th><th>Int. Coll</th><th>Ext. Coll</th><th>Δ Coll</th><th>Int. Disb</th><th>Ext. Disb</th><th>Δ Disb</th></tr></thead><tbody>\n${rows.map(r=>`<tr><td>${r.branch}</td><td>${r.date}</td><td>${r.ic.toLocaleString()}</td><td>${r.ec.toLocaleString()}</td><td>${(r.ic-r.ec).toLocaleString()}</td><td>${r.id.toLocaleString()}</td><td>${r.ed.toLocaleString()}</td><td>${(r.id-r.ed).toLocaleString()}</td></tr>`).join('\n')}\n</tbody></table>\n<small class="muted">Data pulled directly from production endpoints at ${new Date().toISOString()}</small>\n</section>\n`;

  const html = fs.readFileSync('findings-report.html','utf8');
  const out = html.replace('</body>', section + '\n</body>');
  fs.writeFileSync('findings-report.html', out);
  console.log('Appended spot-check section to findings-report.html');
}

main();




