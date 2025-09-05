#!/usr/bin/env node

import { PostgresStorage } from './functions/_shared/storage.js';

// Mock environment for database connection
const mockEnv = {
  NEON_DATABASE_URL: process.env.NEON_DATABASE_URL || 'postgresql://user:pass@localhost/db'
};

async function debugOpeningBalances() {
  console.log('🔍 Debugging KAJIADO Opening Balance Issues...\n');
  
  try {
    const storage = new PostgresStorage(mockEnv);
    
    // Test 1: Get all opening balances
    console.log('📋 ALL OPENING BALANCES:');
    const allBalances = await storage.getOpeningBalances();
    console.log(`Total opening balance records: ${allBalances.length}`);
    
    // Test 2: Find all KAJIADO entries
    console.log('\n🏢 ALL KAJIADO ENTRIES:');
    const kajiadoEntries = allBalances.filter(b => b.branchName === 'KAJIADO');
    console.table(kajiadoEntries.map(b => ({
      ID: b.id,
      EntityUnit: b.entityUnit,
      Amount: b.amount,
      EffectiveDate: b.effectiveDate,
      CreatedAt: b.createdAt,
      CreatedBy: b.createdBy
    })));
    
    // Test 3: Get specific KAJIADO entity 28
    console.log('\n🎯 KAJIADO ENTITY 28 SPECIFIC:');
    const kajiadoUnit28 = await storage.getOpeningBalance('KAJIADO', 28);
    if (kajiadoUnit28) {
      console.log('✅ Found KAJIADO Unit 28:', kajiadoUnit28);
    } else {
      console.log('❌ No KAJIADO Unit 28 found!');
    }
    
    // Test 4: Calculate dynamic opening balance for today
    console.log('\n🧮 DYNAMIC OPENING BALANCE CALCULATION:');
    const today = new Date();
    const openingBalance = await storage.calculateDynamicOpeningBalance('KAJIADO', 28, today);
    console.log(`Today's calculated opening balance: ${openingBalance} KES`);
    
    // Test 5: Check yesterday's snapshots
    console.log('\n📸 YESTERDAY\'S SNAPSHOTS:');
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const yesterdayStr = yesterday.toISOString().split('T')[0];
    
    console.log(`Looking for snapshots on ${yesterdayStr}...`);
    
    // Direct SQL query to check daily snapshots
    if (storage.sql) {
      const snapshots = await storage.sql(`
        SELECT branch_name, entity_unit, closing_balance, snapshot_date, created_at
        FROM daily_snapshots 
        WHERE branch_name = 'KAJIADO'
        ORDER BY snapshot_date DESC, created_at DESC
        LIMIT 10
      `);
      
      console.log('Recent KAJIADO snapshots:');
      console.table(snapshots);
      
      // Check specifically for yesterday
      const yesterdaySnapshots = snapshots.filter(s => s.snapshot_date === yesterdayStr);
      if (yesterdaySnapshots.length > 0) {
        console.log(`\n✅ Found ${yesterdaySnapshots.length} snapshots for ${yesterdayStr}:`);
        console.table(yesterdaySnapshots);
      } else {
        console.log(`\n❌ No snapshots found for ${yesterdayStr}`);
      }
    }
    
    // Test 6: Identify the issue
    console.log('\n🚨 ISSUE ANALYSIS:');
    
    if (kajiadoEntries.length > 1) {
      console.log(`⚠️  WARNING: Found ${kajiadoEntries.length} KAJIADO entries (should only be 1 per entity unit)`);
      
      // Group by entity unit
      const byEntityUnit = kajiadoEntries.reduce((acc, entry) => {
        acc[entry.entityUnit] = acc[entry.entityUnit] || [];
        acc[entry.entityUnit].push(entry);
        return acc;
      }, {});
      
      console.log('\nGrouped by Entity Unit:');
      Object.entries(byEntityUnit).forEach(([unit, entries]) => {
        console.log(`  Unit ${unit}: ${entries.length} entries`);
        if (entries.length > 1) {
          console.log(`    🔥 DUPLICATE DETECTED for Unit ${unit}!`);
        }
      });
    }
    
    if (openingBalance < 0) {
      console.log(`🚨 CRITICAL: Opening balance is negative (${openingBalance} KES)`);
      console.log('   This suggests either:');
      console.log('   1. No valid opening balance found (defaulting to 0)');
      console.log('   2. Calculation error in cumulative balance');
      console.log('   3. Corrupted snapshot data');
    }
    
  } catch (error) {
    console.error('❌ Debug failed:', error.message);
    console.error('Stack:', error.stack);
  }
}

// Run the debug
debugOpeningBalances().then(() => {
  console.log('\n✅ Debug complete');
  process.exit(0);
}).catch(error => {
  console.error('❌ Debug script failed:', error);
  process.exit(1);
});

















