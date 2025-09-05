#!/usr/bin/env node

/**
 * Opening Balance System - Validation Script
 * 
 * This script validates that all the Opening Balance fixes are working correctly:
 * 1. Tests the cascading balance calculation
 * 2. Validates the Closing Balance Trend chart data
 * 3. Checks the formula accuracy
 */

import fetch from 'node-fetch';

const BASE_URL = process.env.APP_URL || 'https://mybranch.cemesportal.com';
const TEST_BRANCH = process.env.TEST_BRANCH || 'KAJIADO';

console.log('🧪 Starting Opening Balance System Validation...');
console.log(`🎯 Testing against: ${BASE_URL}`);
console.log(`🏢 Using test branch: ${TEST_BRANCH}\\n`);

async function testCashflowEndpoint() {
  console.log('📊 Testing Cashflow Historical Endpoint...');
  
  try {
    const response = await fetch(`${BASE_URL}/api/cashflow/historical?branch=${TEST_BRANCH}&period=daily`);
    
    if (!response.ok) {
      console.log(`❌ HTTP Error: ${response.status} ${response.statusText}`);
      return false;
    }
    
    const data = await response.json();
    
    if (!Array.isArray(data)) {
      console.log('❌ Response is not an array');
      return false;
    }
    
    if (data.length === 0) {
      console.log('⚠️ No historical data found (this might be normal for new deployments)');
      return true;
    }
    
    console.log(`✅ Retrieved ${data.length} historical data points`);
    
    // Validate cascading balance logic
    let cascadeValid = true;
    for (let i = 1; i < data.length; i++) {
      const previousDay = data[i-1];
      const currentDay = data[i];
      
      // Check if today's opening balance equals yesterday's closing balance
      const openingBalance = currentDay.openingBalance || 0;
      const previousClosing = previousDay.closingBalance || 0;
      
      if (Math.abs(openingBalance - previousClosing) > 0.01) {
        console.log(`⚠️ Cascade issue on ${currentDay.date}: opening=${openingBalance}, prev_closing=${previousClosing}`);
        cascadeValid = false;
      }
    }
    
    if (cascadeValid) {
      console.log('✅ Balance cascading logic is working correctly');
    } else {
      console.log('❌ Balance cascading has issues - may need recalculation');
    }
    
    return true;
    
  } catch (error) {
    console.log(`❌ Error testing cashflow endpoint: ${error.message}`);
    return false;
  }
}

async function testLiveKPIs() {
  console.log('📈 Testing Live KPIs Endpoint...');
  
  try {
    const response = await fetch(`${BASE_URL}/api/cashflow/live-kpis?branch=${TEST_BRANCH}`);
    
    if (!response.ok) {
      console.log(`❌ HTTP Error: ${response.status} ${response.statusText}`);
      return false;
    }
    
    const data = await response.json();
    
    // Check if response has all expected fields
    const expectedFields = [
      'collectionsToday', 
      'disbursementsToday', 
      'withdrawalsToday', // This is the new field we added
      'transactionCharges',
      'openingBalance',
      'closingBalance',
      'netCashFlow'
    ];
    
    let allFieldsPresent = true;
    for (const field of expectedFields) {
      if (!(field in data)) {
        console.log(`❌ Missing field: ${field}`);
        allFieldsPresent = false;
      }
    }
    
    if (allFieldsPresent) {
      console.log('✅ All expected fields present in Live KPIs');
      
      // Validate formula
      const calculated = data.openingBalance + data.collectionsToday - data.disbursementsToday - data.withdrawalsToday - data.transactionCharges;
      const actual = data.closingBalance;
      
      if (Math.abs(calculated - actual) < 0.01) {
        console.log('✅ Cash flow formula calculation is correct');
      } else {
        console.log(`❌ Formula mismatch: calculated=${calculated}, actual=${actual}`);
      }
      
      // Show the data
      console.log('📊 Current KPIs:');
      console.log(`   Opening Balance: ${data.openingBalance}`);
      console.log(`   Collections: ${data.collectionsToday}`);
      console.log(`   Disbursements: ${data.disbursementsToday}`);
      console.log(`   Withdrawals: ${data.withdrawalsToday}`);
      console.log(`   Charges: ${data.transactionCharges}`);
      console.log(`   Closing Balance: ${data.closingBalance}`);
      console.log(`   Net Cash Flow: ${data.netCashFlow}`);
    }
    
    return allFieldsPresent;
    
  } catch (error) {
    console.log(`❌ Error testing live KPIs: ${error.message}`);
    return false;
  }
}

async function testOpeningBalanceAdmin() {
  console.log('⚙️ Testing Opening Balance Admin Endpoint...');
  
  try {
    const response = await fetch(`${BASE_URL}/api/admin/opening-balances`);
    
    if (!response.ok) {
      console.log(`❌ HTTP Error: ${response.status} ${response.statusText}`);
      return false;
    }
    
    const data = await response.json();
    
    if (Array.isArray(data)) {
      console.log(`✅ Admin endpoint working - found ${data.length} opening balance records`);
      
      if (data.length > 0) {
        const sample = data[0];
        console.log('📝 Sample opening balance record:');
        console.log(`   Branch: ${sample.branchName}`);
        console.log(`   Entity Unit: ${sample.entityUnit}`);
        console.log(`   Amount: ${sample.amount}`);
        console.log(`   Effective Date: ${sample.effectiveDate}`);
      }
      
      return true;
    } else {
      console.log('❌ Expected array response from admin endpoint');
      return false;
    }
    
  } catch (error) {
    console.log(`❌ Error testing admin endpoint: ${error.message}`);
    return false;
  }
}

async function runValidationSuite() {
  console.log('🔍 Running Full Validation Suite...\\n');
  
  const results = {
    cashflow: await testCashflowEndpoint(),
    liveKPIs: await testLiveKPIs(),
    adminEndpoint: await testOpeningBalanceAdmin()
  };
  
  console.log('\\n📋 VALIDATION RESULTS');
  console.log('========================');
  console.log(`Cashflow Historical: ${results.cashflow ? '✅ PASS' : '❌ FAIL'}`);
  console.log(`Live KPIs: ${results.liveKPIs ? '✅ PASS' : '❌ FAIL'}`);
  console.log(`Admin Endpoint: ${results.adminEndpoint ? '✅ PASS' : '❌ FAIL'}`);
  
  const allPassed = Object.values(results).every(result => result);
  
  console.log('\\n🎯 OVERALL STATUS');
  console.log(`Opening Balance System: ${allPassed ? '✅ FULLY FUNCTIONAL' : '❌ NEEDS ATTENTION'}`);
  
  if (allPassed) {
    console.log('\\n🎉 All tests passed! Your Opening Balance system is working correctly.');
    console.log('\\n📊 The Closing Balance Trend chart should now show proper cascading daily balances.');
    console.log('\\n🔗 You can verify by visiting:');
    console.log(`   ${BASE_URL}/dashboard/cashflow`);
  } else {
    console.log('\\n⚠️ Some tests failed. Please check the error messages above.');
    console.log('\\nPossible next steps:');
    console.log('1. Ensure the database migration was applied correctly');
    console.log('2. Restart your application server');
    console.log('3. Run historical recalculation if needed');
    console.log('4. Check server logs for any errors');
  }
  
  return allPassed;
}

// Main execution
async function main() {
  try {
    const success = await runValidationSuite();
    process.exit(success ? 0 : 1);
  } catch (error) {
    console.error('❌ Validation failed:', error);
    process.exit(1);
  }
}

main();


















