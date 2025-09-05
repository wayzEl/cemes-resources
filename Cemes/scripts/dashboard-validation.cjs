const fs = require('fs');
const path = require('path');

// Cross-validate against dashboard rolling balance API
async function main() {
  const baseUrl = process.env.CEMES_BASE_URL || 'https://mybranch.cemesportal.com';
  const investorId = 33906;
  
  // Top outliers to validate
  const outliers = [
    { branch: 'SUBUKIA', entityUnit: 92, diff: -800575 },
    { branch: 'TALA', entityUnit: 39, diff: -500028.75 },
    { branch: 'KAPENGURIA', entityUnit: 103, diff: -203287.5 },
    { branch: 'NAMANGA', entityUnit: 102, diff: -177303 },
    { branch: 'LITEIN', entityUnit: 86, diff: -158287.5 }
  ];
  
  console.log('Cross-validating top outliers against dashboard rolling balance API:\n');
  
  for (const outlier of outliers) {
    try {
      console.log(`\n--- ${outlier.branch} (Entity ${outlier.entityUnit}) ---`);
      
      // Call rolling balance API for Aug 29 - Sep 1
      const url = `${baseUrl}/api/cashflow/rolling-balance?entityUnit=${outlier.entityUnit}&startDate=2025-08-29&endDate=2025-09-01&investorId=${investorId}`;
      console.log(`Calling: ${url}`);
      
      const response = await fetch(url);
      if (!response.ok) {
        console.log(`❌ API Error: ${response.status} ${response.statusText}`);
        continue;
      }
      
      const data = await response.json();
      
      if (data.success && data.dailyBalances) {
        console.log(`✅ Rolling Balance API Response:`);
        console.log(`Starting OB: ${data.startingOpeningBalance?.toLocaleString() || 'N/A'} (from ${data.effectiveDate || 'N/A'})`);
        
        // Show daily balances
        for (const day of data.dailyBalances) {
          const net = day.collections - day.disbursements - day.withdrawals - day.disbCharges - day.wdCharges;
          console.log(`${day.date}: OB=${day.openingBalance?.toLocaleString() || 'N/A'} | Net=${net.toLocaleString()} | CB=${day.closingBalance?.toLocaleString() || 'N/A'}`);
        }
        
        // Compare Sep 1 opening balance
        const sep1Day = data.dailyBalances.find(d => d.date === '2025-09-01');
        if (sep1Day) {
          console.log(`Dashboard Sep1 OB: ${sep1Day.openingBalance?.toLocaleString() || 'N/A'}`);
        }
      } else {
        console.log(`❌ API returned error or no data:`, data);
      }
      
      // Rate limit pause
      await new Promise(resolve => setTimeout(resolve, 200));
      
    } catch (e) {
      console.log(`❌ ${outlier.branch} failed: ${e.message}`);
    }
  }
}

main().catch(err => { console.error('Failed:', err.message); process.exit(1); });
