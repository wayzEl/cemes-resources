import { cemesApi } from './server/cemes-api.js';

async function testLogin() {
  console.log('Testing Cemes API login...');
  const credentials = {
    username: 'TestInvestor',
    password: '@Cemes2030.'
  };
  const result = await cemesApi.login(credentials);
  console.log('Login result:', result);
}

testLogin();