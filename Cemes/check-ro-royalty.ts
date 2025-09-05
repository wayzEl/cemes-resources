#!/usr/bin/env tsx

import 'dotenv/config';

if (typeof fetch === 'undefined') {
  const nodeFetch = await import('node-fetch');
  (global as any).fetch = (nodeFetch as any).default;
}

import { cemesApi } from './functions/_shared/cemes-api.js';

async function checkROData() {
  console.log('🔍 CHECKING RO ROYALTY/COMMISSION DATA\n');

  // Authenticate CEMES API
  console.log('🔐 Authenticating CEMES API...');
  const login = await cemesApi.login({ username: 'TestInvestor', password: '@Cemes2030.' });
  if (!login.success) {
    console.error('❌ CEMES API login failed:', login.error);
    process.exit(1);
  }
  console.log('✅ Authenticated\n');

  try {
    // Check RO royalty data
    console.log('👑 Fetching RO Royalty data...');
    const royaltyRes = await cemesApi.getRoyaltyPerInvestor();
    
    if (royaltyRes.success) {
      console.log('✅ Royalty API successful!');
      console.log('📊 Data type:', Array.isArray(royaltyRes.data) ? 'Array' : typeof royaltyRes.data);
      
      if (Array.isArray(royaltyRes.data) && royaltyRes.data.length > 0) {
        console.log(`📈 Records found: ${royaltyRes.data.length}`);
        console.log('\n🔍 Sample royalty record:');
        console.log(JSON.stringify(royaltyRes.data[0], null, 2));
        
        // Show all available fields
        console.log('\n📋 Available royalty fields:');
        Object.keys(royaltyRes.data[0]).forEach(key => {
          console.log(`   - ${key}: ${typeof royaltyRes.data[0][key]} = ${royaltyRes.data[0][key]}`);
        });
      } else {
        console.log('❌ No royalty records found');
        console.log('Response data:', royaltyRes.data);
      }
    } else {
      console.log('❌ Royalty API failed:', royaltyRes.error);
    }

    // Check recent collections to see RO data structure
    console.log('\n📊 Sample Collections RO Data:');
    const collectionsRes = await cemesApi.getCollectionsToday();
    
    if (collectionsRes.success && Array.isArray(collectionsRes.data) && collectionsRes.data.length > 0) {
      const sampleCollection = collectionsRes.data[0];
      console.log('🔍 Sample collection with RO data:');
      console.log(JSON.stringify(sampleCollection, null, 2));
      
      console.log('\n👤 RO-related fields in collections:');
      Object.keys(sampleCollection).forEach(key => {
        if (key.toLowerCase().includes('ro') || key.toLowerCase().includes('officer') || key.toLowerCase().includes('agent')) {
          console.log(`   ✅ ${key}: ${sampleCollection[key]}`);
        }
      });
    }

    // Check disbursements for RO data
    console.log('\n💰 Sample Disbursements RO Data:');
    const disbursementsRes = await cemesApi.getDisbursementsToday();
    
    if (disbursementsRes.success && Array.isArray(disbursementsRes.data) && disbursementsRes.data.length > 0) {
      const sampleDisbursement = disbursementsRes.data[0];
      console.log('🔍 Sample disbursement with RO data:');
      console.log(JSON.stringify(sampleDisbursement, null, 2));
      
      console.log('\n👤 RO-related fields in disbursements:');
      Object.keys(sampleDisbursement).forEach(key => {
        if (key.toLowerCase().includes('ro') || key.toLowerCase().includes('officer') || key.toLowerCase().includes('agent') || key.toLowerCase().includes('commission')) {
          console.log(`   ✅ ${key}: ${sampleDisbursement[key]}`);
        }
      });
    }

  } catch (error) {
    console.error('❌ RO data check failed:', error);
  }
}

checkROData();
