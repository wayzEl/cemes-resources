#!/usr/bin/env tsx

/**
 * Test Dashboard APIs - Validate cashflow dashboard data accuracy
 * Tests the exact API endpoints used by the dashboard and compares with expected values
 */

import { readFileSync } from 'fs';
import { join } from 'path';

interface ExpectedBalance {
  branch: string;
  amount: number;
}

interface APITestResult {
  endpoint: string;
  branch: string;
  success: boolean;
  data?: any;
  error?: string;
  expectedVsActual?: {
    expected: number;
    actual: number;
    difference: number;
    percentageDiff: number;
  };
}

// Read expected 29th August balances
function readExpectedBalances(): Map<string, number> {
  const csvPath = '/Users/lunani/Downloads/29th-august-opening-balances-simple.csv';
  try {
    const content = readFileSync(csvPath, 'utf-8');
    const lines = content.trim().split('\n').slice(1); // Skip header
    const map = new Map<string, number>();
    
    for (const line of lines) {
      const [branch, amountStr] = line.split(',');
      if (branch && amountStr) {
        const normalized = branch.trim().toUpperCase();
        const amount = parseFloat(amountStr.replace(/[",]/g, ''));
        if (!isNaN(amount)) {
          map.set(normalized, amount);
        }
      }
    }
    return map;
  } catch (error) {
    console.error('❌ Failed to read expected balances:', error);
    return new Map();
  }
}

// Test live KPIs API endpoint
async function testLiveKPIsAPI(branch: string, baseUrl: string): Promise<APITestResult> {
  const endpoint = `/api/cashflow/live-kpis?branch=${encodeURIComponent(branch)}`;
  const fullUrl = `${baseUrl}${endpoint}`;
  
  try {
    console.log(`🔄 Testing Live KPIs API: ${fullUrl}`);
    const response = await fetch(fullUrl, {
      method: 'GET',
      headers: {
        'Accept': 'application/json',
        'User-Agent': 'Dashboard-API-Test/1.0'
      },
      signal: AbortSignal.timeout(15000)
    });

    if (!response.ok) {
      return {
        endpoint,
        branch,
        success: false,
        error: `HTTP ${response.status}: ${response.statusText}`
      };
    }

    const data = await response.json();
    return {
      endpoint,
      branch,
      success: true,
      data
    };
  } catch (error) {
    return {
      endpoint,
      branch,
      success: false,
      error: error instanceof Error ? error.message : String(error)
    };
  }
}

// Test rolling balance API endpoint
async function testRollingBalanceAPI(branch: string, baseUrl: string): Promise<APITestResult> {
  const startDate = '2025-08-25';
  const endDate = '2025-08-29';
  const endpoint = `/api/cashflow/rolling-balance?branch=${encodeURIComponent(branch)}&startDate=${startDate}&endDate=${endDate}&baseUrl=${encodeURIComponent(baseUrl)}`;
  const fullUrl = `${baseUrl}${endpoint}`;
  
  try {
    console.log(`🔄 Testing Rolling Balance API: ${fullUrl}`);
    const response = await fetch(fullUrl, {
      method: 'GET',
      headers: {
        'Accept': 'application/json',
        'User-Agent': 'Dashboard-API-Test/1.0'
      },
      signal: AbortSignal.timeout(20000)
    });

    if (!response.ok) {
      return {
        endpoint,
        branch,
        success: false,
        error: `HTTP ${response.status}: ${response.statusText}`
      };
    }

    const data = await response.json();
    return {
      endpoint,
      branch,
      success: true,
      data
    };
  } catch (error) {
    return {
      endpoint,
      branch,
      success: false,
      error: error instanceof Error ? error.message : String(error)
    };
  }
}

// Test external transaction APIs
async function testExternalAPIs(entityUnit: number, baseUrl: string, date: string): Promise<{
  collections: APITestResult;
  disbursements: APITestResult;
  withdrawals: APITestResult;
}> {
  const investorId = '33906';
  
  // Collections API
  const collectionsUrl = `${baseUrl}/api/cemes/collections-today?investorId=${investorId}&branch=${entityUnit}&startDate=${date}&endDate=${date}`;
  let collectionsResult: APITestResult;
  
  try {
    const response = await fetch(collectionsUrl, { signal: AbortSignal.timeout(10000) });
    collectionsResult = {
      endpoint: '/api/cemes/collections-today',
      branch: `Entity ${entityUnit}`,
      success: response.ok,
      data: response.ok ? await response.json() : null,
      error: response.ok ? undefined : `HTTP ${response.status}`
    };
  } catch (error) {
    collectionsResult = {
      endpoint: '/api/cemes/collections-today',
      branch: `Entity ${entityUnit}`,
      success: false,
      error: error instanceof Error ? error.message : String(error)
    };
  }

  // Disbursements API
  const disbursementsUrl = `${baseUrl}/api/cemes/disbursements-today?investorId=${investorId}&branch=${entityUnit}&startDate=${date}&endDate=${date}`;
  let disbursementsResult: APITestResult;
  
  try {
    const response = await fetch(disbursementsUrl, { signal: AbortSignal.timeout(10000) });
    disbursementsResult = {
      endpoint: '/api/cemes/disbursements-today',
      branch: `Entity ${entityUnit}`,
      success: response.ok,
      data: response.ok ? await response.json() : null,
      error: response.ok ? undefined : `HTTP ${response.status}`
    };
  } catch (error) {
    disbursementsResult = {
      endpoint: '/api/cemes/disbursements-today',
      branch: `Entity ${entityUnit}`,
      success: false,
      error: error instanceof Error ? error.message : String(error)
    };
  }

  // Withdrawals API
  const withdrawalsUrl = `${baseUrl}/api/cemes/withdrawals-hybrid`;
  let withdrawalsResult: APITestResult;
  
  try {
    const response = await fetch(withdrawalsUrl, { signal: AbortSignal.timeout(10000) });
    withdrawalsResult = {
      endpoint: '/api/cemes/withdrawals-hybrid',
      branch: `Entity ${entityUnit}`,
      success: response.ok,
      data: response.ok ? await response.json() : null,
      error: response.ok ? undefined : `HTTP ${response.status}`
    };
  } catch (error) {
    withdrawalsResult = {
      endpoint: '/api/cemes/withdrawals-hybrid',
      branch: `Entity ${entityUnit}`,
      success: false,
      error: error instanceof Error ? error.message : String(error)
    };
  }

  return {
    collections: collectionsResult,
    disbursements: disbursementsResult,
    withdrawals: withdrawalsResult
  };
}

// Calculate comparison metrics
function calculateComparison(expected: number, actual: number) {
  const difference = actual - expected;
  const percentageDiff = expected !== 0 ? (difference / expected) * 100 : (actual !== 0 ? 100 : 0);
  
  return {
    expected,
    actual,
    difference,
    percentageDiff
  };
}

// Main test function
async function main() {
  console.log('🚀 Starting Dashboard API Validation Tests');
  console.log('=' .repeat(60));
  
  const baseUrl = process.env.CEMES_BASE_URL || process.env.VITE_API_BASE_URL || 'https://mybranch.cemesportal.com';
  const targetDate = '2025-08-29';
  
  console.log(`📅 Testing for date: ${targetDate}`);
  console.log(`🌐 Base URL: ${baseUrl}`);
  console.log('');

  // Load expected balances
  const expectedBalances = readExpectedBalances();
  console.log(`📊 Loaded ${expectedBalances.size} expected balances from CSV`);
  console.log('');

  // Test branches with known discrepancies
  const testBranches = [
    { name: 'NAIVASHA', entityUnit: 57 },
    { name: 'KENOL', entityUnit: 136 },
    { name: 'KITALE', entityUnit: 75 },
    { name: 'MLOLONGO', entityUnit: 135 },
    { name: 'NAKURU', entityUnit: 49 }
  ];

  const results: APITestResult[] = [];
  
  for (const { name, entityUnit } of testBranches) {
    console.log(`\n🏢 Testing Branch: ${name} (Entity Unit: ${entityUnit})`);
    console.log('-'.repeat(50));
    
    const expected = expectedBalances.get(name) || 0;
    console.log(`📋 Expected 29th August opening balance: ${expected.toLocaleString()}`);
    
    // Test Live KPIs API
    const liveKPIsResult = await testLiveKPIsAPI(name, baseUrl);
    results.push(liveKPIsResult);
    
    if (liveKPIsResult.success && liveKPIsResult.data) {
      const actualOpeningBalance = liveKPIsResult.data.openingBalance || 0;
      liveKPIsResult.expectedVsActual = calculateComparison(expected, actualOpeningBalance);
      
      console.log(`✅ Live KPIs API - Opening Balance: ${actualOpeningBalance.toLocaleString()}`);
      console.log(`📊 Difference: ${liveKPIsResult.expectedVsActual.difference.toLocaleString()} (${liveKPIsResult.expectedVsActual.percentageDiff.toFixed(2)}%)`);
      
      // Show additional KPIs
      const { collectionsToday, disbursementsToday, withdrawalsToday, transactionCharges, closingBalance, netCashFlow } = liveKPIsResult.data;
      console.log(`   Collections: ${(collectionsToday || 0).toLocaleString()}`);
      console.log(`   Disbursements: ${(disbursementsToday || 0).toLocaleString()}`);
      console.log(`   Withdrawals: ${(withdrawalsToday || 0).toLocaleString()}`);
      console.log(`   Charges: ${(transactionCharges || 0).toLocaleString()}`);
      console.log(`   Net Cash Flow: ${(netCashFlow || 0).toLocaleString()}`);
      console.log(`   Closing Balance: ${(closingBalance || 0).toLocaleString()}`);
    } else {
      console.log(`❌ Live KPIs API failed: ${liveKPIsResult.error}`);
    }
    
    // Test Rolling Balance API
    const rollingBalanceResult = await testRollingBalanceAPI(name, baseUrl);
    results.push(rollingBalanceResult);
    
    if (rollingBalanceResult.success && rollingBalanceResult.data?.success) {
      const { data } = rollingBalanceResult.data;
      const finalCb = data?.finalCb || 0;
      const startingOb = data?.startingOb || 0;
      const effectiveDate = data?.effectiveDateUsed || 'Unknown';
      
      console.log(`✅ Rolling Balance API - Starting OB: ${startingOb.toLocaleString()} (from ${effectiveDate})`);
      console.log(`   Final Closing Balance: ${finalCb.toLocaleString()}`);
      
      if (data?.days && data.days.length > 0) {
        const aug29 = data.days.find((d: any) => d.date === targetDate);
        if (aug29) {
          const aug29Opening = aug29.ob || 0;
          rollingBalanceResult.expectedVsActual = calculateComparison(expected, aug29Opening);
          console.log(`   29th Aug Opening: ${aug29Opening.toLocaleString()}`);
          console.log(`   29th Aug Closing: ${(aug29.cb || 0).toLocaleString()}`);
          console.log(`📊 29th Opening vs Expected: ${rollingBalanceResult.expectedVsActual.difference.toLocaleString()} (${rollingBalanceResult.expectedVsActual.percentageDiff.toFixed(2)}%)`);
        }
      }
    } else {
      console.log(`❌ Rolling Balance API failed: ${rollingBalanceResult.error}`);
    }
    
    // Test External APIs for 29th August
    console.log(`\n🔌 Testing External Transaction APIs for ${targetDate}...`);
    const externalResults = await testExternalAPIs(entityUnit, baseUrl, targetDate);
    
    results.push(externalResults.collections, externalResults.disbursements, externalResults.withdrawals);
    
    // Process collections
    if (externalResults.collections.success) {
      const collections = Array.isArray(externalResults.collections.data) ? externalResults.collections.data :
                         Array.isArray(externalResults.collections.data?.data) ? externalResults.collections.data.data : [];
      const collectionsTotal = collections.reduce((sum: number, c: any) => {
        const amount = Number(c?.transAmount || c?.transactionAmount || c?.amountCollected || c?.amount || 0);
        return sum + (Number.isFinite(amount) ? amount : 0);
      }, 0);
      console.log(`   Collections (${collections.length} records): ${collectionsTotal.toLocaleString()}`);
    } else {
      console.log(`   ❌ Collections API failed: ${externalResults.collections.error}`);
    }
    
    // Process disbursements
    if (externalResults.disbursements.success) {
      const disbursements = Array.isArray(externalResults.disbursements.data) ? externalResults.disbursements.data :
                           Array.isArray(externalResults.disbursements.data?.data) ? externalResults.disbursements.data.data : [];
      const disbursementsTotal = disbursements.reduce((sum: number, d: any) => {
        const amount = Number(d?.disbursedAmount || d?.transAmount || d?.amount || 0);
        return sum + (Number.isFinite(amount) ? amount : 0);
      }, 0);
      console.log(`   Disbursements (${disbursements.length} records): ${disbursementsTotal.toLocaleString()}`);
    } else {
      console.log(`   ❌ Disbursements API failed: ${externalResults.disbursements.error}`);
    }
    
    // Process withdrawals
    if (externalResults.withdrawals.success) {
      const withdrawals = Array.isArray(externalResults.withdrawals.data) ? externalResults.withdrawals.data :
                         Array.isArray(externalResults.withdrawals.data?.data) ? externalResults.withdrawals.data.data : [];
      const aug29Withdrawals = withdrawals.filter((w: any) => {
        const wDate = w?.createDate || w?.dateTime || w?.date;
        return wDate && new Date(wDate).toISOString().slice(0, 10) === targetDate;
      });
      const withdrawalsTotal = aug29Withdrawals.reduce((sum: number, w: any) => {
        const amount = Number(w?.amount || 0);
        return sum + (Number.isFinite(amount) ? amount : 0);
      }, 0);
      console.log(`   Withdrawals (${aug29Withdrawals.length} records): ${withdrawalsTotal.toLocaleString()}`);
    } else {
      console.log(`   ❌ Withdrawals API failed: ${externalResults.withdrawals.error}`);
    }
  }
  
  // Summary report
  console.log('\n' + '='.repeat(60));
  console.log('📈 SUMMARY REPORT');
  console.log('='.repeat(60));
  
  const successfulTests = results.filter(r => r.success).length;
  const totalTests = results.length;
  console.log(`✅ Successful API calls: ${successfulTests}/${totalTests}`);
  
  const accuracyResults = results.filter(r => r.expectedVsActual);
  if (accuracyResults.length > 0) {
    console.log(`\n📊 Opening Balance Accuracy Analysis:`);
    accuracyResults.forEach(result => {
      if (result.expectedVsActual) {
        const status = Math.abs(result.expectedVsActual.percentageDiff) < 1 ? '✅' : 
                      Math.abs(result.expectedVsActual.percentageDiff) < 10 ? '⚠️' : '❌';
        console.log(`${status} ${result.branch} (${result.endpoint}): ${result.expectedVsActual.percentageDiff.toFixed(2)}% difference`);
      }
    });
  }
  
  const failedTests = results.filter(r => !r.success);
  if (failedTests.length > 0) {
    console.log(`\n❌ Failed API calls:`);
    failedTests.forEach(result => {
      console.log(`   ${result.endpoint} (${result.branch}): ${result.error}`);
    });
  }
  
  console.log('\n✅ Dashboard API validation complete!');
}

// Run the tests
main().catch(error => {
  console.error('💥 Test execution failed:', error);
  process.exit(1);
});
