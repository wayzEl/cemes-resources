#!/usr/bin/env node

import { neon } from '@neondatabase/serverless';
import dotenv from 'dotenv';
dotenv.config();

class FinalEntityUnitFixer {
  constructor() {
    const POSTGRES_URL = process.env.POSTGRES_URL || process.env.DATABASE_URL;
    if (!POSTGRES_URL) {
      throw new Error('POSTGRES_URL or DATABASE_URL environment variable is required');
    }
    this.sql = neon(POSTGRES_URL);
  }

  async analyzeEntityUnitPattern() {
    console.log('🔍 Analyzing entity unit patterns...\n');

    // Get detailed analysis of the duplicate pattern
    const analysis = await this.sql(`
      SELECT 
        branch_name,
        entity_unit,
        count(*) as record_count,
        min(snapshot_date::date) as first_date,
        max(snapshot_date::date) as last_date,
        sum(collections + disbursements + withdrawals) as total_activity
      FROM daily_snapshots 
      WHERE branch_name IN (
        SELECT branch_name 
        FROM daily_snapshots 
        GROUP BY branch_name 
        HAVING count(DISTINCT entity_unit) > 1
      )
      GROUP BY branch_name, entity_unit
      ORDER BY branch_name, record_count DESC, total_activity DESC
    `);

    // Group by branch for analysis
    const branchGroups = {};
    analysis.forEach(row => {
      if (!branchGroups[row.branch_name]) {
        branchGroups[row.branch_name] = [];
      }
      branchGroups[row.branch_name].push(row);
    });

    console.log('Entity unit usage patterns:');
    Object.entries(branchGroups).slice(0, 10).forEach(([branch, units]) => {
      console.log(`\n${branch}:`);
      units.forEach(unit => {
        console.log(`  Unit ${unit.entity_unit}: ${unit.record_count} records (${unit.first_date} to ${unit.last_date})`);
      });
    });

    return branchGroups;
  }

  async standardizeEntityUnits() {
    console.log('\n🔧 Standardizing entity units by choosing primary unit per branch...\n');

    // Get all branches with multiple entity units
    const branchesWithMultipleUnits = await this.sql(`
      SELECT 
        branch_name,
        array_agg(
          json_build_object(
            'entity_unit', entity_unit,
            'record_count', record_count,
            'total_activity', total_activity,
            'latest_date', latest_date
          ) ORDER BY record_count DESC, total_activity DESC, latest_date DESC
        ) as unit_stats
      FROM (
        SELECT 
          branch_name,
          entity_unit,
          count(*) as record_count,
          max(snapshot_date::date) as latest_date,
          sum(collections + disbursements + withdrawals) as total_activity
        FROM daily_snapshots 
        GROUP BY branch_name, entity_unit
      ) stats
      WHERE branch_name IN (
        SELECT branch_name 
        FROM daily_snapshots 
        GROUP BY branch_name 
        HAVING count(DISTINCT entity_unit) > 1
      )
      GROUP BY branch_name
      ORDER BY branch_name
    `);

    console.log(`Processing ${branchesWithMultipleUnits.length} branches...`);

    let totalUpdated = 0;

    for (const branch of branchesWithMultipleUnits) {
      const branchName = branch.branch_name;
      const unitStats = branch.unit_stats;
      
      // Choose the primary entity unit (most records, most activity, most recent)
      const primaryUnit = unitStats[0].entity_unit;
      
      console.log(`${branchName}: Standardizing to entity unit ${primaryUnit}`);
      
      // Update all records for this branch to use the primary entity unit
      const updateResult = await this.sql(`
        UPDATE daily_snapshots 
        SET entity_unit = $1 
        WHERE branch_name = $2 AND entity_unit != $1
      `, [primaryUnit, branchName]);

      if (updateResult.count > 0) {
        console.log(`  Updated ${updateResult.count} records`);
        totalUpdated += updateResult.count;
      }
    }

    console.log(`\n🎉 Standardized ${totalUpdated} records across ${branchesWithMultipleUnits.length} branches`);
    return totalUpdated;
  }

  async handleUniqueConstraintConflicts() {
    console.log('\n🔧 Handling any unique constraint conflicts...\n');

    // Find potential conflicts (same date + entity unit from different branches)
    const conflicts = await this.sql(`
      SELECT 
        snapshot_date::date,
        entity_unit,
        array_agg(branch_name ORDER BY branch_name) as branches,
        count(*) as conflict_count
      FROM daily_snapshots 
      GROUP BY snapshot_date::date, entity_unit
      HAVING count(*) > 1
      ORDER BY conflict_count DESC, snapshot_date::date DESC
      LIMIT 10
    `);

    if (conflicts.length === 0) {
      console.log('✅ No unique constraint conflicts found');
      return 0;
    }

    console.log(`Found ${conflicts.length} potential conflicts:`);
    conflicts.forEach(conflict => {
      console.log(`  ${conflict.snapshot_date} + Unit ${conflict.entity_unit}: ${conflict.branches} (${conflict.conflict_count} records)`);
    });

    // For each conflict, keep the record with the most activity and remove others
    let resolvedConflicts = 0;

    for (const conflict of conflicts) {
      const dateStr = conflict.snapshot_date;
      const entityUnit = conflict.entity_unit;

      // Get all conflicting records with activity metrics
      const conflictingRecords = await this.sql(`
        SELECT 
          *,
          (collections + disbursements + withdrawals) as total_activity
        FROM daily_snapshots 
        WHERE snapshot_date::date = $1 AND entity_unit = $2
        ORDER BY (collections + disbursements + withdrawals) DESC, branch_name
      `, [dateStr, entityUnit]);

      if (conflictingRecords.length <= 1) continue;

      // Keep the most active record, remove others
      const keepRecord = conflictingRecords[0];
      const removeRecords = conflictingRecords.slice(1);

      console.log(`  Resolving conflict for ${dateStr} + Unit ${entityUnit}:`);
      console.log(`    Keeping: ${keepRecord.branch_name} (activity: ${keepRecord.total_activity})`);
      
      for (const removeRecord of removeRecords) {
        await this.sql(`
          DELETE FROM daily_snapshots 
          WHERE id = $1
        `, [removeRecord.id]);
        
        console.log(`    Removed: ${removeRecord.branch_name} (activity: ${removeRecord.total_activity})`);
      }

      resolvedConflicts++;
    }

    console.log(`\n🎉 Resolved ${resolvedConflicts} unique constraint conflicts`);
    return resolvedConflicts;
  }

  async finalValidation() {
    console.log('\n✅ Final validation...\n');

    // Check for remaining duplicates
    const remainingDuplicates = await this.sql(`
      SELECT 
        branch_name,
        count(DISTINCT entity_unit) as unit_count,
        array_agg(DISTINCT entity_unit ORDER BY entity_unit) as entity_units
      FROM daily_snapshots 
      WHERE branch_name IS NOT NULL
      GROUP BY branch_name
      HAVING count(DISTINCT entity_unit) > 1
      ORDER BY unit_count DESC
      LIMIT 5
    `);

    if (remainingDuplicates.length === 0) {
      console.log('🎉 SUCCESS: All branches now have single entity units!');
    } else {
      console.log(`❌ Still ${remainingDuplicates.length} branches with multiple units:`);
      remainingDuplicates.forEach(branch => {
        console.log(`  ${branch.branch_name}: ${branch.entity_units}`);
      });
    }

    // Check for unique constraint violations
    const uniqueViolations = await this.sql(`
      SELECT 
        snapshot_date::date,
        entity_unit,
        count(*) as duplicate_count
      FROM daily_snapshots 
      GROUP BY snapshot_date::date, entity_unit
      HAVING count(*) > 1
      ORDER BY duplicate_count DESC
      LIMIT 5
    `);

    if (uniqueViolations.length === 0) {
      console.log('✅ No unique constraint violations');
    } else {
      console.log(`❌ Found ${uniqueViolations.length} unique constraint violations:`);
      uniqueViolations.forEach(violation => {
        console.log(`  ${violation.snapshot_date} + Unit ${violation.entity_unit}: ${violation.duplicate_count} records`);
      });
    }

    // Summary statistics
    const summary = await this.sql(`
      SELECT 
        COUNT(DISTINCT branch_name) as unique_branches,
        COUNT(DISTINCT entity_unit) as unique_entity_units,
        COUNT(*) as total_records
      FROM daily_snapshots
    `);

    if (summary.length > 0) {
      const stats = summary[0];
      console.log(`\nFinal statistics:`);
      console.log(`  Unique branches: ${stats.unique_branches}`);
      console.log(`  Unique entity units: ${stats.unique_entity_units}`);
      console.log(`  Total records: ${stats.total_records}`);
    }

    return remainingDuplicates.length === 0 && uniqueViolations.length === 0;
  }

  async run() {
    try {
      console.log('🚀 Final Entity Unit Standardization\n');
      console.log('=' .repeat(50));

      // Step 1: Analyze the current pattern
      await this.analyzeEntityUnitPattern();

      // Step 2: Standardize entity units by branch
      await this.standardizeEntityUnits();

      // Step 3: Handle any unique constraint conflicts
      await this.handleUniqueConstraintConflicts();

      // Step 4: Final validation
      const success = await this.finalValidation();

      console.log('\n' + '=' .repeat(50));
      if (success) {
        console.log('🎉 COMPLETE SUCCESS!');
        console.log('✅ All entity unit issues resolved');
        console.log('✅ No unique constraint violations');
        console.log('✅ System ready for production');
      } else {
        console.log('⚠️  Some issues may still need manual review');
      }

    } catch (error) {
      console.error('❌ Error during final entity unit fix:', error);
      process.exit(1);
    }
  }
}

// Run the final fixer
const fixer = new FinalEntityUnitFixer();
fixer.run();

export default FinalEntityUnitFixer;
