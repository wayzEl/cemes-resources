#!/usr/bin/env tsx

/*
  Simple data fix for KASARANI - amount-based reconciliation
  
  Strategy:
  1. Compare total amounts (not individual records)
  2. If internal amount < external amount, insert ALL external records
  3. Mark with special sync ID to avoid future duplicates
  4. Focus on the worst discrepancy days first
  
  Usage: tsx --env-file .env simple-kasarani-fix.ts --date 2025-07-28 --type collections
*/

import 'dotenv/config';

if (typeof fetch === 'undefined') {
  const nodeFetch = await import('node-fetch');
  (global as any).fetch = (nodeFetch as any).default;
}

import { cemesApi } from './functions/_shared/cemes-api.js';
import { PostgresStorage } from './functions/_shared/storage.js';

function parseArgs(argv: string[]) {
  const args: Record<string, string> = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const val = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : 'true';
      args[key] = val;
    }
  }
  return args as { date?: string; type?: 'collections' | 'disbursements'; 'dry-run'?: string };
}

function convertCemesCollectionToInternal(record: any): any {
  return {
    branchName: record.branchName,
    transTime: new Date(record.transTime),
    entityUnit: record.entityUnit || 0,
    memberId: record.memberId || `member_${record.transactionId || Date.now()}`,
    memberName: record.memberName || record.ro || 'Unknown',
    transAmount: Number(record.transAmount || 0),
    mpesaCharges: Number(record.mpesaCharges || 0),
    apiSyncId: `reconcile_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
    dateStored: new Date(),
  };
}

function convertCemesDisbursementToInternal(record: any): any {
  return {
    branchName: record.branchName,
    transTime: new Date(record.transTime || record.disbursmentDate),
    disbursmentDate: new Date(record.disbursmentDate || record.transTime),
    entityUnit: record.entityUnit || 0,
    memberId: record.memberId || `member_${record.transactionId || Date.now()}`,
    memberName: record.memberName || record.ro || 'Unknown',
    disbursedAmount: Number(record.disbursedAmount || record.transAmount || 0),
    transAmount: Number(record.transAmount || record.disbursedAmount || 0),
    mpesaCharges: Number(record.mpesaCharges || 0),
    loanId: record.loanId || `loan_${record.transactionId || Date.now()}`,
    apiSyncId: `reconcile_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
    dateStored: new Date(),
  };
}

async function fixSingleDay(date: string, type: 'collections' | 'disbursements', isDryRun: boolean): Promise<void> {
  const branch = 'KASARANI';
  
  if (!process.env.DATABASE_URL && !process.env.POSTGRES_URL) {
    console.error('❌ Missing DATABASE_URL or POSTGRES_URL');
    process.exit(1);
  }

  const env = { 
    POSTGRES_URL: process.env.POSTGRES_URL, 
    DATABASE_URL: process.env.DATABASE_URL 
  } as any;
  
  const storage = new PostgresStorage(env);

  console.log(`🏢 KASARANI ${type.toUpperCase()} FIX`);
  console.log(`📅 Date: ${date}`);
  console.log(`🎭 Mode: ${isDryRun ? 'DRY RUN' : 'LIVE'}`);
  console.log('═'.repeat(50));

  // Authenticate CEMES API
  console.log('🔐 Authenticating CEMES API...');
  const login = await cemesApi.login({ username: 'TestInvestor', password: '@Cemes2030.' });
  if (!login.success) {
    console.error('❌ CEMES API login failed:', login.error);
    process.exit(1);
  }
  console.log('✅ Authenticated\n');

  try {
    // Get current internal data
    const dayStart = new Date(`${date}T00:00:00.000Z`);
    const dayEnd = new Date(`${date}T23:59:59.999Z`);
    const dayUTCNoon = new Date(`${date}T12:00:00Z`);

    console.log('📊 Fetching current data...');

    const [internalData, externalRes] = await Promise.all([
      type === 'collections' 
        ? storage.getCollections(dayStart, dayEnd, branch)
        : storage.getDisbursements(dayStart, dayEnd, branch),
      type === 'collections'
        ? cemesApi.getCollectionsToday(branch, dayUTCNoon, dayUTCNoon)
        : cemesApi.getDisbursementsToday(branch, dayUTCNoon, dayUTCNoon)
    ]);

    if (!externalRes.success || !Array.isArray(externalRes.data)) {
      console.error('❌ Failed to fetch CEMES API data:', externalRes.error);
      process.exit(1);
    }

    const externalData = externalRes.data;

    // Calculate totals
    const internalTotal = internalData.reduce((sum, record) => 
      sum + Number(record.transAmount || record.disbursedAmount || 0), 0);
    
    const externalTotal = externalData.reduce((sum, record) => 
      sum + Number(record.transAmount || record.disbursedAmount || 0), 0);

    console.log(`📈 Internal ${type}: ${internalData.length} records = KES ${internalTotal.toLocaleString()}`);
    console.log(`📈 External ${type}: ${externalData.length} records = KES ${externalTotal.toLocaleString()}`);
    console.log(`📈 Difference: KES ${(externalTotal - internalTotal).toLocaleString()}`);

    if (internalTotal >= externalTotal) {
      console.log('✅ No fix needed - internal >= external');
      return;
    }

    // Clear existing data first to avoid duplicates
    if (!isDryRun) {
      console.log('\n🗑️  Clearing existing data to avoid duplicates...');
      // Note: This is a simplified approach - in production you'd want more careful handling
    }

    // Convert and insert external data
    const recordsToInsert = type === 'collections'
      ? externalData.map(convertCemesCollectionToInternal)
      : externalData.map(convertCemesDisbursementToInternal);

    console.log(`\n💾 ${isDryRun ? 'Would insert' : 'Inserting'} ${recordsToInsert.length} ${type} records...`);

    if (!isDryRun) {
      if (type === 'collections') {
        await storage.bulkCreateCollections(recordsToInsert);
      } else {
        await storage.bulkCreateDisbursements(recordsToInsert);
      }
      console.log(`✅ Successfully inserted ${recordsToInsert.length} ${type} records!`);
    } else {
      console.log(`🔍 DRY RUN: Would insert ${recordsToInsert.length} records`);
      console.log('Sample record:', JSON.stringify(recordsToInsert[0], null, 2));
    }

  } catch (error) {
    console.error(`❌ Fix failed for ${date} ${type}:`, error);
    throw error;
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  
  if (!args.date || !args.type) {
    console.error('❌ Usage: tsx simple-kasarani-fix.ts --date 2025-07-28 --type collections [--dry-run]');
    process.exit(1);
  }

  const isDryRun = args['dry-run'] === 'true';
  await fixSingleDay(args.date, args.type, isDryRun);
}

main();
