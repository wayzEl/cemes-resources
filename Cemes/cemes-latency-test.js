#!/usr/bin/env node

// Cemes API Latency Testing Script
import https from 'https';
import { performance } from 'perf_hooks';

const CEMES_BASE_URL = 'https://api.cemesportal.com';
const TEST_ENDPOINTS = [
  '/api/auth/login',
  '/api/collections/today',
  '/api/disbursements/today',
  '/api/investor/withdrawals'
];

function testConnection(url, timeout = 10000) {
  return new Promise((resolve) => {
    const startTime = performance.now();
    
    const req = https.request(url, {
      method: 'HEAD',
      timeout: timeout,
      headers: {
        'User-Agent': 'Cemes-Dashboard/1.0'
      }
    }, (res) => {
      const endTime = performance.now();
      const latency = Math.round(endTime - startTime);
      
      resolve({
        success: true,
        latency: latency,
        status: res.statusCode,
        statusMessage: res.statusMessage
      });
    });

    req.on('timeout', () => {
      const endTime = performance.now();
      const latency = Math.round(endTime - startTime);
      
      req.destroy();
      resolve({
        success: false,
        latency: latency,
        error: 'Connection timeout',
        timeout: true
      });
    });

    req.on('error', (err) => {
      const endTime = performance.now();
      const latency = Math.round(endTime - startTime);
      
      resolve({
        success: false,
        latency: latency,
        error: err.message,
        code: err.code
      });
    });

    req.end();
  });
}

async function testLatency() {
  console.log('🔍 Cemes API Latency Analysis');
  console.log('═'.repeat(50));
  
  // Test basic connectivity
  console.log('\n📡 Testing Base URL Connectivity:');
  const baseTest = await testConnection(CEMES_BASE_URL, 15000);
  
  if (baseTest.success) {
    console.log(`✅ Connected successfully`);
    console.log(`   Latency: ${baseTest.latency}ms`);
    console.log(`   Status: ${baseTest.status} ${baseTest.statusMessage}`);
  } else {
    console.log(`❌ Connection failed`);
    console.log(`   Latency: ${baseTest.latency}ms`);
    console.log(`   Error: ${baseTest.error}`);
    if (baseTest.code) console.log(`   Code: ${baseTest.code}`);
  }

  // Test multiple attempts for consistency
  console.log('\n⚡ Multiple Connection Attempts (3 tests):');
  const attempts = [];
  
  for (let i = 1; i <= 3; i++) {
    console.log(`\nTest ${i}:`);
    const result = await testConnection(CEMES_BASE_URL, 20000);
    attempts.push(result);
    
    if (result.success) {
      console.log(`✅ Success - ${result.latency}ms`);
    } else {
      console.log(`❌ Failed - ${result.latency}ms (${result.error})`);
    }
  }

  // Calculate statistics
  const successfulTests = attempts.filter(t => t.success);
  const failedTests = attempts.filter(t => !t.success);
  
  console.log('\n📊 Connection Statistics:');
  console.log(`Success Rate: ${successfulTests.length}/3 (${Math.round(successfulTests.length/3*100)}%)`);
  
  if (successfulTests.length > 0) {
    const latencies = successfulTests.map(t => t.latency);
    const avgLatency = Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length);
    const minLatency = Math.min(...latencies);
    const maxLatency = Math.max(...latencies);
    
    console.log(`Average Latency: ${avgLatency}ms`);
    console.log(`Min Latency: ${minLatency}ms`);
    console.log(`Max Latency: ${maxLatency}ms`);
  }

  if (failedTests.length > 0) {
    console.log('\n❌ Failure Analysis:');
    failedTests.forEach((test, index) => {
      console.log(`Test ${attempts.indexOf(test) + 1}: ${test.error} (${test.latency}ms)`);
    });
  }

  // Network diagnostic
  console.log('\n🔧 Network Diagnostic:');
  
  if (failedTests.length === 3) {
    console.log('❌ All connection attempts failed');
    console.log('   Possible issues:');
    console.log('   • Server is down or unreachable');
    console.log('   • Network connectivity issues');
    console.log('   • Firewall blocking connections');
    console.log('   • DNS resolution problems');
  } else if (failedTests.length > 0) {
    console.log('⚠️  Intermittent connectivity issues detected');
    console.log('   • Network instability');
    console.log('   • Server load issues');
    console.log('   • Timeout configuration may need adjustment');
  } else {
    console.log('✅ Connection appears stable');
  }

  // Recommendations
  console.log('\n💡 Recommendations:');
  
  if (successfulTests.length === 0) {
    console.log('   • Check internet connectivity');
    console.log('   • Verify Cemes API is operational');
    console.log('   • Contact Cemes support for API status');
    console.log('   • Consider implementing retry logic with exponential backoff');
  } else if (successfulTests.some(t => t.latency > 5000)) {
    console.log('   • API is experiencing high latency (>5s)');
    console.log('   • Increase timeout values in application');
    console.log('   • Implement caching for frequently accessed data');
    console.log('   • Add loading indicators for better user experience');
  } else {
    console.log('   • Connection performance is acceptable');
    console.log('   • Current timeout settings appear appropriate');
  }
}

// Run the test
testLatency().catch(console.error);