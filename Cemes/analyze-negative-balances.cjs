#!/usr/bin/env node

// Comprehensive analysis of negative closing balances
const https = require('https');

const BASE_URL = 'https://mybranch.cemesportal.com';

async function makeRequest(endpoint) {
  return new Promise((resolve, reject) => {
    const reqOptions = {
      hostname: 'mybranch.cemesportal.com',
      path: endpoint,
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        'Cookie': 'cemes-session=testinvestor'
      }
    };

    const req = https.request(reqOptions, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          resolve(JSON.parse(data));
        } catch (e) {
          resolve(data);
        }
      });
    });

    req.on('error', reject);
    req.end();
  });
}

async function analyzeNegativeBalances() {
  console.log('🔍 ANALYZING NEGATIVE CLOSING BALANCES\n');

  // Get all branches
  const branchesData = await makeRequest('/api/branches/cemes-branches');
  const branches = branchesData.branches || [];
  
  // Get opening balances
  const openingBalances = await makeRequest('/api/admin/opening-balances');
  
  // Get historical data for all branches
  const allHistorical = await makeRequest('/api/cashflow/historical?debug=true');
  
  console.log(`📊 Analyzing ${branches.length} branches...\n`);

  const negativeBalances = [];
  const positiveBalances = [];
  const missingOpeningBalances = [];
  
  // Sample some branches with different balance patterns
  const sampleBranches = ['BUNGOMA', 'NAKURU', 'KAJIADO', 'KWALE', 'KITALE', 'NYERI'];
  
  for (const branchName of sampleBranches) {
    try {
      // Get branch info
      const branch = branches.find(b => b.name === branchName);
      if (!branch) continue;

      // Get historical data
      const historical = await makeRequest(`/api/cashflow/historical?branch=${branchName}&debug=true`);
      const latestData = historical.data?.[historical.data.length - 1];
      
      // Get live KPIs
      const liveKPIs = await makeRequest(`/api/cashflow/live-kpis?branch=${branchName}`);
      
      // Get opening balance entry
      const openingBalance = openingBalances.find(ob => 
        ob.branchName === branchName && ob.entityUnit === branch.entityUnit
      );

      const analysis = {
        branchName,
        entityUnit: branch.entityUnit,
        adminOpeningBalance: openingBalance?.amount || 'NOT SET',
        adminEffectiveDate: openingBalance?.effectiveDate || 'N/A',
        currentOpeningBalance: latestData?.openingBalance || 0,
        currentClosingBalance: latestData?.closingBalance || 0,
        todaysNetCashFlow: liveKPIs?.netCashFlow || 0,
        collectionsToday: liveKPIs?.collectionsToday || 0,
        disbursementsToday: liveKPIs?.disbursementsToday || 0,
        withdrawalsToday: liveKPIs?.withdrawalsToday || 0,
        isNegative: (latestData?.closingBalance || 0) < 0
      };

      if (analysis.isNegative) {
        negativeBalances.push(analysis);
      } else {
        positiveBalances.push(analysis);
      }

      if (analysis.adminOpeningBalance === 'NOT SET') {
        missingOpeningBalances.push(branchName);
      }

      console.log(`\n🏢 ${branchName} (Entity ${branch.entityUnit}):`);
      console.log(`   Admin Opening Balance: ${analysis.adminOpeningBalance} KES (${analysis.adminEffectiveDate})`);
      console.log(`   Current Opening: ${analysis.currentOpeningBalance.toLocaleString()} KES`);
      console.log(`   Current Closing: ${analysis.currentClosingBalance.toLocaleString()} KES`);
      console.log(`   Today's Operations: +${analysis.collectionsToday.toLocaleString()} -${analysis.disbursementsToday.toLocaleString()} -${analysis.withdrawalsToday.toLocaleString()} = ${analysis.todaysNetCashFlow.toLocaleString()}`);
      
      if (analysis.isNegative) {
        const deficit = Math.abs(analysis.currentClosingBalance);
        console.log(`   ❌ NEGATIVE BALANCE: ${deficit.toLocaleString()} KES deficit`);
        
        if (analysis.adminOpeningBalance === 'NOT SET') {
          console.log(`   🚨 ROOT CAUSE: No admin opening balance set`);
        } else if (typeof analysis.adminOpeningBalance === 'number') {
          const actualDeficit = deficit - analysis.adminOpeningBalance;
          if (actualDeficit > 0) {
            console.log(`   📉 Operational deficit: ${actualDeficit.toLocaleString()} KES beyond opening balance`);
          } else {
            console.log(`   🔧 Issue: Admin balance not being used in calculations`);
          }
        }
      } else {
        console.log(`   ✅ POSITIVE BALANCE: ${analysis.currentClosingBalance.toLocaleString()} KES`);
      }

    } catch (error) {
      console.log(`   ❌ Error analyzing ${branchName}: ${error.message}`);
    }
  }

  console.log(`\n\n📈 SUMMARY:`);
  console.log(`   Negative Balances: ${negativeBalances.length} branches`);
  console.log(`   Positive Balances: ${positiveBalances.length} branches`);
  console.log(`   Missing Opening Balances: ${missingOpeningBalances.length} branches`);

  if (negativeBalances.length > 0) {
    console.log(`\n🚨 BRANCHES WITH NEGATIVE BALANCES:`);
    negativeBalances.forEach(branch => {
      const deficit = Math.abs(branch.currentClosingBalance);
      console.log(`   ${branch.branchName}: -${deficit.toLocaleString()} KES (Admin: ${branch.adminOpeningBalance})`);
    });
  }

  if (missingOpeningBalances.length > 0) {
    console.log(`\n⚠️  BRANCHES WITHOUT ADMIN OPENING BALANCES:`);
    missingOpeningBalances.forEach(branchName => {
      console.log(`   ${branchName}`);
    });
  }

  console.log(`\n💡 RECOMMENDATIONS:`);
  console.log(`   1. Set proper opening balances for branches showing 'NOT SET'`);
  console.log(`   2. Review branches with large operational deficits`);
  console.log(`   3. Consider recalculating historical snapshots after setting opening balances`);
}

// Run the analysis
analyzeNegativeBalances().catch(console.error);










