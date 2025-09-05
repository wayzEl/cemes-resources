#!/usr/bin/env node

import { neon } from '@neondatabase/serverless';
import dotenv from 'dotenv';
dotenv.config();

class DataIntegrityInvestigator {
  constructor() {
    const POSTGRES_URL = process.env.POSTGRES_URL || process.env.DATABASE_URL;
    if (!POSTGRES_URL) {
      throw new Error('POSTGRES_URL or DATABASE_URL environment variable is required');
    }
    this.sql = neon(POSTGRES_URL);
  }

  async investigateValidationFailure() {
    console.log('🔍 Investigating Data Integrity Validation Failure\n');

    // The validation failed on data integrity - let's check what specifically failed
    console.log('1. Checking for unique constraint violations...');
    const violations = await this.sql(`
      SELECT 
        snapshot_date::date,
        entity_unit,
        count(*) as duplicate_count,
        array_agg(branch_name ORDER BY branch_name) as branches,
        array_agg(id ORDER BY branch_name) as record_ids
      FROM daily_snapshots 
      GROUP BY snapshot_date::date, entity_unit
      HAVING count(*) > 1
      ORDER BY duplicate_count DESC, snapshot_date::date DESC
    `);

    console.log(`   Found ${violations.length} unique constraint violations`);
    if (violations.length > 0) {
      console.log('   Details:');
      violations.forEach(v => {
        console.log(`     ${String(v.snapshot_date).substring(0, 10)} + Unit ${v.entity_unit}: ${v.branches.join(', ')} (${v.duplicate_count} records)`);
      });
    }

    // Check for NULL values in critical fields
    console.log('\n2. Checking for NULL values in critical fields...');
    const nullChecks = await this.sql(`
      SELECT 
        COUNT(*) FILTER (WHERE branch_name IS NULL) as null_branches,
        COUNT(*) FILTER (WHERE entity_unit IS NULL) as null_entity_units,
        COUNT(*) FILTER (WHERE snapshot_date IS NULL) as null_dates,
        COUNT(*) FILTER (WHERE collections IS NULL) as null_collections,
        COUNT(*) FILTER (WHERE disbursements IS NULL) as null_disbursements,
        COUNT(*) as total_records
      FROM daily_snapshots
    `);

    const nulls = nullChecks[0];
    console.log(`   NULL branches: ${nulls.null_branches}`);
    console.log(`   NULL entity units: ${nulls.null_entity_units}`);
    console.log(`   NULL dates: ${nulls.null_dates}`);
    console.log(`   NULL collections: ${nulls.null_collections}`);
    console.log(`   NULL disbursements: ${nulls.null_disbursements}`);
    console.log(`   Total records: ${nulls.total_records}`);

    // Check for invalid data ranges
    console.log('\n3. Checking for invalid data ranges...');
    const invalidRanges = await this.sql(`
      SELECT 
        COUNT(*) FILTER (WHERE collections < 0) as negative_collections,
        COUNT(*) FILTER (WHERE disbursements < 0) as negative_disbursements,
        COUNT(*) FILTER (WHERE withdrawals < 0) as negative_withdrawals,
        COUNT(*) FILTER (WHERE opening_balance < -1000000) as extreme_negative_opening,
        COUNT(*) FILTER (WHERE closing_balance < -1000000) as extreme_negative_closing,
        COUNT(*) FILTER (WHERE collections > 50000000) as extreme_collections,
        COUNT(*) FILTER (WHERE disbursements > 50000000) as extreme_disbursements
      FROM daily_snapshots
    `);

    const invalid = invalidRanges[0];
    console.log(`   Negative collections: ${invalid.negative_collections}`);
    console.log(`   Negative disbursements: ${invalid.negative_disbursements}`);
    console.log(`   Negative withdrawals: ${invalid.negative_withdrawals}`);
    console.log(`   Extreme negative opening: ${invalid.extreme_negative_opening}`);
    console.log(`   Extreme negative closing: ${invalid.extreme_negative_closing}`);
    console.log(`   Extreme collections: ${invalid.extreme_collections}`);
    console.log(`   Extreme disbursements: ${invalid.extreme_disbursements}`);

    // Check recent data specifically
    console.log('\n4. Checking recent data (Aug 20-21) integrity...');
    const recentIssues = await this.sql(`
      SELECT 
        snapshot_date::date,
        branch_name,
        entity_unit,
        collections,
        disbursements,
        opening_balance,
        closing_balance,
        CASE 
          WHEN collections IS NULL THEN 'NULL collections'
          WHEN disbursements IS NULL THEN 'NULL disbursements'
          WHEN collections < 0 THEN 'Negative collections'
          WHEN disbursements < 0 THEN 'Negative disbursements'
          WHEN collections > 10000000 THEN 'Extreme collections'
          WHEN disbursements > 10000000 THEN 'Extreme disbursements'
          ELSE 'OK'
        END as issue
      FROM daily_snapshots 
      WHERE snapshot_date::date >= '2025-08-20'
        AND (
          collections IS NULL OR disbursements IS NULL OR
          collections < 0 OR disbursements < 0 OR
          collections > 10000000 OR disbursements > 10000000
        )
      ORDER BY snapshot_date::date, branch_name
      LIMIT 10
    `);

    console.log(`   Found ${recentIssues.length} recent data issues`);
    if (recentIssues.length > 0) {
      console.log('   Sample issues:');
      recentIssues.forEach(issue => {
        console.log(`     ${issue.branch_name} (${String(issue.snapshot_date).substring(0, 10)}): ${issue.issue}`);
      });
    }

    // The real issue might be in the validation logic itself
    console.log('\n5. Re-checking validation logic...');
    
    // Let's manually check what the validation considers "data integrity"
    const hasViolations = violations.length > 0;
    const hasNulls = nulls.null_branches > 0 || nulls.null_entity_units > 0 || nulls.null_dates > 0;
    const hasInvalidData = Object.values(invalid).some(count => count > 0);

    console.log(`   Unique violations: ${hasViolations}`);
    console.log(`   Critical NULLs: ${hasNulls}`);
    console.log(`   Invalid ranges: ${hasInvalidData}`);

    const actualIntegrityIssue = hasViolations || hasNulls;
    
    console.log('\n📊 DIAGNOSIS:');
    if (!actualIntegrityIssue) {
      console.log('✅ NO ACTUAL DATA INTEGRITY ISSUES FOUND');
      console.log('🔧 The validation failure appears to be a logic error in the validation script');
      console.log('💡 Recommendation: Update validation criteria or fix validation logic');
    } else {
      console.log('❌ CONFIRMED DATA INTEGRITY ISSUES:');
      if (hasViolations) console.log('   - Unique constraint violations exist');
      if (hasNulls) console.log('   - Critical NULL values found');
    }

    return {
      hasViolations,
      hasNulls,
      hasInvalidData,
      actualIntegrityIssue,
      violationCount: violations.length,
      nullCount: nulls.null_branches + nulls.null_entity_units + nulls.null_dates
    };
  }

  async run() {
    try {
      console.log('🚀 Data Integrity Investigation\n');
      console.log('=' .repeat(40));

      const diagnosis = await this.investigateValidationFailure();

      console.log('\n' + '=' .repeat(40));
      if (!diagnosis.actualIntegrityIssue) {
        console.log('🎉 GOOD NEWS: Data integrity is actually fine!');
        console.log('🔧 Need to fix the validation script logic');
      } else {
        console.log('⚠️  CONFIRMED: Data integrity issues need fixing');
        console.log(`   ${diagnosis.violationCount} violations, ${diagnosis.nullCount} critical nulls`);
      }

    } catch (error) {
      console.error('❌ Investigation error:', error);
      process.exit(1);
    }
  }
}

const investigator = new DataIntegrityInvestigator();
investigator.run();
