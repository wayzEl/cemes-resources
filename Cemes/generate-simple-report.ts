#!/usr/bin/env tsx
import fs from 'fs';

function parseCSV(path: string) {
  const txt = fs.readFileSync(path, 'utf8').trim().split(/\r?\n/);
  const header = txt.shift();
  return { header, rows: txt };
}

function buildHtml(dailyPath: string, totalsPath: string) {
  const daily = parseCSV(dailyPath);
  const totals = parseCSV(totalsPath);
  const style = `
  <style>
    body{font-family:Inter,system-ui,Arial,sans-serif;margin:24px;color:#111}
    h1{margin:0 0 8px}
    small{color:#666}
    table{border-collapse:collapse;width:100%;margin:12px 0}
    th,td{border:1px solid #e5e7eb;padding:8px 10px;text-align:left}
    th{background:#f9fafb}
    tr:nth-child(even){background:#fafafa}
    .pill{display:inline-block;padding:2px 8px;border-radius:9999px;background:#eef2ff;color:#3730a3;font-size:12px}
  </style>`;

  const totalsTable = `
  <h2>Per-branch totals (27 Jul–13 Aug)</h2>
  <div><span class="pill">${totals.rows.length} branches</span></div>
  <table>
    <thead><tr>${(totals.header||'').split(',').map(c=>`<th>${c}</th>`).join('')}</tr></thead>
    <tbody>
      ${totals.rows.map(r=>`<tr>${r.split(',').map(c=>`<td>${c}</td>`).join('')}</tr>`).join('\n')}
    </tbody>
  </table>`;

  const dailyTable = `
  <h2>Per-branch daily mismatches (all rows)</h2>
  <div><span class="pill">${daily.rows.length} rows</span></div>
  <table>
    <thead><tr>${(daily.header||'').split(',').map(c=>`<th>${c}</th>`).join('')}</tr></thead>
    <tbody>
      ${daily.rows.map(r=>`<tr>${r.split(',').map(c=>`<td>${c}</td>`).join('')}</tr>`).join('\n')}
    </tbody>
  </table>`;

  return `<!doctype html><html><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width, initial-scale=1"/>${style}</head><body>
  <h1>Data Integrity Findings (simple)</h1>
  <small>Generated at ${new Date().toISOString()}</small>
  ${totalsTable}
  ${dailyTable}
  </body></html>`;
}

function main() {
  const dailyPath = 'per-branch-daily-mismatches_2025-07-27_to_2025-08-13.csv';
  const totalsPath = 'per-branch_2025-07-27_to_2025-08-13.csv';
  if (!fs.existsSync(dailyPath) || !fs.existsSync(totalsPath)) {
    console.error('Missing CSVs.');
    process.exit(1);
  }
  const html = buildHtml(dailyPath, totalsPath);
  fs.writeFileSync('findings-report-simple.html', html);
  console.log('Wrote findings-report-simple.html');
}

main();




