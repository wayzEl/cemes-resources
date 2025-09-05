#!/usr/bin/env node

/**
 * Comprehensive Historical Endpoint Validation Tool
 * Tests the /api/cashflow/historical endpoint for data integrity issues
 */

// Configuration
const BASE_URL = process.env.BASE_URL || 'https://mybranch.cemesportal.com';
const TEST_BRANCHES = ['MAKINDU', 'KAJIADO', 'HOMABAY', 'KWALE', 'KASARANI'];

async function testHistoricalEndpoint() {
  console.log('🔍 COMPREHENSIVE HISTORICAL ENDPOINT VALIDATION');
  console.log('='.repeat(60));
  console.log(`Base URL: ${BASE_URL}`);
  console.log(`Testing branches: ${TEST_BRANCHES.join(', ')}\n`);

  const results = {
    overall: { passed: 0, failed: 0, warnings: 0 },
    branches: {},
    issues: []
  };

  // Test 1: All Branches View
  console.log('📊 Testing All Branches Historical Data...');
  try {
    const response = await fetch(`${BASE_URL}/api/cashflow/historical`);
    
    if (!response.ok) {
      console.log(`❌ HTTP Error: ${response.status} ${response.statusText}`);
      results.issues.push(`All branches endpoint failed: ${response.status}`);
      results.overall.failed++;
    } else {
      const data = await response.json();
      console.log(`✅ All branches returned ${data.length} data points`);
      
      if (data.length === 0) {
        console.log('⚠️  No historical data found');
        results.overall.warnings++;
        results.issues.push('No historical data available');
      } else {
        await validateDataSeries('ALL_BRANCHES', data, results);
      }
      results.overall.passed++;
    }
  } catch (error) {
    console.log(`❌ Error testing all branches: ${error.message}`);
    results.issues.push(`All branches error: ${error.message}`);
    results.overall.failed++;
  }

  console.log('\n' + '─'.repeat(40) + '\n');

  // Test 2: Individual Branch Tests
  for (const branch of TEST_BRANCHES) {
    console.log(`🏢 Testing ${branch} Branch...`);
    results.branches[branch] = { passed: 0, failed: 0, warnings: 0, issues: [] };

    try {
      const response = await fetch(`${BASE_URL}/api/cashflow/historical?branch=${branch}`);
      
      if (!response.ok) {
        console.log(`❌ ${branch} HTTP Error: ${response.status}`);
        results.branches[branch].failed++;
        results.branches[branch].issues.push(`HTTP ${response.status}`);
        continue;
      }

      const data = await response.json();
      console.log(`   📈 Retrieved ${data.length} data points for ${branch}`);
      
      if (data.length === 0) {
        console.log(`   ⚠️  No data for ${branch}`);
        results.branches[branch].warnings++;
        results.branches[branch].issues.push('No historical data');
        continue;
      }

      await validateDataSeries(branch, data, results);
      results.branches[branch].passed++;

    } catch (error) {
      console.log(`   ❌ Error testing ${branch}: ${error.message}`);
      results.branches[branch].failed++;
      results.branches[branch].issues.push(error.message);
    }

    console.log(''); // Empty line between branches
  }

  // Test 3: Consistency Check Between All Branches and Individual Branches
  console.log('🔄 Testing Data Consistency...');
  await testDataConsistency(results);

  // Final Results
  console.log('\n' + '='.repeat(60));
  console.log('📋 FINAL VALIDATION RESULTS');
  console.log('='.repeat(60));
  
  console.log(`Overall: ✅ ${results.overall.passed} | ❌ ${results.overall.failed} | ⚠️  ${results.overall.warnings}`);
  
  for (const [branch, branchResults] of Object.entries(results.branches)) {
    console.log(`${branch}: ✅ ${branchResults.passed} | ❌ ${branchResults.failed} | ⚠️  ${branchResults.warnings}`);
    if (branchResults.issues.length > 0) {
      console.log(`   Issues: ${branchResults.issues.join(', ')}`);
    }
  }

  if (results.issues.length > 0) {
    console.log('\n🚨 CRITICAL ISSUES FOUND:');
    results.issues.forEach((issue, i) => console.log(`${i + 1}. ${issue}`));
  }

  return results;
}

async function validateDataSeries(branchName, data, results) {
  console.log(`   🧮 Validating ${branchName} data series...`);
  
  // Sort data by date for proper validation
  const sortedData = data.sort((a, b) => new Date(a.date) - new Date(b.date));
  
  let cascadeValid = true;
  let balanceAnomalities = [];
  let calculationErrors = [];
  
  for (let i = 0; i < sortedData.length; i++) {
    const entry = sortedData[i];
    
    // Validate required fields
    if (typeof entry.collections !== 'number' || 
        typeof entry.disbursements !== 'number' ||
        typeof entry.closingBalance !== 'number') {
      calculationErrors.push(`${entry.date}: Missing or invalid numeric fields`);
    }
    
    // Validate balance calculation
    const expectedNetCashFlow = (entry.collections || 0) - (entry.disbursements || 0) - (entry.withdrawals || 0) - (entry.transactionCharges || 0);
    const actualNetCashFlow = entry.netCashFlow || 0;
    
    if (Math.abs(expectedNetCashFlow - actualNetCashFlow) > 0.01) {
      calculationErrors.push(`${entry.date}: Net cash flow mismatch (expected: ${expectedNetCashFlow}, actual: ${actualNetCashFlow})`);
    }
    
    // Validate opening + net = closing
    const expectedClosingBalance = (entry.openingBalance || 0) + (entry.netCashFlow || 0);
    const actualClosingBalance = entry.closingBalance || 0;
    
    if (Math.abs(expectedClosingBalance - actualClosingBalance) > 0.01) {
      calculationErrors.push(`${entry.date}: Closing balance mismatch (opening: ${entry.openingBalance}, net: ${entry.netCashFlow}, expected closing: ${expectedClosingBalance}, actual: ${actualClosingBalance})`);
    }
    
    // Check cascade logic (today's opening = yesterday's closing)
    if (i > 0) {
      const previousEntry = sortedData[i - 1];
      const currentOpening = entry.openingBalance || 0;
      const previousClosing = previousEntry.closingBalance || 0;
      
      if (Math.abs(currentOpening - previousClosing) > 0.01) {
        console.log(`   ⚠️  Cascade issue ${entry.date}: opening=${currentOpening}, prev_closing=${previousClosing}, diff=${Math.abs(currentOpening - previousClosing)}`);
        cascadeValid = false;
        balanceAnomalities.push(`${entry.date}: Opening balance (${currentOpening}) ≠ previous closing (${previousClosing})`);
      }
    }
    
    // Check for impossible values
    if (entry.collections < 0 || entry.disbursements < 0 || entry.withdrawals < 0) {
      balanceAnomalities.push(`${entry.date}: Negative transaction amounts found`);
    }
    
    if (Math.abs(entry.closingBalance) > 10000000) { // > 10M KES
      balanceAnomalities.push(`${entry.date}: Extremely high closing balance (${entry.closingBalance})`);
    }
  }
  
  // Report findings
  if (cascadeValid) {
    console.log(`   ✅ Balance cascading is correct`);
  } else {
    console.log(`   ❌ Balance cascading has ${balanceAnomalities.length} issues`);
    results.overall.failed++;
    if (results.branches[branchName]) {
      results.branches[branchName].failed++;
      results.branches[branchName].issues.push(`${balanceAnomalities.length} cascade issues`);
    }
  }
  
  if (calculationErrors.length === 0) {
    console.log(`   ✅ All calculations are correct`);
  } else {
    console.log(`   ❌ Found ${calculationErrors.length} calculation errors`);
    results.overall.failed++;
    if (results.branches[branchName]) {
      results.branches[branchName].failed++;
      results.branches[branchName].issues.push(`${calculationErrors.length} calculation errors`);
    }
  }
  
  // Store detailed issues
  [...balanceAnomalities, ...calculationErrors].forEach(issue => {
    results.issues.push(`${branchName}: ${issue}`);
  });
}

async function testDataConsistency(results) {
  console.log('   🔄 Testing consistency between all branches and individual branch data...');
  
  try {
    // Get all branches data
    const allBranchesResponse = await fetch(`${BASE_URL}/api/cashflow/historical`);
    if (!allBranchesResponse.ok) {
      console.log('   ❌ Cannot test consistency - all branches endpoint failed');
      return;
    }
    
    const allBranchesData = await allBranchesResponse.json();
    if (allBranchesData.length === 0) {
      console.log('   ⚠️  No all branches data to compare');
      return;
    }
    
    // Get individual branch data and compare totals for each date
    const dateMap = new Map();
    allBranchesData.forEach(entry => {
      dateMap.set(entry.date, entry);
    });
    
    for (const date of dateMap.keys()) {
      const allBranchEntry = dateMap.get(date);
      let individualTotals = {
        collections: 0,
        disbursements: 0,
        withdrawals: 0,
        transactionCharges: 0
      };
      
      // Sum up individual branch data for this date
      for (const branch of TEST_BRANCHES) {
        try {
          const branchResponse = await fetch(`${BASE_URL}/api/cashflow/historical?branch=${branch}`);
          if (branchResponse.ok) {
            const branchData = await branchResponse.json();
            const branchEntry = branchData.find(e => e.date === date);
            if (branchEntry) {
              individualTotals.collections += branchEntry.collections || 0;
              individualTotals.disbursements += branchEntry.disbursements || 0;
              individualTotals.withdrawals += branchEntry.withdrawals || 0;
              individualTotals.transactionCharges += branchEntry.transactionCharges || 0;
            }
          }
        } catch (e) {
          console.log(`   ⚠️  Could not get ${branch} data for consistency check`);
        }
      }
      
      // Compare totals (allowing for small floating point differences)
      const collectionsMatch = Math.abs((allBranchEntry.collections || 0) - individualTotals.collections) < 1;
      const disbursementsMatch = Math.abs((allBranchEntry.disbursements || 0) - individualTotals.disbursements) < 1;
      
      if (!collectionsMatch || !disbursementsMatch) {
        console.log(`   ❌ Inconsistency on ${date}:`);
        console.log(`      All branches collections: ${allBranchEntry.collections}, sum of individuals: ${individualTotals.collections}`);
        console.log(`      All branches disbursements: ${allBranchEntry.disbursements}, sum of individuals: ${individualTotals.disbursements}`);
        results.issues.push(`Data inconsistency on ${date} between aggregated and individual branch totals`);
        results.overall.failed++;
      }
    }
    
    console.log('   ✅ Consistency check completed');
    
  } catch (error) {
    console.log(`   ❌ Consistency check failed: ${error.message}`);
    results.issues.push(`Consistency check error: ${error.message}`);
    results.overall.failed++;
  }
}

// Debug mode - show actual data samples
async function debugDataSample() {
  console.log('\n🔍 DEBUG: Sample Data Analysis');
  console.log('─'.repeat(40));
  
  try {
    const response = await fetch(`${BASE_URL}/api/cashflow/historical?branch=MAKINDU&debug=true`);
    if (response.ok) {
      const data = await response.json();
      if (data.data && data.data.length > 0) {
        console.log('📊 Sample MAKINDU data:');
        console.log(JSON.stringify(data.data.slice(-3), null, 2)); // Last 3 entries
        
        if (data.debug) {
          console.log('🐛 Debug info:', data.debug);
        }
      } else if (Array.isArray(data) && data.length > 0) {
        console.log('📊 Sample MAKINDU data:');
        console.log(JSON.stringify(data.slice(-3), null, 2)); // Last 3 entries
      }
    }
  } catch (error) {
    console.log(`Debug sample failed: ${error.message}`);
  }
}

// Run the tests
if (require.main === module) {
  (async () => {
    try {
      const results = await testHistoricalEndpoint();
      
      // Show debug sample if there are issues
      if (results.issues.length > 0) {
        await debugDataSample();
      }
      
      // Exit with appropriate code
      const hasFailures = results.overall.failed > 0 || 
                         Object.values(results.branches).some(b => b.failed > 0);
      
      console.log('\n' + '='.repeat(60));
      if (hasFailures) {
        console.log('❌ VALIDATION FAILED - Historical endpoint has data integrity issues');
        process.exit(1);
      } else {
        console.log('✅ VALIDATION PASSED - Historical endpoint appears healthy');
        process.exit(0);
      }
      
    } catch (error) {
      console.error('Fatal error running validation:', error);
      process.exit(1);
    }
  })();
}

module.exports = { testHistoricalEndpoint, validateDataSeries };
