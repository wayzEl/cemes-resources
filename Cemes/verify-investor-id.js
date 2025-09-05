#!/usr/bin/env tsx
import { cemesApi } from './server/cemes-api.js';
import { pool } from './server/db.js';

async function verifyInvestorId() {
  console.log('--- Verifying Investor ID ---');
  try {
    console.log(`The Investor ID currently configured in the Cemes API client is: ${cemesApi.investorId}`);
    
    console.log('\nMaking a live API call to confirm...');
    await cemesApi.initialize();
    const collectionsResult = await cemesApi.getCollectionsToday('KWALE', new Date(), new Date());

    if (collectionsResult.success) {
      console.log('✅ Live API call was successful using this Investor ID.');
    } else {
      console.error('❌ Live API call failed:', collectionsResult.error);
    }

  } catch (error) {
    console.error('An error occurred during verification:', error);
  } finally {
    await pool.end();
    process.exit(0);
  }
}

verifyInvestorId();

