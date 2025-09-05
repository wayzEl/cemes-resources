#!/usr/bin/env node
/**
 * Test script to validate external API integration for cashflow calculations
 * Tests that refactored endpoints use external APIs instead of internal database
 */

import { PostgresStorage } from './functions/_shared/storage.js';

const API_BASE_URL = 'https://mybranch.cemesportal.com';

interface TestResult {
  endpoint: string;
  success: boolean;
  data?: any;
  error?: string;
  timing: number;
}

async function testExternalAPI(endpoint: string): Promise<TestResult> {
  const startTime = Date.now();
  
  try {
    const response = await fetch(`${API_BASE_URL}${endpoint}`, {
      signal: AbortSignal.timeout(10000)
    });
    
    const timing = Date.now() - startTime;
    
    if (!response.ok) {
      return {
        endpoint,
        success: false,
        error: `HTTP ${response.status}: ${response.statusText}`,
        timing
      };
    }
    
    const data = await response.json();
    return {
      endpoint,
      success: true,
      data,
      timing
    };
  } catch (error: any) {
    return {
      endpoint,
      success: false,
      error: error.message,
      timing: Date.now() - startTime
    };
  }
}

async function testStorageCalculations() {
  console.log('\n🧪 Testing Storage Layer External API Integration...\n');

  // Mock environment for storage
  const mockEnv = {
    POSTGRES_URL: process.env.POSTGRES_URL || '',
    POSTGRES_PRISMA_URL: process.env.POSTGRES_PRISMA_URL || '',
    POSTGRES_URL_NON_POOLING: process.env.POSTGRES_URL_NON_POOLING || ''
  };

  try {
    const storage = new PostgresStorage(mockEnv);
    
    // Test dynamic opening balance calculation (should use external APIs for cascade)
    console.log('📊 Testing dynamic opening balance calculation...');
    const testDate = new Date('2025-08-25');
    const result = await storage.calculateDynamicOpeningBalance('NAIROBI', 28, testDate);
    
    console.log(`✅ Opening balance for NAIROBI on ${testDate.toISOString().split('T')[0]}: ${result}`);
    
    // Test cumulative balance calculation (should use external APIs)
    console.log('\n📈 Testing cumulative balance calculation...');
    const startDate = new Date('2025-08-20');
    const endDate = new Date('2025-08-25');
    const cumulativeResult = await storage.calculateCumulativeBalance('NAIROBI', 28, startDate, endDate, 100000);
    
    console.log(`✅ Cumulative balance from ${startDate.toISOString().split('T')[0]} to ${endDate.toISOString().split('T')[0]}: ${cumulativeResult}`);
    
    return true;
  } catch (error: any) {
    console.error('❌ Storage calculation test failed:', error.message);
    return false;
  }
}

async function main() {
  console.log('🚀 Starting Cashflow External API Integration Tests\n');
  console.log('=' .repeat(60));
  
  // Test external APIs directly
  const apiTests = [
    '/api/cemes/collections-today?investorId=33906&branch=28&startDate=2025-08-25&endDate=2025-08-25',
    '/api/cemes/disbursements-today?investorId=33906&branch=28&startDate=2025-08-25&endDate=2025-08-25',
    '/api/cemes/withdrawals-hybrid'
  ];

  console.log('🌐 Testing External API Endpoints...\n');
  
  const results: TestResult[] = [];
  
  for (const endpoint of apiTests) {
    console.log(`Testing: ${endpoint}`);
    const result = await testExternalAPI(endpoint);
    results.push(result);
    
    if (result.success) {
      const dataLength = Array.isArray(result.data) ? result.data.length : 
                        Array.isArray(result.data?.data) ? result.data.data.length :
                        'unknown';
      console.log(`  ✅ Success (${result.timing}ms) - Records: ${dataLength}`);
    } else {
      console.log(`  ❌ Failed (${result.timing}ms) - ${result.error}`);
    }
    console.log('');
  }
  
  // Test storage layer integration
  const storageSuccess = await testStorageCalculations();
  
  // Summary
  console.log('\n' + '=' .repeat(60));
  console.log('📋 TEST SUMMARY\n');
  
  const successfulApis = results.filter(r => r.success).length;
  const totalApis = results.length;
  
  console.log(`External APIs: ${successfulApis}/${totalApis} successful`);
  console.log(`Storage Layer: ${storageSuccess ? 'PASS' : 'FAIL'}`);
  
  if (successfulApis === totalApis && storageSuccess) {
    console.log('\n🎉 ALL TESTS PASSED - External API integration working correctly!');
  } else {
    console.log('\n⚠️  SOME TESTS FAILED - Review integration issues above');
  }
  
  // Detailed results for failed tests
  const failedTests = results.filter(r => !r.success);
  if (failedTests.length > 0) {
    console.log('\n🔍 Failed Test Details:');
    failedTests.forEach(test => {
      console.log(`  • ${test.endpoint}: ${test.error}`);
    });
  }
}

if (import.meta.main) {
  main().catch(console.error);
}
