#!/usr/bin/env tsx
import fs from 'fs';

type BranchTotals = {
  branch: string;
  ic: number;
  ec: number;
  pctCol: number; // percentage 0..100, Infinity if external 0 and internal>0
  id: number;
  ed: number;
  pctDisb: number;
};

type DailyRow = {
  branch: string;
  date: string; // ISO
  ic: number;
  ec: number;
  pctCol: number; // percent 0..100
  id: number;
  ed: number;
  pctDisb: number; // percent 0..100
};

function parseNumber(n: string): number {
  if (!n) return 0;
  const cleaned = n.replace(/,/g, '').replace(/%/g, '').trim();
  if (cleaned.toLowerCase() === 'infinity') return Number.POSITIVE_INFINITY;
  const val = Number(cleaned);
  return Number.isFinite(val) ? val : 0;
}

function readTotalsCSV(path: string): BranchTotals[] {
  const txt = fs.readFileSync(path, 'utf8').trim().split(/\r?\n/);
  const header = txt.shift();
  if (!header) return [];
  return txt.map((line) => line.split(',')).filter((c) => c.length >= 9).map((c) => ({
    branch: c[0],
    ic: parseNumber(c[1]),
    ec: parseNumber(c[2]),
    pctCol: parseNumber(c[4]),
    id: parseNumber(c[5]),
    ed: parseNumber(c[6]),
    pctDisb: parseNumber(c[8]),
  }));
}

function readDailyCSV(path: string): DailyRow[] {
  const txt = fs.readFileSync(path, 'utf8').trim().split(/\r?\n/);
  const header = txt.shift();
  if (!header) return [];
  return txt.map((l) => l.split(',')).filter((c) => c.length >= 10 && c[0] !== 'ERROR').map((c) => ({
    branch: c[0],
    date: c[1],
    ic: parseNumber(c[2]),
    ec: parseNumber(c[3]),
    pctCol: parseNumber(c[5]),
    id: parseNumber(c[6]),
    ed: parseNumber(c[7]),
    pctDisb: parseNumber(c[9]),
  }));
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function buildHtml(params: {
  dateRange: string;
  totals: BranchTotals[];
  daily: DailyRow[];
}): string {
  const { dateRange, totals, daily } = params;
  // Compute top branches by collections pct gap
  const topBranches = [...totals]
    .filter((t) => Number.isFinite(t.pctCol) && t.ec > 0)
    .sort((a, b) => b.pctCol - a.pctCol)
    .slice(0, 15);

  // Compute top dates by mismatch frequency
  const byDateCount: Record<string, number> = {};
  for (const r of daily) {
    const off = r.ec > 0 && r.pctCol > 3; // >3% collections gap
    const offD = r.ed > 0 && r.pctDisb > 3;
    if (off || offD) byDateCount[r.date] = (byDateCount[r.date] || 0) + 1;
  }
  const topDates = Object.entries(byDateCount)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 15);

  // Build unique branch list for filter
  const branches = Array.from(new Set(daily.map((d) => d.branch))).sort();

  const dataScript = `\n<script>\nconst TOTALS = ${JSON.stringify(totals)};\nconst DAILY = ${JSON.stringify(
    daily
  )};\n</script>\n`;

  const style = `\n<style>\nbody{font-family:Inter,system-ui,Arial,sans-serif;margin:24px;color:#111}h1{margin:0 0 8px}h2{margin:24px 0 8px}small{color:#666}table{border-collapse:collapse;width:100%;margin:8px 0 16px}th,td{border:1px solid #e5e7eb;padding:8px 10px;text-align:left}th{background:#f9fafb}tr:nth-child(even){background:#fafafa}.pill{display:inline-block;padding:2px 8px;border-radius:9999px;background:#eef2ff;color:#3730a3;font-size:12px}.muted{color:#6b7280}.row{display:flex;gap:16px;flex-wrap:wrap}.card{border:1px solid #e5e7eb;border-radius:10px;padding:12px;flex:1;min-width:280px}.ok{color:#065f46}.bad{color:#991b1b}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:12px}.search{padding:8px 10px;border:1px solid #e5e7eb;border-radius:8px;width:280px}.controls{display:flex;gap:12px;flex-wrap:wrap;align-items:flex-end}.controls .field{display:flex;flex-direction:column;gap:4px}\n</style>\n`;

  const topBranchesRows = topBranches
    .map(
      (t, i) =>
        `<tr><td>${i + 1}</td><td>${escapeHtml(t.branch)}</td><td>${t.ic.toLocaleString()}</td><td>${t.ec.toLocaleString()}</td><td>${t.pctCol.toFixed(2)}%</td></tr>`
    )
    .join('');

  const topDatesRows = topDates
    .map(([d, c]) => `<tr><td>${d}</td><td>${c}</td></tr>`) // date and count
    .join('');

  const html = `<!doctype html><html><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width, initial-scale=1"/><title>Data Integrity Findings (${escapeHtml(
    dateRange
  )})</title>${style}</head><body>
  <h1>Data Integrity Findings</h1>
  <small>Date range: ${escapeHtml(dateRange)}</small>

  <div class="row">
    <div class="card">
      <h2>Top Branches by Collections Gap</h2>
      <table><thead><tr><th>#</th><th>Branch</th><th>Internal Coll.</th><th>External Coll.</th><th>Gap %</th></tr></thead><tbody>
      ${topBranchesRows || '<tr><td colspan="5" class="muted">No data</td></tr>'}
      </tbody></table>
    </div>
    <div class="card">
      <h2>Dates with Most Mismatches</h2>
      <table><thead><tr><th>Date</th><th>Mismatch Count</th></tr></thead><tbody>
      ${topDatesRows || '<tr><td colspan="2" class="muted">No data</td></tr>'}
      </tbody></table>
    </div>
  </div>

  <div class="card">
    <h2>Per-branch Daily Mismatches</h2>
    <div class="controls">
      <div class="field">
        <label class="muted">Count</label>
        <div id="count" class="pill">0 rows</div>
      </div>
      <div class="field">
        <button id="dl">Download CSV</button>
      </div>
    </div>
    <table id="tbl"><thead><tr>
      <th>Branch</th><th>Date</th>
      <th>Int. Collections</th><th>Ext. Collections</th><th>Gap (Coll) %</th>
      <th>Int. Disb.</th><th>Ext. Disb.</th><th>Gap (Disb) %</th>
    </tr></thead><tbody></tbody></table>
  </div>

  ${dataScript}
  <script>
    function render() {
      const branchSel = document.getElementById('branch').value;
      const from = document.getElementById('from').value;
      const to = document.getElementById('to').value;
      const th = parseFloat(document.getElementById('th').value || '3');
      const showC = document.getElementById('showC').checked;
      const showD = document.getElementById('showD').checked;
      const tbody = document.querySelector('#tbl tbody');
      tbody.innerHTML = '';
      const reqExt = document.getElementById('reqExt').checked;
      let rows = DAILY.filter(r => {
        if (branchSel !== '__ALL__' && r.branch !== branchSel) return false;
        if (from && r.date < from) return false;
        if (to && r.date > to) return false;
        const coll = (r.pctCol>th) && (!reqExt || r.ec>0);
        const disb = (r.pctDisb>th) && (!reqExt || r.ed>0);
        return (showC && coll) || (showD && disb);
      });
      // Fallback: if nothing matches, show all rows for the branch/date window
      if (rows.length === 0) {
        rows = DAILY.filter(r => (branchSel === '__ALL__' || r.branch === branchSel) && (!from || r.date >= from) && (!to || r.date <= to));
      }
      rows.sort((a,b)=> a.branch.localeCompare(b.branch) || a.date.localeCompare(b.date));
      const frag = document.createDocumentFragment();
      if (rows.length === 0) {
        const tr = document.createElement('tr');
        tr.innerHTML = '<td colspan="8" class="muted">No rows match the current filters.</td>';
        frag.appendChild(tr);
      }
      for (const r of rows) {
        const tr = document.createElement('tr');
        const badC = (r.ec>0 && r.pctCol>th);
        const badD = (r.ed>0 && r.pctDisb>th);
        tr.innerHTML = 
          '<td>'+r.branch+'</td>'+
          '<td>'+r.date+'</td>'+
          '<td>'+Number(r.ic).toLocaleString()+'</td>'+
          '<td>'+Number(r.ec).toLocaleString()+'</td>'+
          '<td class="'+(badC?'bad':'ok')+'">'+(Number(r.pctCol).toFixed(2))+'%</td>'+
          '<td>'+Number(r.id).toLocaleString()+'</td>'+
          '<td>'+Number(r.ed).toLocaleString()+'</td>'+
          '<td class="'+(badD?'bad':'ok')+'">'+(Number(r.pctDisb).toFixed(2))+'%</td>';
        frag.appendChild(tr);
      }
      tbody.appendChild(frag);
      document.getElementById('count').textContent = rows.length + ' rows';
      return rows;
    }
    function downloadCSV(rows) {
      const header = ['branch','date','int_collections','ext_collections','gap_collections_pct','int_disb','ext_disb','gap_disb_pct'];
      const lines = [header.join(',')].concat(rows.map(r=>[
        r.branch, r.date, r.ic, r.ec, Number(r.pctCol).toFixed(2)+'%', r.id, r.ed, Number(r.pctDisb).toFixed(2)+'%'
      ].join(',')));
      const blob = new Blob([lines.join('\n')], {type:'text/csv'});
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = 'filtered-mismatches.csv'; a.click();
      URL.revokeObjectURL(url);
    }
    document.getElementById('branch').addEventListener('change', ()=>render());
    document.getElementById('from').addEventListener('change', ()=>render());
    document.getElementById('to').addEventListener('change', ()=>render());
    document.getElementById('th').addEventListener('change', ()=>render());
    document.getElementById('showC').addEventListener('change', ()=>render());
    document.getElementById('showD').addEventListener('change', ()=>render());
    document.getElementById('dl').addEventListener('click', ()=>{ const rows = render(); downloadCSV(rows); });
    document.getElementById('reqExt').addEventListener('change', ()=>render());
    document.getElementById('reset').addEventListener('click', ()=>{
      document.getElementById('branch').value='__ALL__';
      const allDates = Array.from(new Set(DAILY.map(r=>r.date))).sort();
      document.getElementById('from').value = allDates[0] || '';
      document.getElementById('to').value = allDates[allDates.length-1] || '';
      document.getElementById('th').value='0';
      document.getElementById('showC').checked=true;
      document.getElementById('showD').checked=true;
      document.getElementById('reqExt').checked=false;
      render();
    });
    // Initialize defaults: full date range and All branches
    (function initDefaults(){
      const allDates = Array.from(new Set(DAILY.map(r=>r.date))).sort();
      document.getElementById('branch').value='__ALL__';
      document.getElementById('from').value = allDates[0] || '';
      document.getElementById('to').value = allDates[allDates.length-1] || '';
      document.getElementById('th').value='0';
      document.getElementById('reqExt').checked=false;
      render();
    })();
  </script>
</body></html>`;

  return html;
}

function main() {
  const totalsPath = 'per-branch_2025-07-27_to_2025-08-13.csv';
  const dailyPath = 'per-branch-daily-mismatches_2025-07-27_to_2025-08-13.csv';
  if (!fs.existsSync(totalsPath) || !fs.existsSync(dailyPath)) {
    console.error('Required CSVs not found. Make sure the combined and daily mismatch CSVs exist.');
    process.exit(1);
  }
  const totals = readTotalsCSV(totalsPath);
  const daily = readDailyCSV(dailyPath);
  const html = buildHtml({ dateRange: '2025-07-27 to 2025-08-13', totals, daily });
  fs.writeFileSync('findings-report.html', html);
  console.log('Wrote findings-report.html');
}

main();


