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
  return args as { csv?: string; out?: string; title?: string };
}

function buildHtml(title: string, header: string[], rows: string[][]) {
  const style = `
  <style>
    body{font-family:Inter,system-ui,Arial,sans-serif;margin:24px;color:#111}
    h1{margin:0 0 8px}
    small{color:#666}
    table{border-collapse:collapse;width:100%;margin:12px 0}
    th,td{border:1px solid #e5e7eb;padding:6px 8px;text-align:left;vertical-align:top}
    th{background:#f9fafb;position:sticky;top:0;z-index:1}
    tr:nth-child(even){background:#fafafa}
    .pill{display:inline-block;padding:2px 8px;border-radius:9999px;background:#eef2ff;color:#3730a3;font-size:12px}
    .wrap{white-space:pre-wrap;word-break:break-word}
    .container{max-height:75vh;overflow:auto;border:1px solid #e5e7eb;border-radius:8px}
  </style>`;

  const thead = `<tr>${header.map(h=>`<th class="wrap">${h}</th>`).join('')}</tr>`;
  const tbody = rows.map(r => `<tr>${r.map(c=>`<td class="wrap">${c}</td>`).join('')}</tr>`).join('\n');
  return `<!doctype html><html><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width, initial-scale=1"/>${style}<title>${title}</title></head><body>
    <h1>${title}</h1>
    <small>${new Date().toISOString()}</small>
    <div><span class="pill">${rows.length} rows</span></div>
    <div class="container">
      <table>
        <thead>${thead}</thead>
        <tbody>${tbody}</tbody>
      </table>
    </div>
  </body></html>`;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.csv) {
    console.error('Usage: csv-to-html --csv /absolute/path/to/file.csv [--out /path/out.html] [--title "Report"]');
    process.exit(1);
  }
  const csvPath = args.csv;
  const outPath = args.out || path.join(path.dirname(csvPath), path.basename(csvPath).replace(/\.csv$/i, '') + '.html');
  const title = args.title || path.basename(csvPath);

  const raw = fs.readFileSync(csvPath, 'utf8').trim().split(/\r?\n/);
  if (raw.length === 0) {
    console.error('CSV appears empty');
    process.exit(1);
  }
  const headerLine = raw.shift() as string;
  const header = headerLine.split(',');
  const rows = raw.map(line => line.split(','));
  const html = buildHtml(title, header, rows);
  fs.writeFileSync(outPath, html);
  console.log('Wrote', outPath);
}

main();




