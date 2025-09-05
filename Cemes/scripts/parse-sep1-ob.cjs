#!/usr/bin/env node
/**
 * Parse an Excel file of opening balances into a standardized CSV: BRANCH,AMOUNT
 * Usage:
 *   node Cemes/scripts/parse-sep1-ob.cjs "/Users/lunani/Downloads/1st September Opening Balances.xlsx" Cemes/analysis-reports/sep1-opening-balances.csv
 */
const fs = require('fs');
const path = require('path');
const XLSX = require('xlsx');

function normalizeName(s) {
  return String(s || '')
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .replace(/[^A-Z0-9 ]/g, '')
    .trim();
}

function parseNumber(v) {
  if (v == null) return 0;
  const raw = String(v).replace(/[,\s]/g, '');
  const num = Number(raw);
  return Number.isFinite(num) ? num : 0;
}

function findColumns(rows) {
  if (!rows.length) throw new Error('No rows found in sheet');
  const headers = Object.keys(rows[0] || {});
  let branchKey = null;
  let amountKey = null;

  const isBranch = (h) => /\bbranch\b|branch\s*name|location|office/i.test(h);
  const isAmount = (h) => /amount|opening\s*balance|opening\s*bal|ob\b/i.test(h);

  for (const h of headers) {
    const H = String(h).trim();
    if (!branchKey && isBranch(H)) branchKey = h;
    if (!amountKey && isAmount(H)) amountKey = h;
  }

  // fallback: try best-guess
  if (!branchKey) {
    branchKey = headers.find(h => /name|branch|office|location/i.test(h));
  }
  if (!amountKey) {
    amountKey = headers.find(h => /amount|bal/i.test(h));
  }

  if (!branchKey || !amountKey) {
    throw new Error(`Unable to detect columns. Headers: ${headers.join(', ')}`);
  }
  return { branchKey, amountKey };
}

async function main() {
  const [,, inputPath, outPathArg] = process.argv;
  if (!inputPath) {
    console.error('Usage: node Cemes/scripts/parse-sep1-ob.cjs <excel_path> [out_csv_path]');
    process.exit(2);
  }
  const outPath = outPathArg || path.join(process.cwd(), 'Cemes', 'analysis-reports', 'sep1-opening-balances.csv');

  if (!fs.existsSync(inputPath)) {
    console.error(`Input file not found: ${inputPath}`);
    process.exit(2);
  }

  const wb = XLSX.readFile(inputPath);
  const sheetName = wb.SheetNames[0];
  if (!sheetName) throw new Error('Workbook has no sheets');
  const ws = wb.Sheets[sheetName];
  const rows = XLSX.utils.sheet_to_json(ws, { defval: '' });

  const { branchKey, amountKey } = findColumns(rows);

  const lines = ['BRANCH,AMOUNT'];
  for (const r of rows) {
    const b = normalizeName(r[branchKey]);
    const amt = parseNumber(r[amountKey]);
    if (!b) continue; // skip empty rows
    lines.push(`${b},${amt}`);
  }

  const outDir = path.dirname(outPath);
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(outPath, lines.join('\n'));
  console.log(`Wrote ${lines.length - 1} rows -> ${outPath}`);
}

main().catch(err => {
  console.error('Failed:', err.message);
  process.exit(1);
});
