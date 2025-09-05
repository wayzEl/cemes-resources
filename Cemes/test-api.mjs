

import fetch from 'node-fetch';

async function testGetBranches() {
  const baseUrl = 'https://api.cemesportal.com/api';
  const investorId = 35034;
  let authToken = null;

  // First, login to get a token
  try {
    const loginResponse = await fetch(`${baseUrl}/Franchise/User/Login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
      body: JSON.stringify({ username: "TestInvestor", password: "@Cemes2030." }),
    });

    if (loginResponse.ok) {
      const loginData = await loginResponse.json();
      authToken = loginData.token;
      console.log('Login successful, got token:', authToken);
    } else {
      console.error('Login failed:', loginResponse.status, await loginResponse.text());
      return;
    }
  } catch (error) {
    console.error('Error during login:', error);
    return;
  }

  // Then, call GetBranch
  try {
    console.log('\n--- Calling GetBranch ---');
    const response = await fetch(`${baseUrl}/Franchise/GetBranch`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        'Authorization': `Bearer ${authToken}`,
      },
      body: JSON.stringify({ investorId }),
    });

    console.log('GetBranch Status:', response.status);
    const responseBody = await response.text();
    console.log('GetBranch Body:', responseBody);

    try {
        const data = JSON.parse(responseBody);
        console.log('\n--- Parsed GetBranch Response ---');
        console.log(JSON.stringify(data, null, 2));

        if (data.data) {
            console.log('\nResponse seems to be wrapped in a "data" property.');
        } else if (Array.isArray(data)) {
            console.log('\nResponse seems to be a direct array.');
        }

    } catch (e) {
        console.error('\nCould not parse response as JSON.');
    }


  } catch (error) {
    console.error('\nError calling GetBranch:', error);
  }
}

testGetBranches();

