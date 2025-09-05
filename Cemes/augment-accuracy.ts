#!/usr/bin/env tsx
import fs from 'fs';
import path from 'path';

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
  return args as { input: string; out?: string };
}

function clamp01(x: number) { return Math.max(0, Math.min(1, x)); }

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.input) {
    console.error('Usage: augment-accuracy --input per-branch_YYYY-MM-DD_to_YYYY-MM-DD.csv [--out out.csv]');
    process.exit(1);
  }
  const inputPath = args.input;
  const outPath = args.out || path.join(path.dirname(inputPath), path.basename(inputPath).replace(/\.csv$/i, '').replace(/^per-branch_/, 'per-branch-accuracy_') + '.csv');

  const raw = fs.readFileSync(inputPath, 'utf8').trim().split(/\r?\n/);
  if (!raw.length) {
    console.error('Input CSV empty');
    process.exit(1);
  }
  const header = raw.shift() as string;
  const cols = header.split(',');
  const idx = {
    branch: cols.indexOf('branch'),
    ic: cols.indexOf('internal_collections'),
    ec: cols.indexOf('external_collections'),
    dc: cols.indexOf('diff_collections'),
    pc: cols.indexOf('pct_collections'),
    id: cols.indexOf('internal_disbursements'),
    ed: cols.indexOf('external_disbursements'),
    dd: cols.indexOf('diff_disbursements'),
    pd: cols.indexOf('pct_disbursements'),
  };
  const outHeader = [
    ...cols,
    'accuracy_collections_pct',
    'accuracy_disbursements_pct',
    'overall_accuracy_weighted_pct'
  ];
  const outLines: string[] = [outHeader.join(',')];

  for (const line of raw) {
    const c = line.split(',');
    if (c.length < cols.length) continue;
    const branch = c[idx.branch];
    const ic = Number(c[idx.ic] || 0);
    const ec = Number(c[idx.ec] || 0);
    const dc = Number(c[idx.dc] || 0);
    const pc = Number(c[idx.pc] || 0); // percent error
    const id = Number(c[idx.id] || 0);
    const ed = Number(c[idx.ed] || 0);
    const dd = Number(c[idx.dd] || 0);
    const pd = Number(c[idx.pd] || 0); // percent error

    const accC = 100 * clamp01(1 - pc / 100);
    const accD = 100 * clamp01(1 - pd / 100);
    const sumExt = Math.max(0, ec) + Math.max(0, ed);
    const sumAbsDiff = Math.abs(dc) + Math.abs(dd);
    const overall = sumExt > 0 ? 100 * clamp01(1 - (sumAbsDiff / sumExt)) : 100;

    outLines.push([
      ...c,
      accC.toFixed(2),
      accD.toFixed(2),
      overall.toFixed(2)
    ].join(','));
  }

  fs.writeFileSync(outPath, outLines.join('\n'));
  console.log('Wrote', outPath);
}

main();




