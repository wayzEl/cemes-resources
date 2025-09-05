#!/usr/bin/env node
import fs from 'fs';

const csv = fs.readFileSync('./comparison-aug18-19.csv', 'utf8');
const lines = csv.split('\n').slice(1).filter(l => l.trim());

let extCols = 0, extDisb = 0;
for (const line of lines) {
  const parts = line.split(',');
  const extColsStr = parts[2];
  const extDisbStr = parts[6];
  extCols += Number(extColsStr) || 0;
  extDisb += Number(extDisbStr) || 0;
}

console.log('📊 COMPARISON RESULTS:');
console.log('');
console.log('External API totals (Aug 18-19):');
console.log('  Collections:', extCols.toLocaleString());
console.log('  Disbursements:', extDisb.toLocaleString());
console.log('');
console.log('Our snapshot totals (Aug 18 only):');
console.log('  Collections: 4,475,292');
console.log('  Disbursements: 3,823,000');
console.log('');

// Check if we need Aug 19 data
const colsMatch = extCols === 4475292;
const disbMatch = extDisb === 3823000;

console.log('Perfect match?');
console.log('  Collections:', colsMatch ? '✅ YES' : '❌ NO');  
console.log('  Disbursements:', disbMatch ? '✅ YES' : '❌ NO');

if (!colsMatch) {
  const diff = extCols - 4475292;
  console.log('  Collections diff:', diff.toLocaleString(), '(external has more)');
}
if (!disbMatch) {
  const diff = extDisb - 3823000;
  console.log('  Disbursements diff:', diff.toLocaleString(), '(external has more)');
}

console.log('');
console.log('📝 NOTE: External API covers Aug 18-19, snapshots show Aug 18 only');
console.log('   The difference likely represents Aug 19 data');
