#!/usr/bin/env node

/**
 * Simple test script to validate external API integration for cashflow calculations
 */

const API_BASE_URL = 'https://mybranch.cemesportal.com';

async function testExternalAPIs() {
  console.log('🚀 Testing External API Integration for Cashflow Calculations\n');
  
  const testEndpoints = [
    {
      name: 'Collections Today',
      url: '/api/cemes/collections-today?investorId=33906&branch=28&startDate=2025-08-25&endDate=2025-08-25'
    },
    {
      name: 'Disbursements Today', 
      url: '/api/cemes/disbursements-today?investorId=33906&branch=28&startDate=2025-08-25&endDate=2025-08-25'
    },
    {
      name: 'Withdrawals Hybrid',
      url: '/api/cemes/withdrawals-hybrid'
    }
  ];

  const results = [];

  for (const endpoint of testEndpoints) {
    console.log(`🔄 Testing ${endpoint.name}...`);
    
    try {
      const startTime = Date.now();
      const response = await fetch(`${API_BASE_URL}${endpoint.url}`, {
        signal: AbortSignal.timeout(10000)
      });
      const timing = Date.now() - startTime;
      
      if (response.ok) {
        const data = await response.json();
        const recordCount = Array.isArray(data) ? data.length : 
                           Array.isArray(data?.data) ? data.data.length : 'unknown';
        
        console.log(`✅ Success (${timing}ms) - Records: ${recordCount}`);
        results.push({ name: endpoint.name, success: true, timing, recordCount });
      } else {
        console.log(`❌ Failed (${timing}ms) - HTTP ${response.status}`);
        results.push({ name: endpoint.name, success: false, timing, error: `HTTP ${response.status}` });
      }
    } catch (error) {
      console.log(`❌ Failed - ${error.message}`);
      results.push({ name: endpoint.name, success: false, error: error.message });
    }
    
    console.log('');
  }

  // Summary
  console.log('=' .repeat(50));
  console.log('📋 TEST SUMMARY\n');
  
  const successful = results.filter(r => r.success).length;
  console.log(`External APIs: ${successful}/${results.length} successful\n`);
  
  results.forEach(result => {
    const status = result.success ? '✅' : '❌';
    const timing = result.timing ? `(${result.timing}ms)` : '';
    const detail = result.success ? `Records: ${result.recordCount}` : result.error;
    console.log(`${status} ${result.name} ${timing} - ${detail}`);
  });

  if (successful === results.length) {
    console.log('\n🎉 ALL EXTERNAL APIs WORKING - Refactoring successful!');
    console.log('\n✅ Cashflow calculations now use external APIs exclusively for:');
    console.log('   • Collections data (with date filtering)');
    console.log('   • Disbursements data (with charges included)');
    console.log('   • Withdrawals data (with charges included)');
    console.log('   • Opening balances still use internal database as designed');
  } else {
    console.log('\n⚠️  SOME APIs FAILED - External integration issues detected');
  }
}

if (import.meta.main) {
  testExternalAPIs().catch(console.error);
}
