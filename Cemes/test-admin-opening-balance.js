#!/usr/bin/env node

// Test script to validate the opening balance admin functionality
const https = require('https');

const BASE_URL = 'https://mybranch.cemesportal.com';

async function makeRequest(endpoint, options = {}) {
  return new Promise((resolve, reject) => {
    const reqOptions = {
      hostname: 'mybranch.cemesportal.com',
      path: endpoint,
      method: options.method || 'GET',
      headers: {
        'Content-Type': 'application/json',
        'Cookie': 'cemes-session=testinvestor', // Test session
        ...options.headers
      }
    };

    const req = https.request(reqOptions, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          const jsonData = JSON.parse(data);
          resolve({ status: res.statusCode, data: jsonData });
        } catch (e) {
          resolve({ status: res.statusCode, data: data });
        }
      });
    });

    req.on('error', reject);
    if (options.body) {
      req.write(JSON.stringify(options.body));
    }
    req.end();
  });
}

async function testOpeningBalanceAdmin() {
  console.log('🧪 Testing Opening Balance Admin Functionality...\n');

  // Test 1: Check if admin page is accessible
  console.log('1. Testing admin page accessibility...');
  try {
    const pageResponse = await makeRequest('/admin/opening-balance');
    console.log(`   ✅ Admin page: HTTP ${pageResponse.status}`);
  } catch (error) {
    console.log(`   ❌ Admin page error: ${error.message}`);
  }

  // Test 2: Test opening balances API with auth
  console.log('\n2. Testing opening balances API...');
  try {
    const balancesResponse = await makeRequest('/api/admin/opening-balances');
    if (balancesResponse.status === 200) {
      console.log(`   ✅ Opening balances API: ${balancesResponse.data.length} entries`);
      if (balancesResponse.data.length > 0) {
        const sample = balancesResponse.data[0];
        console.log(`   📊 Sample: ${sample.branchName} = ${sample.amount} KES (Entity ${sample.entityUnit})`);
      }
    } else {
      console.log(`   ❌ Opening balances API: HTTP ${balancesResponse.status}`);
      if (balancesResponse.data.message) {
        console.log(`   📝 Error: ${balancesResponse.data.message}`);
      }
    }
  } catch (error) {
    console.log(`   ❌ Opening balances API error: ${error.message}`);
  }

  // Test 3: Test mismatches detection
  console.log('\n3. Testing mismatch detection...');
  try {
    const mismatchResponse = await makeRequest('/api/admin/opening-balances/mismatches');
    if (mismatchResponse.status === 200) {
      console.log(`   ✅ Mismatch detection working`);
      if (mismatchResponse.data.mismatches) {
        console.log(`   📊 Found ${mismatchResponse.data.mismatches.length} mismatches`);
      }
    } else {
      console.log(`   ❌ Mismatch detection: HTTP ${mismatchResponse.status}`);
    }
  } catch (error) {
    console.log(`   ❌ Mismatch detection error: ${error.message}`);
  }

  // Test 4: Test dynamic opening balance calculation
  console.log('\n4. Testing dynamic opening balance for KAJIADO...');
  try {
    const dynamicResponse = await makeRequest('/api/admin/dynamic-opening-balance/KAJIADO/28');
    if (dynamicResponse.status === 200) {
      console.log(`   ✅ Dynamic calculation: ${dynamicResponse.data.dynamicOpeningBalance} KES`);
      console.log(`   📅 Date: ${dynamicResponse.data.targetDate}`);
    } else {
      console.log(`   ❌ Dynamic calculation: HTTP ${dynamicResponse.status}`);
    }
  } catch (error) {
    console.log(`   ❌ Dynamic calculation error: ${error.message}`);
  }

  // Test 5: Test branches API (needed for dropdowns)
  console.log('\n5. Testing branches API for dropdown data...');
  try {
    const branchesResponse = await makeRequest('/api/branches/cemes-branches');
    if (branchesResponse.status === 200) {
      const branches = branchesResponse.data.branches || [];
      console.log(`   ✅ Branches API: ${branches.length} branches available`);
      
      // Find KAJIADO branch
      const kajiado = branches.find(b => b.name === 'KAJIADO');
      if (kajiado) {
        console.log(`   📊 KAJIADO: Entity Unit ${kajiado.entityUnit}`);
      }
    } else {
      console.log(`   ❌ Branches API: HTTP ${branchesResponse.status}`);
    }
  } catch (error) {
    console.log(`   ❌ Branches API error: ${error.message}`);
  }

  // Test 6: Verify integration with cashflow data
  console.log('\n6. Testing integration with cashflow historical data...');
  try {
    const cashflowResponse = await makeRequest('/api/cashflow/historical?branch=KAJIADO&debug=true');
    if (cashflowResponse.status === 200) {
      const data = cashflowResponse.data.data || cashflowResponse.data;
      if (data && data.length > 0) {
        const latestEntry = data[data.length - 1];
        console.log(`   ✅ Cashflow integration working`);
        console.log(`   📊 Latest entry: ${latestEntry.date}`);
        console.log(`   💰 Opening: ${latestEntry.openingBalance} → Closing: ${latestEntry.closingBalance}`);
      }
    } else {
      console.log(`   ❌ Cashflow integration: HTTP ${cashflowResponse.status}`);
    }
  } catch (error) {
    console.log(`   ❌ Cashflow integration error: ${error.message}`);
  }

  console.log('\n✨ Opening Balance Admin Test Complete!\n');
}

// Run the test
testOpeningBalanceAdmin().catch(console.error);










