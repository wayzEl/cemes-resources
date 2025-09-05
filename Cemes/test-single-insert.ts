#!/usr/bin/env tsx

import 'dotenv/config';
import { PostgresStorage } from './functions/_shared/storage.js';

async function testSingleInsert() {
  console.log('🧪 Testing single record insertion...\n');
  
  if (!process.env.DATABASE_URL && !process.env.POSTGRES_URL) {
    console.error('❌ Missing DATABASE_URL or POSTGRES_URL');
    process.exit(1);
  }

  const env = { 
    POSTGRES_URL: process.env.POSTGRES_URL, 
    DATABASE_URL: process.env.DATABASE_URL 
  } as any;
  
  const storage = new PostgresStorage(env);

  try {
    // Test single collection insert
    const testCollection = {
      branchName: 'KASARANI',
      transTime: new Date('2025-07-28T10:00:00.000Z'),
      entityUnit: 999,
      memberId: 'TEST123',
      memberName: 'Test Member',
      transAmount: 1000,
      mpesaCharges: 0,
      apiSyncId: `test_${Date.now()}`,
      dateStored: new Date(),
    };

    console.log('📊 Inserting test collection...');
    console.log('Data:', JSON.stringify(testCollection, null, 2));
    
    await storage.createCollection(testCollection);
    console.log('✅ Single collection insert successful!');

    // Test single disbursement insert
    const testDisbursement = {
      branchName: 'KASARANI',
      transTime: new Date('2025-07-28T10:00:00.000Z'),
      disbursmentDate: new Date('2025-07-28T10:00:00.000Z'),
      entityUnit: 999,
      memberId: 'TEST123',
      memberName: 'Test Member',
      disbursedAmount: 500,
      transAmount: 500,
      mpesaCharges: 0,
      loanId: 'LOAN123',
      apiSyncId: `test_disb_${Date.now()}`,
      dateStored: new Date(),
    };

    console.log('\n💰 Inserting test disbursement...');
    console.log('Data:', JSON.stringify(testDisbursement, null, 2));
    
    await storage.createDisbursement(testDisbursement);
    console.log('✅ Single disbursement insert successful!');

    // Now test bulk insert with the same data
    console.log('\n📦 Testing bulk insert...');
    
    const bulkCollections = [
      {
        ...testCollection,
        apiSyncId: `bulk_test_col_${Date.now()}`,
        transAmount: 2000,
      }
    ];

    const bulkDisbursements = [
      {
        ...testDisbursement,
        apiSyncId: `bulk_test_disb_${Date.now()}`,
        disbursedAmount: 1000,
        transAmount: 1000,
      }
    ];

    await storage.bulkCreateCollections(bulkCollections);
    console.log('✅ Bulk collections insert successful!');

    await storage.bulkCreateDisbursements(bulkDisbursements);
    console.log('✅ Bulk disbursements insert successful!');

    console.log('\n🎉 All insert methods working correctly!');

  } catch (error) {
    console.error('❌ Insert test failed:', error);
    
    if (error instanceof Error) {
      console.error('Error details:');
      console.error('- Message:', error.message);
      console.error('- Stack:', error.stack);
    }
    
    process.exit(1);
  }
}

testSingleInsert();
