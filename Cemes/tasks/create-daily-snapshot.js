#!/usr/bin/env node

import { cemesApi } from '../functions/_shared/cemes-api.ts';
import { D1Storage } from '../functions/_shared/storage.ts';
import { drizzle } from 'drizzle-orm/d1';
import { createD1 } from 'drizzle-orm/d1/driver.js';
import 'dotenv/config';

async function createSnapshotForDate(date) {
  console.log(`🔄 Creating snapshot for ${date.toISOString().split('T')[0]}...`);
  
  try {
    const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
    const databaseId = process.env.CLOUDFLARE_DATABASE_ID;
    const token = process.env.CLOUDFLARE_API_TOKEN;

    if (!accountId || !databaseId || !token) {
      throw new Error("Missing Cloudflare credentials. Please set CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_DATABASE_ID, and CLOUDFLARE_API_TOKEN in your environment.");
    }

    const db = drizzle(createD1({ accountId, databaseId, token }));
    const storage = new D1Storage(db);

    const loginResponse = await cemesApi.login({ username: "TestInvestor", password: "@Cemes2030." });
    if (!loginResponse.success || !loginResponse.data) {
      throw new Error("Login failed");
    }
    cemesApi.userId = loginResponse.data.userDataViewModel.userId;
    
    const startOfDay = new Date(date);
    startOfDay.setHours(0, 0, 0, 0);
    const endOfDay = new Date(date);
    endOfDay.setHours(23, 59, 59, 999);

    const branches = await storage.getAllBranches();

    for (const branch of branches) {
      console.log(`  - Processing branch: ${branch.branchName}`);
      
      const [collectionsResult, disbursementsResult, withdrawalsResult] = await Promise.all([
        cemesApi.getCollectionsToday(branch.branchName, startOfDay, endOfDay),
        cemesApi.getDisbursementsToday(branch.branchName, startOfDay, endOfDay),
        cemesApi.getInvestorWithdrawalsDaily(branch.branchName, startOfDay, endOfDay)
      ]);

      const collections = collectionsResult.data || [];
      const disbursements = disbursementsResult.data || [];
      const withdrawals = withdrawalsResult.data || [];

      const collectionsTotal = collections.reduce((sum, t) => sum + (t.transAmount || 0), 0);
      const disbursementsTotal = disbursements.reduce((sum, t) => sum + (t.disbursedAmount || t.transAmount || 0), 0);
      const withdrawalsTotal = withdrawals.reduce((sum, w) => sum + (w.amount || 0), 0);
      const netCashFlow = collectionsTotal - disbursementsTotal - withdrawalsTotal;
      
      const openingBalance = await storage.calculateDynamicOpeningBalance(branch.branchName, branch.entityUnit, startOfDay);
      const closingBalance = openingBalance + netCashFlow;

      await storage.createDailySnapshot({
        snapshotDate: date.toISOString().split('T')[0],
        branchName: branch.branchName,
        entityUnit: branch.entityUnit,
        collections: collectionsTotal,
        disbursements: disbursementsTotal,
        withdrawals: withdrawalsTotal,
        netCashFlow,
        closingBalance,
        status: 'completed',
        createdAt: new Date().getTime()
      });
      console.log(`    ✅ Snapshot stored for ${branch.branchName}`);
    }

  } catch (error) {
    console.error(`❌ Snapshot failed for ${date.toISOString().split('T')[0]}:`, error.message);
    process.exit(1);
  }
}

const dateArg = process.argv.find(arg => arg.startsWith('--date='));
const targetDate = dateArg ? new Date(dateArg.split('=')[1]) : new Date();

createSnapshotForDate(targetDate).then(() => {
  console.log('\n🎉 Daily snapshot process completed!');
  process.exit(0);
});