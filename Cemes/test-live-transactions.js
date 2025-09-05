#!/usr/bin/env node

const http = require('http');

// Configuration
const BASE_URL = 'http://localhost:5001';
const LOGIN_DATA = {
  username: "TestInvestor",
  password: "@Cemes2030."
};

// Helper function to make HTTP requests
function makeRequest(options, data = null) {
  return new Promise((resolve, reject) => {
    const req = http.request(options, (res) => {
      let body = '';
      res.on('data', chunk => body += chunk);
      res.on('end', () => {
        try {
          const responseData = body ? JSON.parse(body) : {};
          resolve({
            statusCode: res.statusCode,
            headers: res.headers,
            data: responseData
          });
        } catch (err) {
          resolve({
            statusCode: res.statusCode,
            headers: res.headers,
            data: body
          });
        }
      });
    });

    req.on('error', reject);
    
    if (data) {
      req.write(JSON.stringify(data));
    }
    req.end();
  });
}

async function testLiveTransactions() {
  console.log('🔐 Testing Live Transactions with Session Authentication...\n');

  try {
    // Step 1: Login to get session cookie
    console.log('1. Logging in...');
    const loginOptions = {
      hostname: 'localhost',
      port: 5001,
      path: '/api/login',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      }
    };

    const loginResponse = await makeRequest(loginOptions, LOGIN_DATA);
    console.log(`   Status: ${loginResponse.statusCode}`);
    
    if (loginResponse.statusCode !== 200) {
      console.log('   Login failed:', loginResponse.data);
      return;
    }

    console.log('   ✅ Login successful');
    console.log('   Session Data:', JSON.stringify(loginResponse.data, null, 2));

    // Extract session cookie
    const cookies = loginResponse.headers['set-cookie'];
    if (!cookies) {
      console.log('   ❌ No session cookie received');
      return;
    }

    const sessionCookie = cookies.find(cookie => cookie.startsWith('connect.sid'));
    if (!sessionCookie) {
      console.log('   ❌ No session cookie found');
      return;
    }

    console.log('   Session Cookie:', sessionCookie.split(';')[0]);

    // Step 2: Test live transactions with session
    console.log('\n2. Testing live transactions...');
    const transactionsOptions = {
      hostname: 'localhost',
      port: 5001,
      path: '/api/cashflow/live-transactions?limit=10',
      method: 'GET',
      headers: {
        'Cookie': sessionCookie.split(';')[0]
      }
    };

    const transactionsResponse = await makeRequest(transactionsOptions);
    console.log(`   Status: ${transactionsResponse.statusCode}`);
    
    if (transactionsResponse.statusCode === 200) {
      console.log('   ✅ Live transactions successful');
      console.log('   Transactions:', JSON.stringify(transactionsResponse.data, null, 2));
    } else {
      console.log('   ❌ Live transactions failed:', transactionsResponse.data);
    }

    // Step 3: Test with specific branch
    console.log('\n3. Testing KAJIADO branch transactions...');
    const kajiadoOptions = {
      ...transactionsOptions,
      path: '/api/cashflow/live-transactions?branch=KAJIADO&limit=10'
    };

    const kajiadoResponse = await makeRequest(kajiadoOptions);
    console.log(`   Status: ${kajiadoResponse.statusCode}`);
    
    if (kajiadoResponse.statusCode === 200) {
      console.log('   ✅ KAJIADO transactions successful');
      console.log('   KAJIADO Transactions:', JSON.stringify(kajiadoResponse.data, null, 2));
    } else {
      console.log('   ❌ KAJIADO transactions failed:', kajiadoResponse.data);
    }

  } catch (error) {
    console.error('❌ Test failed:', error.message);
  }
}

// Run the test
testLiveTransactions();
