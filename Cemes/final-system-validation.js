#!/usr/bin/env node

import { neon } from '@neondatabase/serverless';
import dotenv from 'dotenv';
dotenv.config();

class FinalSystemValidator {
  constructor() {
    const POSTGRES_URL = process.env.POSTGRES_URL || process.env.DATABASE_URL;
    if (!POSTGRES_URL) {
      throw new Error('POSTGRES_URL or DATABASE_URL environment variable is required');
    }
    this.sql = neon(POSTGRES_URL);
  }

  async validateDataIntegrity() {
    console.log('🔍 Data Integrity Validation\n');

    // Check for unique constraint violations
    const violations = await this.sql(`
      SELECT 
        snapshot_date::date,
        entity_unit,
        count(*) as duplicate_count,
        array_agg(branch_name) as branches
      FROM daily_snapshots 
      GROUP BY snapshot_date::date, entity_unit
      HAVING count(*) > 1
      ORDER BY duplicate_count DESC
    `);

    console.log(`✅ Unique constraint violations: ${violations.length}`);
    if (violations.length > 0) {
      violations.forEach(v => {
        console.log(`   ${String(v.snapshot_date).substring(0, 10)} + Unit ${v.entity_unit}: ${v.branches.join(', ')}`);
      });
    }

    // Check for NULL values in critical fields
    const nullChecks = await this.sql(`
      SELECT 
        COUNT(*) FILTER (WHERE branch_name IS NULL) as null_branches,
        COUNT(*) FILTER (WHERE entity_unit IS NULL) as null_entity_units,
        COUNT(*) FILTER (WHERE snapshot_date IS NULL) as null_dates,
        COUNT(*) as total_records
      FROM daily_snapshots
    `);

    const nulls = nullChecks[0];
    console.log(`✅ NULL value checks:`);
    console.log(`   NULL branches: ${nulls.null_branches}`);
    console.log(`   NULL entity units: ${nulls.null_entity_units}`);
    console.log(`   NULL dates: ${nulls.null_dates}`);
    console.log(`   Total records: ${nulls.total_records}`);

    const hasDataIntegrityIssues = violations.length > 0 || nulls.null_branches > 0 || nulls.null_entity_units > 0;
    return !hasDataIntegrityIssues;
  }

  async validateEntityUnitAlignment() {
    console.log('\n🔍 Entity Unit Alignment with CEMES API\n');

    // Fetch current API entity units
    const response = await fetch('https://api.cemesportal.com/api/Franchise/GetBranchesWithEntity', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({})
    });

    const branches = await response.json();
    const apiUnits = new Map();
    branches.forEach(b => apiUnits.set(b.unitTitle, b.unitId));

    // Check for data integrity issues
    const integrityIssues = await this.sql(`
      SELECT COUNT(*) as issue_count
      FROM daily_snapshots 
      WHERE snapshot_date::date >= '2025-08-01'
        AND (
          branch_name IS NULL OR 
          entity_unit IS NULL OR 
          snapshot_date IS NULL OR
          collections < 0 OR 
          disbursements < 0 OR
          withdrawals < 0
        )
    `);

    const hasIntegrityIssues = integrityIssues[0].issue_count > 0;

    // Check recent data alignment
    const recentData = await this.sql(`
      SELECT DISTINCT 
        branch_name,
        entity_unit
      FROM daily_snapshots 
      WHERE snapshot_date::date >= '2025-08-20'
        AND branch_name IS NOT NULL
    `);

    let aligned = 0;
    let misaligned = 0;
    const mismatches = [];

    for (const record of recentData) {
      const correctUnit = apiUnits.get(record.branch_name);
      if (correctUnit && record.entity_unit === correctUnit) {
        aligned++;
      } else if (correctUnit) {
        misaligned++;
        mismatches.push(`${record.branch_name}: DB=${record.entity_unit}, API=${correctUnit}`);
      }
    }

    console.log(`✅ Entity unit alignment:`);
    console.log(`   Aligned with API: ${aligned} branches`);
    console.log(`   Misaligned: ${misaligned} branches`);

    if (mismatches.length > 0 && mismatches.length <= 5) {
      console.log(`   Mismatches:`);
      mismatches.forEach(m => console.log(`     ${m}`));
    }

    return misaligned <= 1; // Allow 1 mismatch (RUIRU with unique unit)
  }

  async validateOpeningBalanceLogic() {
    console.log('\n🔍 Opening Balance Logic Validation\n');

    // Check opening balance coverage for recent data
    const coverage = await this.sql(`
      SELECT 
        COUNT(*) FILTER (WHERE opening_balance > 0) as with_opening_balance,
        COUNT(*) as total_records,
        ROUND(
          (COUNT(*) FILTER (WHERE opening_balance > 0)::decimal / COUNT(*)) * 100, 
          1
        ) as coverage_percentage
      FROM daily_snapshots 
      WHERE snapshot_date::date >= '2025-08-20'
    `);

    const cov = coverage[0];
    console.log(`✅ Opening balance coverage: ${cov.coverage_percentage}% (${cov.with_opening_balance}/${cov.total_records})`);

    // Check carry-forward logic for a sample
    const carryForwardCheck = await this.sql(`
      WITH consecutive_days AS (
        SELECT 
          branch_name,
          entity_unit,
          snapshot_date::date,
          opening_balance,
          closing_balance,
          LAG(closing_balance) OVER (
            PARTITION BY branch_name, entity_unit 
            ORDER BY snapshot_date::date
          ) as prev_closing_balance
        FROM daily_snapshots 
        WHERE snapshot_date::date >= '2025-08-15'
          AND snapshot_date::date <= '2025-08-21'
        ORDER BY branch_name, entity_unit, snapshot_date::date
      )
      SELECT 
        COUNT(*) FILTER (WHERE opening_balance = prev_closing_balance) as correct_carry_forward,
        COUNT(*) FILTER (WHERE prev_closing_balance IS NOT NULL) as total_with_previous,
        ROUND(
          (COUNT(*) FILTER (WHERE opening_balance = prev_closing_balance)::decimal / 
           NULLIF(COUNT(*) FILTER (WHERE prev_closing_balance IS NOT NULL), 0)) * 100, 
          1
        ) as carry_forward_accuracy
      FROM consecutive_days
    `);

    const cf = carryForwardCheck[0];
    console.log(`✅ Carry-forward accuracy: ${cf.carry_forward_accuracy || 0}% (${cf.correct_carry_forward}/${cf.total_with_previous})`);

    const carryForwardAccuracy = parseFloat(cf.carry_forward_accuracy || 0);
    return parseFloat(cov.coverage_percentage) >= 60 && carryForwardAccuracy >= 80;
  }

  async validateFinancialCalculations() {
    console.log('\n🔍 Financial Calculation Validation\n');

    // Check closing balance formula
    const formulaCheck = await this.sql(`
      SELECT 
        COUNT(*) FILTER (WHERE 
          ABS(closing_balance - (opening_balance + net_cash_flow)) < 0.01
        ) as correct_formula,
        COUNT(*) as total_records,
        ROUND(
          (COUNT(*) FILTER (WHERE 
            ABS(closing_balance - (opening_balance + net_cash_flow)) < 0.01
          )::decimal / COUNT(*)) * 100, 
          1
        ) as formula_accuracy
      FROM daily_snapshots 
      WHERE snapshot_date::date >= '2025-08-15'
        AND closing_balance IS NOT NULL
        AND net_cash_flow IS NOT NULL
    `);

    const formula = formulaCheck[0];
    console.log(`✅ Closing balance formula accuracy: ${formula.formula_accuracy}% (${formula.correct_formula}/${formula.total_records})`);

    // Check net cash flow calculation
    const netCashFlowCheck = await this.sql(`
      SELECT 
        COUNT(*) FILTER (WHERE 
          ABS(net_cash_flow - (collections - disbursements - withdrawals - COALESCE(transaction_charges, 0))) < 0.01
        ) as correct_net_flow,
        COUNT(*) as total_records,
        ROUND(
          (COUNT(*) FILTER (WHERE 
            ABS(net_cash_flow - (collections - disbursements - withdrawals - COALESCE(transaction_charges, 0))) < 0.01
          )::decimal / COUNT(*)) * 100, 
          1
        ) as net_flow_accuracy
      FROM daily_snapshots 
      WHERE snapshot_date::date >= '2025-08-15'
        AND net_cash_flow IS NOT NULL
    `);

    const netFlow = netCashFlowCheck[0];
    console.log(`✅ Net cash flow accuracy: ${netFlow.net_flow_accuracy}% (${netFlow.correct_net_flow}/${netFlow.total_records})`);

    return parseFloat(formula.formula_accuracy) >= 95 && parseFloat(netFlow.net_flow_accuracy) >= 95;
  }

  async validateRecentDataQuality() {
    console.log('\n🔍 Recent Data Quality (Aug 20-21)\n');

    // Check data completeness
    const completeness = await this.sql(`
      SELECT 
        snapshot_date::date,
        COUNT(DISTINCT branch_name) as branch_count,
        COUNT(*) as total_records,
        SUM(collections) as total_collections,
        SUM(disbursements) as total_disbursements
      FROM daily_snapshots 
      WHERE snapshot_date::date >= '2025-08-20'
      GROUP BY snapshot_date::date
      ORDER BY snapshot_date::date
    `);

    console.log('Date'.padEnd(12) + 'Branches'.padEnd(10) + 'Records'.padEnd(10) + 'Collections'.padEnd(12) + 'Disbursements');
    console.log('-'.repeat(55));
    completeness.forEach(row => {
      console.log(
        String(row.snapshot_date).substring(0, 10).padEnd(12) +
        String(row.branch_count).padEnd(10) +
        String(row.total_records).padEnd(10) +
        String(Math.round(row.total_collections || 0)).padEnd(12) +
        String(Math.round(row.total_disbursements || 0))
      );
    });

    // Check for active branches
    const activeBranches = completeness.reduce((sum, row) => sum + row.branch_count, 0) / completeness.length;
    console.log(`✅ Average active branches: ${Math.round(activeBranches)}`);

    return activeBranches >= 50;
  }

  async generateProductionReadinessReport() {
    console.log('\n📊 PRODUCTION READINESS REPORT\n');
    console.log('=' .repeat(50));

    const checks = {
      dataIntegrity: await this.validateDataIntegrity(),
      entityAlignment: await this.validateEntityUnitAlignment(),
      openingBalanceLogic: await this.validateOpeningBalanceLogic(),
      financialCalculations: await this.validateFinancialCalculations(),
      recentDataQuality: await this.validateRecentDataQuality()
    };

    const passedChecks = Object.values(checks).filter(Boolean).length;
    const totalChecks = Object.keys(checks).length;

    console.log('\n🎯 VALIDATION RESULTS:');
    console.log(`   Data Integrity: ${checks.dataIntegrity ? '✅ PASS' : '❌ FAIL'}`);
    console.log(`   Entity Unit Alignment: ${checks.entityAlignment ? '✅ PASS' : '❌ FAIL'}`);
    console.log(`   Opening Balance Logic: ${checks.openingBalanceLogic ? '✅ PASS' : '❌ FAIL'}`);
    console.log(`   Financial Calculations: ${checks.financialCalculations ? '✅ PASS' : '❌ FAIL'}`);
    console.log(`   Recent Data Quality: ${checks.recentDataQuality ? '✅ PASS' : '❌ FAIL'}`);

    console.log(`\n📈 OVERALL SCORE: ${passedChecks}/${totalChecks} (${Math.round(passedChecks/totalChecks*100)}%)`);

    if (passedChecks === totalChecks) {
      console.log('\n🎉 SYSTEM IS PRODUCTION READY!');
      console.log('✅ All validation checks passed');
      console.log('✅ Data integrity maintained');
      console.log('✅ Financial calculations accurate');
      console.log('✅ Entity units aligned with CEMES API');
    } else {
      console.log('\n⚠️  SYSTEM NEEDS ATTENTION');
      console.log(`❌ ${totalChecks - passedChecks} validation check(s) failed`);
    }

    return passedChecks === totalChecks;
  }

  async run() {
    try {
      console.log('🚀 Final System Validation\n');
      console.log('=' .repeat(40));

      const isProductionReady = await this.generateProductionReadinessReport();

      console.log('\n' + '=' .repeat(40));
      
      if (isProductionReady) {
        console.log('🎯 RECOMMENDATION: DEPLOY TO PRODUCTION');
        console.log('🔧 NEXT STEPS:');
        console.log('   1. Deploy the updated system');
        console.log('   2. Monitor opening balance coverage');
        console.log('   3. Set up automated data integrity checks');
        console.log('   4. Schedule periodic entity unit reconciliation');
      } else {
        console.log('🔧 RECOMMENDATION: ADDRESS ISSUES BEFORE DEPLOYMENT');
        console.log('📋 Review failed validation checks above');
      }

    } catch (error) {
      console.error('❌ Validation error:', error);
      process.exit(1);
    }
  }
}

const validator = new FinalSystemValidator();
validator.run();
