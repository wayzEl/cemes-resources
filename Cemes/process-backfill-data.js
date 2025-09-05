#!/usr/bin/env tsx
import { storage } from './server/storage.js';
import { pool } from './server/db.js';
import { cemesApi } from './server/cemes-api.js';
import fs from 'fs/promises';
import path from 'path';

const DATA_DIR = 'temp_backfill_data';



async function buildBranchMap() {
  console.log('Building a comprehensive map of all branches and their entity units...');
  const branchMap = new Map();
  const files = await fs.readdir(DATA_DIR);

  for (const file of files) {
    if (path.extname(file) !== '.json') continue;
    const filePath = path.join(DATA_DIR, file);
    const fileContent = await fs.readFile(filePath, 'utf-8');
    const dailyData = JSON.parse(fileContent);

    const allTransactions = [...dailyData.collections, ...dailyData.disbursements, ...dailyData.withdrawals];

    for (const trx of allTransactions) {
      if (trx.branchName && trx.entityUnit && !branchMap.has(trx.branchName)) {
        branchMap.set(trx.branchName, trx.entityUnit);
      }
    }
  }
  console.log(`Built map with ${branchMap.size} unique branches.`);
  return branchMap;
}

async function processAndStoreBackfillData() {
  console.log('Starting data processing and database insertion...');

  try {
    const branchMap = await buildBranchMap();
    const files = await fs.readdir(DATA_DIR);
    files.sort(); // Process files in chronological order

    for (const file of files) {
      if (path.extname(file) !== '.json') continue;

      const filePath = path.join(DATA_DIR, file);
      const fileContent = await fs.readFile(filePath, 'utf-8');
      const dailyData = JSON.parse(fileContent);
      const date = new Date(dailyData.date);

      console.log(`Processing data for ${dailyData.date}...`);

      for (const [branchName, entityUnit] of branchMap.entries()) {
        const existingEntry = await storage.getCashFlowEntryByBranchAndDate(branchName, date);
        if (existingEntry) {
          console.log(`Skipping insertion for ${branchName} on ${dailyData.date} as it already exists.`);
          continue;
        }

        const branchCollections = dailyData.collections.filter(t => t.branchName === branchName);
        const branchDisbursements = dailyData.disbursements.filter(t => t.branchName === branchName);
        const branchWithdrawals = dailyData.withdrawals.filter(t => t.branchName === branchName);

        const collectionsTotal = branchCollections.reduce((sum, t) => sum + (t.transAmount || 0), 0);
        const disbursementsTotal = branchDisbursements.reduce((sum, t) => sum + (t.disbursedAmount || 0), 0);
        const transactionCharges = branchDisbursements.reduce((sum, t) => sum + (t.mpesaCharges || 0), 0) +
                                   branchWithdrawals.reduce((sum, t) => sum + (t.mpesaCharges || 0), 0);
        const netCashFlow = collectionsTotal - disbursementsTotal;

        const openingBalance = await storage.calculateDynamicOpeningBalance(branchName, entityUnit, date);
        const closingBalance = openingBalance + netCashFlow - transactionCharges;

        const entryToInsert = {
          date,
          type: 'daily_snapshot',
          amount: netCashFlow.toString(),
          description: `Daily snapshot for ${branchName}`,
          category: 'operational',
          branchName: branchName,
          entityUnit: entityUnit,
          closingBalance: closingBalance.toString(),
          meta: {
            collections: collectionsTotal,
            disbursements: disbursementsTotal,
            transactionCharges,
          },
        };

        console.log(`Inserting for ${branchName} on ${dailyData.date}: ${disbursementsTotal} disbursements`);
        await storage.createCashFlowEntry(entryToInsert);
      }
    }

    console.log('All files processed. Closing database connection.');
    await pool.end();
    process.exit(0);
  } catch (error) {
    console.error('Failed to process and store historical data:', error);
    await pool.end();
    process.exit(1);
  }
}



processAndStoreBackfillData();
