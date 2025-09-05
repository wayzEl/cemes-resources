#!/usr/bin/env node

import { neon } from '@neondatabase/serverless';
import dotenv from 'dotenv';
dotenv.config();

class EntityUnitDiagnostic {
  constructor() {
    const POSTGRES_URL = process.env.POSTGRES_URL || process.env.DATABASE_URL;
    if (!POSTGRES_URL) {
      throw new Error('POSTGRES_URL or DATABASE_URL environment variable is required');
    }
    this.sql = neon(POSTGRES_URL);
  }

  async compareEntityUnits() {
    console.log('🔍 Diagnosing entity unit mismatches between tables...\n');

    // Get entity units from opening_balances
    const openingBalanceUnits = await this.sql(`
      SELECT DISTINCT branch_name, entity_unit
      FROM opening_balances
      ORDER BY branch_name
    `);

    // Get entity units from daily_snapshots for the same branches
    const snapshotUnits = await this.sql(`
      SELECT DISTINCT branch_name, entity_unit
      FROM daily_snapshots
      WHERE snapshot_date::date >= '2025-08-20'
      ORDER BY branch_name
    `);

    // Create maps for comparison
    const obMap = new Map();
    openingBalanceUnits.forEach(row => {
      obMap.set(row.branch_name, row.entity_unit);
    });

    const dsMap = new Map();
    snapshotUnits.forEach(row => {
      if (!dsMap.has(row.branch_name)) {
        dsMap.set(row.branch_name, []);
      }
      dsMap.get(row.branch_name).push(row.entity_unit);
    });

    console.log('🔍 Entity unit comparison:');
    console.log('Branch'.padEnd(15) + 'Opening Bal'.padEnd(12) + 'Daily Snapshots');
    console.log('-'.repeat(50));

    let mismatches = 0;
    let matches = 0;

    for (const [branch, obUnit] of obMap) {
      const dsUnits = dsMap.get(branch) || [];
      const hasMatch = dsUnits.includes(obUnit);
      
      if (hasMatch) {
        matches++;
        console.log(`✅ ${branch.padEnd(15)}${String(obUnit).padEnd(12)}${dsUnits.join(', ')}`);
      } else {
        mismatches++;
        console.log(`❌ ${branch.padEnd(15)}${String(obUnit).padEnd(12)}${dsUnits.join(', ')}`);
      }
    }

    console.log(`\n📊 Results:`);
    console.log(`   Matches: ${matches}`);
    console.log(`   Mismatches: ${mismatches}`);

    return { matches, mismatches };
  }

  async findBranchesWithoutSnapshots() {
    console.log('\n🔍 Finding branches with opening balances but no recent snapshots...\n');

    const result = await this.sql(`
      SELECT ob.branch_name, ob.entity_unit, ob.amount
      FROM opening_balances ob
      LEFT JOIN daily_snapshots ds ON ds.branch_name = ob.branch_name 
        AND ds.snapshot_date::date >= '2025-08-20'
      WHERE ds.branch_name IS NULL
      ORDER BY ob.branch_name
    `);

    console.log(`Found ${result.length} branches with opening balances but no recent snapshots:`);
    result.forEach(row => {
      console.log(`   ${row.branch_name} (Unit ${row.entity_unit}): ${row.amount}`);
    });

    return result;
  }

  async checkSnapshotEntityUnits() {
    console.log('\n🔍 Checking entity units in daily_snapshots for branches with opening balances...\n');

    const result = await this.sql(`
      SELECT 
        ds.branch_name,
        ds.entity_unit as snapshot_unit,
        ob.entity_unit as opening_balance_unit,
        COUNT(*) as snapshot_count
      FROM daily_snapshots ds
      LEFT JOIN opening_balances ob ON ob.branch_name = ds.branch_name
      WHERE ds.snapshot_date::date >= '2025-08-20'
        AND ob.branch_name IS NOT NULL
      GROUP BY ds.branch_name, ds.entity_unit, ob.entity_unit
      ORDER BY ds.branch_name
    `);

    console.log('Branch entity unit analysis:');
    console.log('Branch'.padEnd(15) + 'Snapshot Unit'.padEnd(14) + 'Opening Unit'.padEnd(13) + 'Count');
    console.log('-'.repeat(60));

    let exactMatches = 0;
    let mismatches = 0;

    result.forEach(row => {
      const match = row.snapshot_unit === row.opening_balance_unit;
      const status = match ? '✅' : '❌';
      
      if (match) exactMatches++;
      else mismatches++;

      console.log(
        `${status} ${row.branch_name.padEnd(15)}${String(row.snapshot_unit).padEnd(14)}${String(row.opening_balance_unit).padEnd(13)}${row.snapshot_count}`
      );
    });

    console.log(`\n📊 Entity unit matching:`);
    console.log(`   Exact matches: ${exactMatches}`);
    console.log(`   Mismatches: ${mismatches}`);

    return result;
  }

  async run() {
    try {
      console.log('🚀 Entity Unit Mismatch Diagnostic\n');
      console.log('=' .repeat(45));

      await this.compareEntityUnits();
      await this.findBranchesWithoutSnapshots();
      await this.checkSnapshotEntityUnits();

      console.log('\n' + '=' .repeat(45));
      console.log('💡 This diagnostic will help identify why opening balances');
      console.log('   are not propagating to daily snapshots.');

    } catch (error) {
      console.error('❌ Error:', error);
      process.exit(1);
    }
  }
}

const diagnostic = new EntityUnitDiagnostic();
diagnostic.run();
