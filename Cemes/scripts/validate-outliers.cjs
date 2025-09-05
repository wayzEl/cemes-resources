const fs = require('fs');
const path = require('path');

// Validate entity units and check for Excel staleness for top outliers
async function main() {
  const reportPath = path.join(process.cwd(), 'Cemes', 'analysis-reports', 'sep1-opening-balance-comparison-20250901101230.csv');
  const ob29Path = path.join(process.cwd(), 'Cemes', 'analysis-reports', '29th-august-opening-balance-comparison-20250829092811.csv');
  
  if (!fs.existsSync(reportPath)) throw new Error(`Report not found: ${reportPath}`);
  if (!fs.existsSync(ob29Path)) throw new Error(`OB29 file not found: ${ob29Path}`);
  
  // Read the latest Sep 1 report
  const reportLines = fs.readFileSync(reportPath, 'utf8').trim().split('\n');
  const reportHeader = reportLines[0].split(',');
  const branchIdx = reportHeader.indexOf('BRANCH');
  const expected29Idx = reportHeader.indexOf('EXPECTED_29TH');
  const expectedSep1Idx = reportHeader.indexOf('EXPECTED_SEP1');
  const diffIdx = reportHeader.indexOf('DIFFERENCE');
  
  console.log('CSV Header:', reportHeader);
  console.log('Column indices:', { branchIdx, expected29Idx, expectedSep1Idx, diffIdx });
  
  const results = [];
  for (let i = 1; i < reportLines.length; i++) {
    const row = reportLines[i].split(',');
    const branch = row[branchIdx]?.trim();
    const expected29 = parseFloat(row[expected29Idx]) || 0;
    const expectedSep1 = parseFloat(row[expectedSep1Idx]) || 0;
    const diff = parseFloat(row[diffIdx]) || 0;
    if (branch) {
      results.push({ branch, expected29, expectedSep1, diff });
    }
  }
  
  // Get top 10 mismatches by absolute difference
  const topMismatches = results
    .filter(r => Math.abs(r.diff) > 0.01)
    .sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff))
    .slice(0, 10);
  
  console.log('Top 10 Mismatches Analysis:\n');
  
  // Fetch official branches API
  const baseUrl = process.env.CEMES_BASE_URL || 'https://mybranch.cemesportal.com';
  let officialBranches = [];
  try {
    const response = await fetch(`${baseUrl}/api/branches/cemes-branches`);
    const data = await response.json();
    if (data.success && data.branches) {
      officialBranches = data.branches;
    }
  } catch (e) {
    console.warn('Failed to fetch official branches API:', e.message);
  }
  
  // Create mapping for lookup
  const officialMap = new Map();
  for (const b of officialBranches) {
    officialMap.set(b.name.trim().toUpperCase(), b.entityUnit);
  }
  
  console.log('Branch | Expected Sep1=Aug29 | Official EntityUnit | Difference');
  console.log('-------|-------------------|-------------------|----------');
  
  for (const r of topMismatches) {
    const isStale = Math.abs(r.expectedSep1 - r.expected29) < 0.01 ? 'YES' : 'NO';
    const officialUnit = officialMap.get(r.branch.trim().toUpperCase()) || 'NOT_FOUND';
    console.log(`${r.branch.padEnd(7)} | ${isStale.padEnd(17)} | ${String(officialUnit).padEnd(17)} | ${r.diff.toLocaleString()}`);
  }
  
  // Check for branches missing from official API
  const missingBranches = topMismatches.filter(r => !officialMap.has(r.branch.trim().toUpperCase()));
  if (missingBranches.length > 0) {
    console.log('\n⚠️  Branches missing from official API:');
    for (const b of missingBranches) {
      console.log(`- ${b.branch}: Expected Sep1=${b.expectedSep1.toLocaleString()}, Aug29=${b.expected29.toLocaleString()}`);
    }
  }
  
  // Check for stale Excel values (Sep1 OB = Aug29 OB)
  const staleBranches = topMismatches.filter(r => Math.abs(r.expectedSep1 - r.expected29) < 0.01);
  if (staleBranches.length > 0) {
    console.log('\n📅 Branches with stale Excel Sep1 OB (equals Aug29 OB):');
    for (const b of staleBranches) {
      console.log(`- ${b.branch}: Sep1=${b.expectedSep1.toLocaleString()} = Aug29=${b.expected29.toLocaleString()}`);
    }
  }
}

main().catch(err => { console.error('Failed:', err.message); process.exit(1); });
