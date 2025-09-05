#!/usr/bin/env node

import { neon } from '@neondatabase/serverless';
import dotenv from 'dotenv';
dotenv.config();

class KasaraniBalanceValidator {
  constructor() {
    const POSTGRES_URL = process.env.POSTGRES_URL || process.env.DATABASE_URL;
    if (!POSTGRES_URL) {
      throw new Error('POSTGRES_URL or DATABASE_URL environment variable is required');
    }
    this.sql = neon(POSTGRES_URL);
  }

  async validateKasaraniOpeningBalance() {
    console.log('🔍 Investigating KASARANI branch opening balance of -3,132,313 KES\n');

    // Check KASARANI in opening_balances table
    const openingBalances = await this.sql(`
      SELECT 
        id,
        branch_name,
        entity_unit,
        amount,
        effective_date,
        created_at
      FROM opening_balances 
      WHERE branch_name ILIKE '%KASARANI%'
      ORDER BY effective_date DESC, created_at DESC
    `);

    console.log('📊 KASARANI Opening Balance Records:');
    if (openingBalances.length === 0) {
      console.log('   No opening balance records found for KASARANI');
    } else {
      console.log('ID'.padEnd(6) + 'Entity Unit'.padEnd(12) + 'Amount'.padEnd(15) + 'Effective Date'.padEnd(15) + 'Created');
      console.log('-'.repeat(70));
      openingBalances.forEach(ob => {
        const amount = Math.round(ob.amount).toLocaleString();
        const effectiveDate = String(ob.effective_date).substring(0, 10);
        const createdDate = String(ob.created_at).substring(0, 10);
        console.log(
          String(ob.id).padEnd(6) +
          String(ob.entity_unit).padEnd(12) +
          amount.padEnd(15) +
          effectiveDate.padEnd(15) +
          createdDate
        );
      });
    }

    // Check KASARANI in daily_snapshots
    const dailySnapshots = await this.sql(`
      SELECT 
        branch_name,
        entity_unit,
        snapshot_date::date,
        opening_balance,
        collections,
        disbursements,
        net_cash_flow,
        closing_balance
      FROM daily_snapshots 
      WHERE branch_name ILIKE '%KASARANI%'
        AND snapshot_date::date >= '2025-08-15'
      ORDER BY snapshot_date DESC
    `);

    console.log('\n📊 KASARANI Daily Snapshots (Recent):');
    if (dailySnapshots.length === 0) {
      console.log('   No daily snapshot records found for KASARANI');
    } else {
      console.log('Date'.padEnd(12) + 'Unit'.padEnd(6) + 'Opening'.padEnd(12) + 'Collections'.padEnd(12) + 'Disbursements'.padEnd(14) + 'Closing');
      console.log('-'.repeat(70));
      dailySnapshots.forEach(ds => {
        const date = String(ds.snapshot_date).substring(0, 10);
        const opening = Math.round(ds.opening_balance || 0).toLocaleString();
        const collections = Math.round(ds.collections || 0).toLocaleString();
        const disbursements = Math.round(ds.disbursements || 0).toLocaleString();
        const closing = Math.round(ds.closing_balance || 0).toLocaleString();
        console.log(
          date.padEnd(12) +
          String(ds.entity_unit).padEnd(6) +
          opening.padEnd(12) +
          collections.padEnd(12) +
          disbursements.padEnd(14) +
          closing
        );
      });
    }

    // Check for calculation consistency
    console.log('\n🔍 Balance Calculation Analysis:');
    const calculationCheck = await this.sql(`
      SELECT 
        snapshot_date::date,
        opening_balance,
        collections,
        disbursements,
        withdrawals,
        net_cash_flow,
        closing_balance,
        (opening_balance + net_cash_flow) as calculated_closing,
        ABS(closing_balance - (opening_balance + net_cash_flow)) as difference
      FROM daily_snapshots 
      WHERE branch_name ILIKE '%KASARANI%'
        AND snapshot_date::date >= '2025-08-15'
      ORDER BY snapshot_date DESC
    `);

    if (calculationCheck.length > 0) {
      console.log('Date'.padEnd(12) + 'Opening'.padEnd(12) + 'Net Flow'.padEnd(12) + 'Actual Closing'.padEnd(15) + 'Calc Closing'.padEnd(15) + 'Difference');
      console.log('-'.repeat(85));
      calculationCheck.forEach(calc => {
        const date = String(calc.snapshot_date).substring(0, 10);
        const opening = Math.round(calc.opening_balance || 0).toLocaleString();
        const netFlow = Math.round(calc.net_cash_flow || 0).toLocaleString();
        const actualClosing = Math.round(calc.closing_balance || 0).toLocaleString();
        const calcClosing = Math.round(calc.calculated_closing || 0).toLocaleString();
        const diff = Math.round(calc.difference || 0);
        const status = diff < 1 ? '✅' : '❌';
        
        console.log(
          date.padEnd(12) +
          opening.padEnd(12) +
          netFlow.padEnd(12) +
          actualClosing.padEnd(15) +
          calcClosing.padEnd(15) +
          `${status} ${diff}`
        );
      });
    }

    // Check historical balance trend
    console.log('\n📈 Historical Balance Trend:');
    const historicalData = await this.sql(`
      SELECT 
        snapshot_date::date,
        opening_balance,
        closing_balance,
        collections,
        disbursements
      FROM daily_snapshots 
      WHERE branch_name ILIKE '%KASARANI%'
        AND snapshot_date::date >= '2025-08-01'
      ORDER BY snapshot_date ASC
      LIMIT 10
    `);

    if (historicalData.length > 0) {
      console.log('Date'.padEnd(12) + 'Opening'.padEnd(12) + 'Closing'.padEnd(12) + 'Collections'.padEnd(12) + 'Disbursements');
      console.log('-'.repeat(65));
      historicalData.forEach(hist => {
        const date = String(hist.snapshot_date).substring(0, 10);
        const opening = Math.round(hist.opening_balance || 0).toLocaleString();
        const closing = Math.round(hist.closing_balance || 0).toLocaleString();
        const collections = Math.round(hist.collections || 0).toLocaleString();
        const disbursements = Math.round(hist.disbursements || 0).toLocaleString();
        
        console.log(
          date.padEnd(12) +
          opening.padEnd(12) +
          closing.padEnd(12) +
          collections.padEnd(12) +
          disbursements
        );
      });
    }

    return {
      openingBalanceRecords: openingBalances.length,
      dailySnapshotRecords: dailySnapshots.length,
      hasNegativeBalance: openingBalances.some(ob => ob.amount < 0),
      negativeAmount: openingBalances.find(ob => ob.amount < 0)?.amount || null
    };
  }

  async checkEntityUnitMapping() {
    console.log('\n🔍 KASARANI Entity Unit Mapping:');
    
    // Check what entity unit KASARANI should have according to API
    const correctMappings = [
      {"unitTitle":"KASARANI","unitId":162,"entity":2}
    ];

    console.log('According to CEMES API:');
    console.log('   KASARANI should have entity unit: 162');

    // Check current database mapping
    const currentMapping = await this.sql(`
      SELECT DISTINCT branch_name, entity_unit
      FROM daily_snapshots 
      WHERE branch_name ILIKE '%KASARANI%'
      ORDER BY entity_unit
    `);

    console.log('\nCurrent database mappings:');
    currentMapping.forEach(mapping => {
      const status = mapping.entity_unit === 162 ? '✅' : '❌';
      console.log(`   ${status} ${mapping.branch_name}: entity unit ${mapping.entity_unit}`);
    });

    return currentMapping;
  }

  async investigateNegativeBalance() {
    console.log('\n🚨 Negative Balance Investigation:');
    
    // Check if this is a legitimate negative balance or data error
    const negativeBalanceAnalysis = await this.sql(`
      SELECT 
        branch_name,
        entity_unit,
        amount,
        effective_date,
        created_at
      FROM opening_balances 
      WHERE branch_name ILIKE '%KASARANI%'
        AND amount < 0
      ORDER BY created_at DESC
    `);

    if (negativeBalanceAnalysis.length > 0) {
      console.log('Found negative opening balance records:');
      negativeBalanceAnalysis.forEach(record => {
        console.log(`   ${record.branch_name}: ${Math.round(record.amount).toLocaleString()} KES`);
        console.log(`   Effective Date: ${String(record.effective_date).substring(0, 10)}`);
        console.log(`   Created: ${String(record.created_at).substring(0, 19)}`);
      });

      // Check if this matches any closing balances from previous periods
      console.log('\n🔍 Checking if negative balance matches previous closing balance:');
      const previousClosing = await this.sql(`
        SELECT 
          snapshot_date::date,
          closing_balance
        FROM daily_snapshots 
        WHERE branch_name ILIKE '%KASARANI%'
          AND snapshot_date::date < '2025-08-20'
          AND ABS(closing_balance - (-3132313)) < 1000
        ORDER BY snapshot_date DESC
        LIMIT 5
      `);

      if (previousClosing.length > 0) {
        console.log('   Found matching previous closing balances:');
        previousClosing.forEach(prev => {
          console.log(`   ${String(prev.snapshot_date).substring(0, 10)}: ${Math.round(prev.closing_balance).toLocaleString()} KES`);
        });
      } else {
        console.log('   No matching previous closing balances found');
      }
    }

    return negativeBalanceAnalysis;
  }

  async run() {
    try {
      console.log('🚀 KASARANI Opening Balance Validation\n');
      console.log('=' .repeat(50));

      const validation = await this.validateKasaraniOpeningBalance();
      await this.checkEntityUnitMapping();
      const negativeAnalysis = await this.investigateNegativeBalance();

      console.log('\n' + '=' .repeat(50));
      console.log('📊 VALIDATION SUMMARY:');
      console.log(`   Opening balance records: ${validation.openingBalanceRecords}`);
      console.log(`   Daily snapshot records: ${validation.dailySnapshotRecords}`);
      console.log(`   Has negative balance: ${validation.hasNegativeBalance ? 'YES' : 'NO'}`);
      
      if (validation.hasNegativeBalance) {
        console.log(`   Negative amount: ${Math.round(validation.negativeAmount).toLocaleString()} KES`);
      }

      console.log('\n🎯 RECOMMENDATIONS:');
      if (validation.hasNegativeBalance) {
        console.log('   1. Verify if -3,132,313 KES is a legitimate negative opening balance');
        console.log('   2. Check with branch management for confirmation');
        console.log('   3. Consider if this represents an overdraft or liability');
        console.log('   4. Ensure calculations are working correctly with negative values');
      } else {
        console.log('   ✅ No issues found with KASARANI opening balance');
      }

    } catch (error) {
      console.error('❌ Error:', error);
      process.exit(1);
    }
  }
}

const validator = new KasaraniBalanceValidator();
validator.run();
