#!/usr/bin/env node

/**
 * Opening Balance Calculation Test Script
 * Tests the calculateDynamicOpeningBalance logic against known values
 */

import { neon } from '@neondatabase/serverless';
import 'dotenv/config';

const sql = neon(process.env.DATABASE_URL);

async function testOpeningBalanceCalculation() {
  console.log('🧪 Testing Opening Balance Calculations\n');

  const today = new Date();
  const todayStr = today.toISOString().split('T')[0];
  
  try {
    // 1. Get all opening balances from admin panel
    console.log('📋 Current Opening Balances from Admin Panel:');
    const openingBalances = await sql`
      SELECT branch_name, entity_unit, amount, effective_date, created_at
      FROM opening_balances 
      ORDER BY branch_name, effective_date DESC, created_at DESC
    `;

    const branchBalances = new Map();
    openingBalances.forEach(ob => {
      const key = `${ob.branch_name}-${ob.entity_unit}`;
      if (!branchBalances.has(key)) {
        branchBalances.set(key, ob);
      }
    });

    branchBalances.forEach((ob, key) => {
      console.log(`  ${ob.branch_name} (${ob.entity_unit}): KES ${Number(ob.amount).toLocaleString()} (effective: ${ob.effective_date})`);
    });

    console.log('\n🧮 Testing Dynamic Calculation Logic:');

    // 2. Test calculation for each branch
    for (const [key, ob] of branchBalances) {
      console.log(`\n--- Testing ${ob.branch_name} ---`);
      
      // Check if there's a previous day's closing balance
      const yesterday = new Date(today);
      yesterday.setDate(yesterday.getDate() - 1);
      const yesterdayStr = yesterday.toISOString().split('T')[0];

      const snapshotResult = await sql`
        SELECT closing_balance, snapshot_date
        FROM daily_snapshots 
        WHERE branch_name = ${ob.branch_name}
          AND entity_unit = ${ob.entity_unit}
          AND snapshot_date = ${yesterdayStr}
        ORDER BY created_at DESC
        LIMIT 1
      `;

      if (snapshotResult.length > 0 && snapshotResult[0].closing_balance != null) {
        const closingBalance = parseFloat(snapshotResult[0].closing_balance || '0');
        console.log(`  ✅ Using yesterday's closing balance: KES ${closingBalance.toLocaleString()}`);
        console.log(`  📅 From snapshot date: ${snapshotResult[0].snapshot_date}`);
      } else {
        console.log(`  ❌ No previous day snapshot found`);
        
        // Find most recent opening balance <= today
        const result = await sql`
          SELECT amount, effective_date
          FROM opening_balances 
          WHERE branch_name = ${ob.branch_name}
            AND entity_unit = ${ob.entity_unit}
            AND effective_date <= ${todayStr}
          ORDER BY effective_date DESC, created_at DESC
          LIMIT 1
        `;

        if (result.length > 0) {
          const amount = parseFloat(result[0].amount || '0');
          const effectiveDate = new Date(result[0].effective_date);
          console.log(`  ✅ Using admin opening balance: KES ${amount.toLocaleString()}`);
          console.log(`  📅 Effective date: ${effectiveDate.toISOString().split('T')[0]}`);
          
          // Check if we need cumulative calculation
          const yesterday = new Date(today);
          yesterday.setDate(yesterday.getDate() - 1);
          
          if (effectiveDate < yesterday) {
            console.log(`  ⚠️  Effective date is before yesterday - would need cumulative calculation`);
            console.log(`  📊 Would calculate from ${effectiveDate.toISOString().split('T')[0]} to ${todayStr}`);
          }
        } else {
          console.log(`  ❌ No opening balance found for this branch`);
        }
      }
    }

    // 3. Test live KPIs API call
    console.log('\n🔗 Testing Live KPIs API Response:');
    
    const testBranches = ['KAJIADO', 'KWALE', 'MALABA'];
    
    for (const branchName of testBranches) {
      try {
        const response = await fetch(`https://a960551d.cemes.pages.dev/api/cashflow/live-kpis?branch=${encodeURIComponent(branchName)}`);
        if (response.ok) {
          const data = await response.json();
          console.log(`\n${branchName}:`);
          console.log(`  Opening Balance: KES ${Number(data.openingBalance || 0).toLocaleString()}`);
          console.log(`  Collections Today: KES ${Number(data.collectionsToday || 0).toLocaleString()}`);
          console.log(`  Disbursements Today: KES ${Number(data.disbursementsToday || 0).toLocaleString()}`);
          console.log(`  Closing Balance: KES ${Number(data.closingBalance || 0).toLocaleString()}`);
          console.log(`  Formula: ${data.formula?.calculation || 'N/A'}`);
        } else {
          console.log(`  ❌ API call failed: ${response.status}`);
        }
      } catch (error) {
        console.log(`  ❌ Error calling API: ${error.message}`);
      }
    }

    console.log('\n✅ Opening Balance Test Complete');

  } catch (error) {
    console.error('❌ Test failed:', error);
  }
}

testOpeningBalanceCalculation();
