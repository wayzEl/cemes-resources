#!/usr/bin/env node

import { neon } from '@neondatabase/serverless';
import dotenv from 'dotenv';
dotenv.config();

class RecentEntityUnitFixer {
  constructor() {
    const POSTGRES_URL = process.env.POSTGRES_URL || process.env.DATABASE_URL;
    if (!POSTGRES_URL) {
      throw new Error('POSTGRES_URL or DATABASE_URL environment variable is required');
    }
    this.sql = neon(POSTGRES_URL);
  }

  async getCurrentCemesEntityUnits() {
    console.log('🔄 Fetching current entity units from CEMES API...');
    
    const response = await fetch('https://api.cemesportal.com/api/Franchise/GetBranchesWithEntity', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
      body: JSON.stringify({})
    });

    if (!response.ok) {
      throw new Error(`CEMES API error: ${response.status}`);
    }

    const branches = await response.json();
    
    // Create a map of branch name to current entity unit
    const currentEntityUnits = new Map();
    branches.forEach(branch => {
      currentEntityUnits.set(branch.unitTitle, branch.unitId);
    });

    console.log(`✅ Retrieved ${branches.length} current entity units`);
    return currentEntityUnits;
  }

  async fixRecentEntityUnits() {
    console.log('\n🔧 Fixing recent entity units (Aug 20-21, 2025)...\n');

    const currentUnits = await this.getCurrentCemesEntityUnits();
    
    // Get branches that have mismatched entity units in recent data
    const recentMismatches = await this.sql(`
      SELECT DISTINCT 
        branch_name,
        entity_unit as current_db_unit
      FROM daily_snapshots 
      WHERE snapshot_date::date >= '2025-08-20'
        AND branch_name IS NOT NULL
      ORDER BY branch_name
    `);

    console.log(`Found ${recentMismatches.length} branches in recent data`);

    let updatedCount = 0;
    let matchedCount = 0;

    for (const branch of recentMismatches) {
      const branchName = branch.branch_name;
      const currentDBUnit = branch.current_db_unit;
      const correctAPIUnit = currentUnits.get(branchName);

      if (!correctAPIUnit) {
        console.log(`⚠️  ${branchName}: Not found in CEMES API`);
        continue;
      }

      if (currentDBUnit === correctAPIUnit) {
        matchedCount++;
        continue;
      }

      // Update recent records to use correct entity unit
      const result = await this.sql(`
        UPDATE daily_snapshots 
        SET entity_unit = $1 
        WHERE branch_name = $2 
          AND snapshot_date::date >= '2025-08-20'
          AND entity_unit = $3
      `, [correctAPIUnit, branchName, currentDBUnit]);

      if (result.count > 0) {
        console.log(`✅ ${branchName}: Updated ${result.count} records (${currentDBUnit} → ${correctAPIUnit})`);
        updatedCount += result.count;
      }
    }

    console.log(`\n📊 Summary:`);
    console.log(`   Already correct: ${matchedCount} branches`);
    console.log(`   Updated: ${updatedCount} records`);

    return updatedCount;
  }

  async handleUniqueConstraintConflicts() {
    console.log('\n🔧 Resolving any unique constraint conflicts...\n');

    // Find conflicts after the entity unit updates
    const conflicts = await this.sql(`
      SELECT 
        snapshot_date::date,
        entity_unit,
        array_agg(branch_name ORDER BY branch_name) as branches,
        array_agg(id ORDER BY branch_name) as record_ids,
        count(*) as conflict_count
      FROM daily_snapshots 
      GROUP BY snapshot_date::date, entity_unit
      HAVING count(*) > 1
      ORDER BY conflict_count DESC, snapshot_date::date DESC
    `);

    if (conflicts.length === 0) {
      console.log('✅ No unique constraint conflicts found');
      return 0;
    }

    console.log(`Found ${conflicts.length} conflicts to resolve:`);

    let resolvedCount = 0;

    for (const conflict of conflicts) {
      const dateStr = conflict.snapshot_date;
      const entityUnit = conflict.entity_unit;
      const branches = conflict.branches;
      const recordIds = conflict.record_ids;

      console.log(`  ${dateStr} + Unit ${entityUnit}: ${branches.join(', ')}`);

      // Get detailed records for this conflict
      const records = await this.sql(`
        SELECT 
          id,
          branch_name,
          collections,
          disbursements,
          withdrawals,
          transaction_charges,
          opening_balance,
          (collections + disbursements + withdrawals) as total_activity
        FROM daily_snapshots 
        WHERE snapshot_date::date = $1 AND entity_unit = $2
        ORDER BY total_activity DESC, branch_name
      `, [dateStr, entityUnit]);

      if (records.length <= 1) continue;

      // Aggregate all financial data
      const aggregated = {
        opening_balance: records.reduce((sum, r) => sum + (parseFloat(r.opening_balance) || 0), 0),
        collections: records.reduce((sum, r) => sum + (parseFloat(r.collections) || 0), 0),
        disbursements: records.reduce((sum, r) => sum + (parseFloat(r.disbursements) || 0), 0),
        withdrawals: records.reduce((sum, r) => sum + (parseFloat(r.withdrawals) || 0), 0),
        transaction_charges: records.reduce((sum, r) => sum + (parseFloat(r.transaction_charges) || 0), 0)
      };

      // Calculate derived fields
      aggregated.net_cash_flow = aggregated.collections - aggregated.disbursements - aggregated.withdrawals - aggregated.transaction_charges;
      aggregated.closing_balance = aggregated.opening_balance + aggregated.net_cash_flow;

      // Use the branch name with the most activity
      const primaryBranch = records[0].branch_name;

      // Delete all conflicting records
      await this.sql(`
        DELETE FROM daily_snapshots 
        WHERE snapshot_date::date = $1 AND entity_unit = $2
      `, [dateStr, entityUnit]);

      // Insert consolidated record
      await this.sql(`
        INSERT INTO daily_snapshots (
          snapshot_date, branch_name, entity_unit, opening_balance,
          collections, disbursements, withdrawals, transaction_charges, 
          net_cash_flow, closing_balance
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
      `, [
        dateStr,
        primaryBranch,
        entityUnit,
        aggregated.opening_balance,
        aggregated.collections,
        aggregated.disbursements,
        aggregated.withdrawals,
        aggregated.transaction_charges,
        aggregated.net_cash_flow,
        aggregated.closing_balance
      ]);

      console.log(`    → Consolidated into ${primaryBranch} record`);
      resolvedCount++;
    }

    console.log(`\n🎉 Resolved ${resolvedCount} conflicts`);
    return resolvedCount;
  }

  async validateFix() {
    console.log('\n✅ Validating entity unit fixes...\n');

    // Check for remaining mismatches
    const currentUnits = await this.getCurrentCemesEntityUnits();
    
    const recentData = await this.sql(`
      SELECT DISTINCT 
        branch_name,
        entity_unit
      FROM daily_snapshots 
      WHERE snapshot_date::date >= '2025-08-20'
        AND branch_name IS NOT NULL
      ORDER BY branch_name
    `);

    let mismatches = 0;
    let matches = 0;

    for (const record of recentData) {
      const correctUnit = currentUnits.get(record.branch_name);
      if (correctUnit && record.entity_unit !== correctUnit) {
        mismatches++;
        console.log(`❌ ${record.branch_name}: DB=${record.entity_unit}, API=${correctUnit}`);
      } else if (correctUnit) {
        matches++;
      }
    }

    // Check for unique constraint violations
    const violations = await this.sql(`
      SELECT 
        snapshot_date::date,
        entity_unit,
        count(*) as duplicate_count
      FROM daily_snapshots 
      GROUP BY snapshot_date::date, entity_unit
      HAVING count(*) > 1
    `);

    console.log(`📊 Validation Results:`);
    console.log(`   Matching API: ${matches} branches`);
    console.log(`   Mismatched: ${mismatches} branches`);
    console.log(`   Unique violations: ${violations.length}`);

    return mismatches === 0 && violations.length === 0;
  }

  async run() {
    try {
      console.log('🚀 Fixing Recent Entity Unit Mismatches\n');
      console.log('=' .repeat(50));

      // Step 1: Fix recent entity units to match CEMES API
      await this.fixRecentEntityUnits();

      // Step 2: Handle any unique constraint conflicts
      await this.handleUniqueConstraintConflicts();

      // Step 3: Validate the fix
      const success = await this.validateFix();

      console.log('\n' + '=' .repeat(50));
      if (success) {
        console.log('🎉 SUCCESS: All recent entity units now match CEMES API');
        console.log('✅ No unique constraint violations');
        console.log('✅ System ready for production');
      } else {
        console.log('⚠️  Some issues may remain - check validation results');
      }

    } catch (error) {
      console.error('❌ Error fixing recent entity units:', error);
      process.exit(1);
    }
  }
}

// Run the fixer
const fixer = new RecentEntityUnitFixer();
fixer.run();

export default RecentEntityUnitFixer;
