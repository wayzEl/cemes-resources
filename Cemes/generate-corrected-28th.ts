import { promises as fs } from 'fs';

// Read the latest OB checker report to get computed vs expected values
async function main() {
  const reportPath = '/Users/lunani/Downloads/cemes live/Cemes/analysis-reports/ob-serial-check-2025-08-26_to_2025-08-27-20250828165950.csv';
  const originalCsvPath = '/Users/lunani/Downloads/28th-august-opening-balances-simple.csv';
  const correctedCsvPath = '/Users/lunani/Downloads/28th-august-opening-balances-CORRECTED.csv';
  
  console.log('📊 Generating corrected 28th CSV...');
  
  // Read the report data
  const reportContent = await fs.readFile(reportPath, 'utf8');
  const reportLines = reportContent.split('\n').filter(Boolean);
  
  // Parse computed values for branches with discrepancies
  const corrections = new Map<string, number>();
  for (let i = 1; i < reportLines.length; i++) {
    const [branch, ob25, net, computed, expected, shortfall] = reportLines[i].split(',');
    const diff = Number(shortfall);
    
    // Only correct branches with significant discrepancies (> 1000)
    if (Math.abs(diff) > 1000) {
      corrections.set(branch, Number(computed));
      console.log(`${branch}: ${expected} → ${computed} (Δ=${diff})`);
    }
  }
  
  // Read original 28th CSV
  const originalContent = await fs.readFile(originalCsvPath, 'utf8');
  const originalLines = originalContent.split('\n');
  
  // Generate corrected CSV
  const correctedLines = [];
  for (const line of originalLines) {
    if (!line.trim()) continue;
    const [branch, amount] = line.split(',');
    
    if (corrections.has(branch)) {
      const correctedAmount = corrections.get(branch)!;
      correctedLines.push(`${branch},${correctedAmount.toFixed(2)}`);
    } else {
      correctedLines.push(line);
    }
  }
  
  await fs.writeFile(correctedCsvPath, correctedLines.join('\n'));
  console.log(`✅ Corrected 28th CSV saved: ${correctedCsvPath}`);
  console.log(`📝 Applied ${corrections.size} corrections`);
}

main().catch(console.error);
