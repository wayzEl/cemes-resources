#!/usr/bin/env node

import { cemesApi } from './functions/_shared/cemes-api.js';
import { D1Storage } from './functions/_shared/storage.js';
import { drizzle } from 'drizzle-orm/d1';
import { createD1 } from 'drizzle-orm/d1/driver.js';
import 'dotenv/config';

async function syncTodaysTransactions() {
  console.log('🔄 Syncing today\'s individual transactions...');
  
  try {
    const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
    const databaseId = process.env.CLOUDFLARE_DATABASE_ID;
    const token = process.env.CLOUDFLARE_API_TOKEN;

    if (!accountId || !databaseId || !token) {
      throw new Error("Missing Cloudflare credentials. Please set CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_DATABASE_ID, and CLOUDFLARE_API_TOKEN in your environment.");
    }

    const db = drizzle(createD1({
      accountId,
      databaseId,
      token,
    }));
    const storage = new D1Storage(db);

    // Login to Cemes API
    const loginResponse = await cemesApi.login({ username: "TestInvestor", password: "@Cemes2030." });
    if (!loginResponse.success || !loginResponse.data) {
      throw new Error("Login failed");
    }
    
    cemesApi.userId = loginResponse.data.userDataViewModel.userId;
    console.log(`✅ Logged in as investor ID: ${cemesApi.userId}`);
    
    const today = new Date();
    
    // Fetch today\'s collections and disbursements
    console.log('\n📥 Fetching today\'s collections...');
    const collectionsResult = await cemesApi.getCollectionsToday(undefined, today, today);
    
    console.log('\n📥 Fetching today\'s disbursements...');
    const disbursementsResult = await cemesApi.getDisbursementsToday(undefined, today, today);
    
    if (!collectionsResult.success || !disbursementsResult.success) {
      throw new Error("Failed to fetch transactions data");
    }
    
    const collections = collectionsResult.data || [];
    const disbursements = disbursementsResult.data || [];
    
    console.log(`📊 Found ${collections.length} collections and ${disbursements.length} disbursements for today`);
    
    // Store collections
    let collectionsStored = 0;
    const totalCollections = collections.length;
    for (let i = 0; i < totalCollections; i++) {
      const collection = collections[i];
      try {
        await storage.createCollection({
          entityUnit: collection.entityUnit,
          ro: collection.ro,
          branchName: collection.branchName,
          transAmount: collection.transAmount,
          transTime: new Date(collection.transTime).getTime(),
          loanId: collection.loanId,
          apiSyncId: `${collection.entityUnit}-${collection.transTime}-${collection.transAmount}`,
        });
        collectionsStored++;
      } catch (error) {
        // Skip duplicates
        if (!error.message.includes('duplicate') && !error.message.includes('unique')) {
          console.error(`Error storing collection:`, error.message);
        }
      }
      const progress = Math.round(((i + 1) / totalCollections) * 100);
      process.stdout.write(`\rStoring collections: ${progress}% (${i + 1}/${totalCollections})`);
    }
    process.stdout.write('\n');
    
    // Store disbursements  
    let disbursementsStored = 0;
    const totalDisbursements = disbursements.length;
    for (let i = 0; i < totalDisbursements; i++) {
      const disbursement = disbursements[i];
      try {
        await storage.createDisbursement({
          entityUnit: disbursement.entityUnit,
          ro: disbursement.ro,
          branchName: disbursement.branchName,
          transAmount: disbursement.transAmount || 0,
          transTime: new Date(disbursement.disbursmentDate || disbursement.transTime).getTime(),
          loanId: disbursement.loanId,
          disbursedAmount: disbursement.disbursedAmount,
          mpesaCharges: disbursement.mpesaCharges || 0,
          disbursmentDate: disbursement.disbursmentDate ? new Date(disbursement.disbursmentDate).getTime() : null,
          apiSyncId: `${disbursement.entityUnit}-${disbursement.disbursmentDate || disbursement.transTime}-${disbursement.disbursedAmount || disbursement.transAmount}`,
        });
        disbursementsStored++;
      } catch (error) {
        // Skip duplicates
        if (!error.message.includes('duplicate') && !error.message.includes('unique')) {
          console.error(`Error storing disbursement:`, error.message);
        }
      }
      const progress = Math.round(((i + 1) / totalDisbursements) * 100);
      process.stdout.write(`\rStoring disbursements: ${progress}% (${i + 1}/${totalDisbursements})`);
    }
    process.stdout.write('\n');
    
    console.log(`\n✅ Successfully synced:`);
    console.log(`   📥 ${collectionsStored} new collections stored`);
    console.log(`   📤 ${disbursementsStored} new disbursements stored`);
    
  } catch (error) {
    console.error('❌ Sync failed:', error.message);
    process.exit(1);
  }
}

syncTodaysTransactions().then(() => {
  console.log('\n🎉 Transaction sync completed!');
  process.exit(0);
});
