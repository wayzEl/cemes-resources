#!/usr/bin/env node

/**
 * Comprehensive API Testing Script for Cemes Live and Historical APIs
 * Tests both live transactions and historical cashflow endpoints
 */

const baseUrl = 'https://mybranch.cemesportal.com';

// Test configuration
const testConfig = {
  branches: ['KAJIADO', 'KWALE', 'KASARANI', null], // null for all branches
  entityUnits: [28, 52, 162, null], // corresponding to branches above
  periods: ['daily', 'weekly', 'monthly'],
  limits: [10, 50, 100],
  debug: [true, false]
};

// Helper function to make HTTP requests with error handling
async function makeRequest(url, description) {
  console.log(`\n🔄 Testing: ${description}`);
  console.log(`📍 URL: ${url}`);
  
  try {
    const startTime = Date.now();
    const response = await fetch(url);
    const endTime = Date.now();
    const responseTime = endTime - startTime;
    
    console.log(`⏱️  Response Time: ${responseTime}ms`);
    console.log(`📊 Status: ${response.status} ${response.statusText}`);
    
    if (!response.ok) {
      console.error(`❌ Request failed with status ${response.status}`);
      const errorText = await response.text();
      console.error(`Error details: ${errorText}`);
      return { success: false, status: response.status, error: errorText, responseTime };
    }
    
    const data = await response.json();
    console.log(`✅ Request successful`);
    
    // Log key metrics for different endpoint types
    if (data.transactions) {
      console.log(`📈 Live Transactions: ${data.transactions.length} records`);
      console.log(`📅 Date: ${data.date}`);
      console.log(`🔢 Total: ${data.total}`);
      
      if (data.transactions.length > 0) {
        const collections = data.transactions.filter(t => t.type === 'collection').length;
        const disbursements = data.transactions.filter(t => t.type === 'disbursement').length;
        console.log(`💰 Collections: ${collections}, Disbursements: ${disbursements}`);
        
        // Show sample transaction
        console.log(`📋 Sample Transaction:`, JSON.stringify(data.transactions[0], null, 2));
      }
    } else if (Array.isArray(data) || data.data) {
      const historicalData = Array.isArray(data) ? data : data.data;
      console.log(`📊 Historical Data: ${historicalData.length} records`);
      
      if (historicalData.length > 0) {
        const totalCollections = historicalData.reduce((sum, d) => sum + (d.collections || 0), 0);
        const totalDisbursements = historicalData.reduce((sum, d) => sum + (d.disbursements || 0), 0);
        const totalNetCashFlow = historicalData.reduce((sum, d) => sum + (d.netCashFlow || 0), 0);
        
        console.log(`💵 Total Collections: ${totalCollections.toLocaleString()}`);
        console.log(`💸 Total Disbursements: ${totalDisbursements.toLocaleString()}`);
        console.log(`📈 Total Net Cash Flow: ${totalNetCashFlow.toLocaleString()}`);
        
        // Show date range
        const dates = historicalData.map(d => d.date).sort();
        console.log(`📅 Date Range: ${dates[0]} to ${dates[dates.length - 1]}`);
        
        // Show sample data point
        console.log(`📋 Sample Data Point:`, JSON.stringify(historicalData[0], null, 2));
      }
      
      if (data.debug) {
        console.log(`🔍 Debug Info:`, JSON.stringify(data.debug, null, 2));
      }
    }
    
    return { success: true, data, responseTime, status: response.status };
    
  } catch (error) {
    console.error(`❌ Request failed: ${error.message}`);
    return { success: false, error: error.message, responseTime: 0 };
  }
}

// Test live transactions endpoint
async function testLiveTransactions() {
  console.log('\n🟢 TESTING LIVE TRANSACTIONS API');
  console.log('='.repeat(50));
  
  const results = [];
  
  // Test with different parameters
  for (let i = 0; i < testConfig.branches.length; i++) {
    const branch = testConfig.branches[i];
    const entityUnit = testConfig.entityUnits[i];
    
    for (const limit of [10, 50]) {
      const params = new URLSearchParams();
      if (branch) params.append('branch', branch);
      if (entityUnit) params.append('entityUnit', entityUnit.toString());
      params.append('limit', limit.toString());
      
      const url = `${baseUrl}/api/cashflow/live-transactions?${params.toString()}`;
      const description = `Live Transactions - Branch: ${branch || 'ALL'}, EntityUnit: ${entityUnit || 'ALL'}, Limit: ${limit}`;
      
      const result = await makeRequest(url, description);
      results.push({ type: 'live', branch, entityUnit, limit, ...result });
      
      // Add delay between requests
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
  }
  
  return results;
}

// Test historical cashflow endpoint
async function testHistoricalCashflow() {
  console.log('\n🔵 TESTING HISTORICAL CASHFLOW API');
  console.log('='.repeat(50));
  
  const results = [];
  
  // Test with different parameters
  for (const branch of [testConfig.branches[0], testConfig.branches[2], null]) { // Test specific branches and all
    for (const period of testConfig.periods) {
      for (const debug of [false, true]) {
        const params = new URLSearchParams();
        if (branch) params.append('branch', branch);
        params.append('period', period);
        if (debug) params.append('debug', 'true');
        
        const url = `${baseUrl}/api/cashflow/historical?${params.toString()}`;
        const description = `Historical Cashflow - Branch: ${branch || 'ALL'}, Period: ${period}, Debug: ${debug}`;
        
        const result = await makeRequest(url, description);
        results.push({ type: 'historical', branch, period, debug, ...result });
        
        // Add delay between requests
        await new Promise(resolve => setTimeout(resolve, 1500));
      }
    }
  }
  
  return results;
}

// Test edge cases and error scenarios
async function testEdgeCases() {
  console.log('\n🟡 TESTING EDGE CASES');
  console.log('='.repeat(50));
  
  const edgeCases = [
    {
      url: `${baseUrl}/api/cashflow/live-transactions?branch=NONEXISTENT&limit=10`,
      description: 'Live Transactions - Non-existent branch'
    },
    {
      url: `${baseUrl}/api/cashflow/live-transactions?entityUnit=99999&limit=5`,
      description: 'Live Transactions - Invalid entity unit'
    },
    {
      url: `${baseUrl}/api/cashflow/historical?branch=INVALID&period=daily`,
      description: 'Historical - Invalid branch'
    },
    {
      url: `${baseUrl}/api/cashflow/historical?period=invalid&debug=true`,
      description: 'Historical - Invalid period'
    },
    {
      url: `${baseUrl}/api/cashflow/live-transactions?limit=1000`,
      description: 'Live Transactions - Large limit'
    },
    {
      url: `${baseUrl}/api/cashflow/historical?period=monthly&debug=admin`,
      description: 'Historical - Admin debug mode'
    }
  ];
  
  const results = [];
  
  for (const testCase of edgeCases) {
    const result = await makeRequest(testCase.url, testCase.description);
    results.push({ type: 'edge-case', description: testCase.description, ...result });
    
    // Add delay between requests
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
  
  return results;
}

// Performance and load testing
async function testPerformance() {
  console.log('\n🟠 TESTING PERFORMANCE');
  console.log('='.repeat(50));
  
  const performanceTests = [
    {
      url: `${baseUrl}/api/cashflow/historical?period=monthly&debug=false`,
      description: 'Historical - Monthly data (all branches)',
      concurrent: 1
    },
    {
      url: `${baseUrl}/api/cashflow/live-transactions?limit=100`,
      description: 'Live Transactions - Large limit',
      concurrent: 1
    },
    {
      url: `${baseUrl}/api/cashflow/historical?branch=KAJIADO&period=daily&debug=true`,
      description: 'Historical - Single branch with debug',
      concurrent: 3
    }
  ];
  
  const results = [];
  
  for (const test of performanceTests) {
    console.log(`\n🚀 Running ${test.concurrent} concurrent requests for: ${test.description}`);
    
    const promises = Array(test.concurrent).fill().map(async (_, index) => {
      const startTime = Date.now();
      const result = await makeRequest(`${test.url}&_req=${index}`, `${test.description} (${index + 1})`);
      const endTime = Date.now();
      return { ...result, requestIndex: index, totalTime: endTime - startTime };
    });
    
    const concurrentResults = await Promise.all(promises);
    const avgResponseTime = concurrentResults.reduce((sum, r) => sum + r.responseTime, 0) / concurrentResults.length;
    
    console.log(`📊 Average Response Time: ${avgResponseTime.toFixed(2)}ms`);
    console.log(`📈 Success Rate: ${concurrentResults.filter(r => r.success).length}/${concurrentResults.length}`);
    
    results.push({
      type: 'performance',
      description: test.description,
      concurrent: test.concurrent,
      results: concurrentResults,
      avgResponseTime
    });
    
    // Add delay between test suites
    await new Promise(resolve => setTimeout(resolve, 2000));
  }
  
  return results;
}

// Generate comprehensive test report
function generateReport(allResults) {
  console.log('\n📋 COMPREHENSIVE TEST REPORT');
  console.log('='.repeat(60));
  
  const summary = {
    total: allResults.length,
    successful: allResults.filter(r => r.success).length,
    failed: allResults.filter(r => !r.success).length,
    avgResponseTime: allResults.filter(r => r.responseTime > 0).reduce((sum, r) => sum + r.responseTime, 0) / allResults.filter(r => r.responseTime > 0).length
  };
  
  console.log(`📊 SUMMARY:`);
  console.log(`   Total Tests: ${summary.total}`);
  console.log(`   ✅ Successful: ${summary.successful}`);
  console.log(`   ❌ Failed: ${summary.failed}`);
  console.log(`   ⏱️  Average Response Time: ${summary.avgResponseTime.toFixed(2)}ms`);
  console.log(`   📈 Success Rate: ${((summary.successful / summary.total) * 100).toFixed(1)}%`);
  
  // Group by test type
  const byType = allResults.reduce((acc, result) => {
    acc[result.type] = acc[result.type] || [];
    acc[result.type].push(result);
    return acc;
  }, {});
  
  console.log(`\n📈 BY TEST TYPE:`);
  Object.entries(byType).forEach(([type, results]) => {
    const successful = results.filter(r => r.success).length;
    const total = results.length;
    console.log(`   ${type.toUpperCase()}: ${successful}/${total} (${((successful/total)*100).toFixed(1)}%)`);
  });
  
  // Show failures
  const failures = allResults.filter(r => !r.success);
  if (failures.length > 0) {
    console.log(`\n❌ FAILURES:`);
    failures.forEach((failure, index) => {
      console.log(`   ${index + 1}. ${failure.type} - ${failure.description || 'Unknown'}`);
      console.log(`      Error: ${failure.error}`);
      console.log(`      Status: ${failure.status || 'Network Error'}`);
    });
  }
  
  // Show performance insights
  const performanceResults = allResults.filter(r => r.responseTime > 0);
  if (performanceResults.length > 0) {
    const sorted = performanceResults.sort((a, b) => b.responseTime - a.responseTime);
    console.log(`\n⚡ PERFORMANCE INSIGHTS:`);
    console.log(`   Slowest: ${sorted[0].responseTime}ms (${sorted[0].type})`);
    console.log(`   Fastest: ${sorted[sorted.length - 1].responseTime}ms (${sorted[sorted.length - 1].type})`);
  }
  
  return summary;
}

// Main test execution
async function runAllTests() {
  console.log('🚀 STARTING COMPREHENSIVE API TESTING');
  console.log(`🕐 Start Time: ${new Date().toISOString()}`);
  console.log(`🌐 Base URL: ${baseUrl}`);
  
  const allResults = [];
  
  try {
    // Run all test suites
    const liveResults = await testLiveTransactions();
    const historicalResults = await testHistoricalCashflow();
    const edgeCaseResults = await testEdgeCases();
    const performanceResults = await testPerformance();
    
    allResults.push(...liveResults, ...historicalResults, ...edgeCaseResults, ...performanceResults);
    
    // Generate final report
    const summary = generateReport(allResults);
    
    console.log(`\n🏁 TESTING COMPLETED`);
    console.log(`🕐 End Time: ${new Date().toISOString()}`);
    
    // Write detailed results to file
    const reportData = {
      timestamp: new Date().toISOString(),
      baseUrl,
      summary,
      results: allResults
    };
    
    const fs = require('fs');
    const reportFile = `api-test-report-${Date.now()}.json`;
    fs.writeFileSync(reportFile, JSON.stringify(reportData, null, 2));
    console.log(`📄 Detailed report saved to: ${reportFile}`);
    
    // Return summary for programmatic use
    return summary;
    
  } catch (error) {
    console.error(`💥 Testing failed with error: ${error.message}`);
    console.error(error.stack);
    return { error: error.message };
  }
}

// Run tests if called directly
if (import.meta.main) {
  runAllTests();
}

export { runAllTests, testLiveTransactions, testHistoricalCashflow, testEdgeCases, testPerformance };
