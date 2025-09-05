#!/usr/bin/env tsx

import 'dotenv/config';

if (typeof fetch === 'undefined') {
  const nodeFetch = await import('node-fetch');
  (global as any).fetch = (nodeFetch as any).default;
}

import { cemesApi } from './functions/_shared/cemes-api.js';
import { PostgresStorage } from './functions/_shared/storage.js';

async function debugInsertion() {
  console.log('🐛 DEBUGGING INSERTION PROCESS\n');
  
  if (!process.env.DATABASE_URL && !process.env.POSTGRES_URL) {
    console.error('❌ Missing DATABASE_URL or POSTGRES_URL');
    process.exit(1);
  }

  const env = { 
    POSTGRES_URL: process.env.POSTGRES_URL, 
    DATABASE_URL: process.env.DATABASE_URL 
  } as any;
  
  console.log('🔗 Database URL:', process.env.DATABASE_URL ? 'Set' : 'Not set');
  console.log('🔗 Postgres URL:', process.env.POSTGRES_URL ? 'Set' : 'Not set');
  
  const storage = new PostgresStorage(env);

  // Authenticate CEMES API
  console.log('\n🔐 Authenticating CEMES API...');
  const login = await cemesApi.login({ username: 'TestInvestor', password: '@Cemes2030.' });
  if (!login.success) {
    console.error('❌ CEMES API login failed:', login.error);
    process.exit(1);
  }
  console.log('✅ Authenticated');

  try {
    // Get July 28th KASARANI disbursements from CEMES API
    const date = '2025-07-28';
    const dayUTCNoon = new Date(`${date}T12:00:00Z`);
    
    console.log('\n📊 Fetching CEMES API data...');
    const externalRes = await cemesApi.getDisbursementsToday('KASARANI', dayUTCNoon, dayUTCNoon);
    
    if (!externalRes.success || !Array.isArray(externalRes.data)) {
      console.error('❌ Failed to fetch CEMES data:', externalRes.error);
      process.exit(1);
    }

    const externalData = externalRes.data;
    console.log(`✅ Found ${externalData.length} external records`);

    if (externalData.length === 0) {
      console.log('❌ No external data to work with');
      process.exit(1);
    }

    // Show first record structure
    console.log('\n🔍 First external record structure:');
    console.log(JSON.stringify(externalData[0], null, 2));

    // Convert to internal format with detailed logging
    console.log('\n🔄 Converting to internal format...');
    
    const convertedRecord = {
      branchName: externalData[0].branchName,
      transTime: new Date(externalData[0].transTime || externalData[0].disbursmentDate),
      disbursmentDate: new Date(externalData[0].disbursmentDate || externalData[0].transTime),
      entityUnit: Number(externalData[0].entityUnit || 0),
      memberId: externalData[0].memberId || `debug_${Date.now()}`,
      memberName: externalData[0].memberName || externalData[0].ro || 'Debug User',
      disbursedAmount: Number(externalData[0].disbursedAmount || externalData[0].transAmount || 0),
      transAmount: Number(externalData[0].transAmount || externalData[0].disbursedAmount || 0),
      mpesaCharges: Number(externalData[0].mpesaCharges || 0),
      loanId: externalData[0].loanId ? String(externalData[0].loanId) : `debug_loan_${Date.now()}`,
      apiSyncId: `debug_${Date.now()}`,
      dateStored: new Date(),
    };

    console.log('✅ Converted record:');
    console.log(JSON.stringify(convertedRecord, null, 2));

    // Try single insert with detailed error handling
    console.log('\n💾 Attempting single insert...');
    
    try {
      await storage.createDisbursement(convertedRecord);
      console.log('✅ Single insert successful!');
    } catch (insertError) {
      console.error('❌ Single insert failed:');
      console.error('Error message:', insertError instanceof Error ? insertError.message : insertError);
      console.error('Error details:', insertError);
      throw insertError;
    }

    // Verify the insert worked
    console.log('\n🔍 Verifying insertion...');
    const dayStart = new Date(`${date}T00:00:00.000Z`);
    const dayEnd = new Date(`${date}T23:59:59.999Z`);
    
    const verifyData = await storage.getDisbursements(dayStart, dayEnd, 'KASARANI');
    console.log(`✅ Verification: Found ${verifyData.length} disbursements`);
    console.log(`✅ Total: KES ${verifyData.reduce((sum, r) => sum + Number(r.disbursedAmount || 0), 0).toLocaleString()}`);

  } catch (error) {
    console.error('❌ Debug failed:', error);
    
    if (error instanceof Error) {
      console.error('Stack trace:', error.stack);
    }
  }
}

debugInsertion();
