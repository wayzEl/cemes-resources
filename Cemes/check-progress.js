#!/usr/bin/env tsx
import { db, pool } from './server/db.js';
import { cashFlowEntries } from './shared/schema.js';
import { count } from 'drizzle-orm';
import fs from 'fs/promises';
import path from 'path';

const DATA_DIR = 'temp_backfill_data';

async function checkProgress() {
  console.log('--- Checking Data Processing Progress ---');
  try {
    // 1. Count the total number of records that should be processed
    const files = await fs.readdir(DATA_DIR);
    const totalDays = files.filter(f => f.endsWith('.json')).length;
    
    // We need to get the real number of branches from the data
    const branchMap = new Map();
    for (const file of files) {
      if (path.extname(file) !== '.json') continue;
      const filePath = path.join(DATA_DIR, file);
      const fileContent = await fs.readFile(filePath, 'utf-8');
      const dailyData = JSON.parse(fileContent);
      const allTransactions = [...dailyData.collections, ...dailyData.disbursements, ...dailyData.withdrawals];
      for (const trx of allTransactions) {
        if (trx.branchName && !branchMap.has(trx.branchName)) {
          branchMap.set(trx.branchName, true);
        }
      }
    }
    const totalBranches = branchMap.size;
    const totalExpectedRecords = totalDays * totalBranches;

    // 2. Count the number of records already in the database
    const result = await db.select({ value: count() }).from(cashFlowEntries);
    const currentRecordCount = result[0].value;

    // 3. Calculate the percentage remaining
    const percentageComplete = (currentRecordCount / totalExpectedRecords) * 100;
    const percentageRemaining = 100 - percentageComplete;

    console.log(`\nTotal Expected Records: ${totalExpectedRecords} (${totalBranches} branches x ${totalDays} days)`);
    console.log(`Current Records in Database: ${currentRecordCount}`);
    console.log(`\nProgress: ${percentageComplete.toFixed(2)}% complete.`);
    console.log(`Approximately ${percentageRemaining.toFixed(2)}% remaining.`);
    
  } catch (error) {
    console.error('An error occurred while checking progress:', error);
  } finally {
    await pool.end();
    process.exit(0);
  }
}

checkProgress();
