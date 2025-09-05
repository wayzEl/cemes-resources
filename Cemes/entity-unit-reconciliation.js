#!/usr/bin/env node

import { neon } from '@neondatabase/serverless';
import dotenv from 'dotenv';
dotenv.config();

class EntityUnitReconciliation {
  constructor() {
    const POSTGRES_URL = process.env.POSTGRES_URL || process.env.DATABASE_URL;
    if (!POSTGRES_URL) {
      throw new Error('POSTGRES_URL or DATABASE_URL environment variable is required');
    }
    this.sql = neon(POSTGRES_URL);
  }

  async getCurrentCemesEntityUnits() {
    console.log('🔄 Fetching current entity units from CEMES API...\n');
    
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
    console.log(`✅ Retrieved ${branches.length} branches from CEMES API`);
    
    // Create a map of branch name to current entity unit
    const currentEntityUnits = new Map();
    branches.forEach(branch => {
      currentEntityUnits.set(branch.unitTitle, branch.unitId);
    });

    return currentEntityUnits;
  }

  async analyzeEntityUnitHistory() {
    console.log('📊 Analyzing entity unit history in database...\n');

    const history = await this.sql(`
      SELECT 
        branch_name,
        entity_unit,
        count(*) as record_count,
        min(snapshot_date::date) as first_seen,
        max(snapshot_date::date) as last_seen,
        sum(collections + disbursements + withdrawals) as total_activity
      FROM daily_snapshots 
      WHERE branch_name IS NOT NULL
      GROUP BY branch_name, entity_unit
      ORDER BY branch_name, last_seen DESC, record_count DESC
    `);

    // Group by branch
    const branchHistory = {};
    history.forEach(row => {
      if (!branchHistory[row.branch_name]) {
        branchHistory[row.branch_name] = [];
      }
      branchHistory[row.branch_name].push(row);
    });

    return branchHistory;
  }

  async compareWithCurrentAPI() {
    console.log('🔍 Comparing database history with current CEMES API...\n');

    const currentUnits = await this.getCurrentCemesEntityUnits();
    const dbHistory = await this.analyzeEntityUnitHistory();

    const analysis = [];

    for (const [branchName, units] of Object.entries(dbHistory)) {
      const currentUnit = currentUnits.get(branchName);
      const mostRecentUnit = units[0].entity_unit;
      const hasMultipleUnits = units.length > 1;

      analysis.push({
        branch: branchName,
        currentAPIUnit: currentUnit,
        mostRecentDBUnit: mostRecentUnit,
        allDBUnits: units.map(u => u.entity_unit),
        hasMultipleUnits,
        unitsMatch: currentUnit === mostRecentUnit,
        unitHistory: units
      });
    }

    return analysis;
  }

  async generateReconciliationReport() {
    console.log('📋 Generating Entity Unit Reconciliation Report\n');
    console.log('=' .repeat(60));

    const analysis = await this.compareWithCurrentAPI();

    // Summary statistics
    const totalBranches = analysis.length;
    const branchesWithMultipleUnits = analysis.filter(a => a.hasMultipleUnits).length;
    const branchesWithMismatch = analysis.filter(a => !a.unitsMatch).length;
    const branchesMatching = analysis.filter(a => a.unitsMatch).length;

    console.log('📊 SUMMARY:');
    console.log(`   Total branches analyzed: ${totalBranches}`);
    console.log(`   Branches with multiple historical units: ${branchesWithMultipleUnits}`);
    console.log(`   Branches where DB ≠ API: ${branchesWithMismatch}`);
    console.log(`   Branches where DB = API: ${branchesMatching}`);

    // Show mismatches
    const mismatches = analysis.filter(a => !a.unitsMatch);
    if (mismatches.length > 0) {
      console.log('\n⚠️  ENTITY UNIT MISMATCHES:');
      console.log('Branch'.padEnd(15) + 'Current API'.padEnd(12) + 'Latest DB'.padEnd(10) + 'All DB Units');
      console.log('-'.repeat(60));
      
      mismatches.slice(0, 10).forEach(branch => {
        console.log(
          branch.branch.padEnd(15) + 
          String(branch.currentAPIUnit || 'N/A').padEnd(12) + 
          String(branch.mostRecentDBUnit).padEnd(10) + 
          branch.allDBUnits.join(', ')
        );
      });
    }

    // Show branches with entity unit evolution
    const evolved = analysis.filter(a => a.hasMultipleUnits);
    if (evolved.length > 0) {
      console.log('\n📈 BRANCHES WITH ENTITY UNIT EVOLUTION:');
      
      evolved.slice(0, 5).forEach(branch => {
        console.log(`\n${branch.branch}:`);
        branch.unitHistory.forEach(unit => {
          console.log(`  Unit ${unit.entity_unit}: ${unit.first_seen} to ${unit.last_seen} (${unit.record_count} records)`);
        });
      });
    }

    // Recommendations
    console.log('\n🎯 RECOMMENDATIONS:');
    
    if (branchesWithMismatch === 0) {
      console.log('✅ All branches match current CEMES API - no action needed');
    } else {
      console.log(`⚠️  ${branchesWithMismatch} branches have outdated entity units in recent data`);
      console.log('   Consider updating recent records to match current API');
    }

    if (branchesWithMultipleUnits > 0) {
      console.log(`📚 ${branchesWithMultipleUnits} branches have entity unit history - this is normal`);
      console.log('   Historical data should be preserved as-is');
    }

    console.log('\n✅ Entity unit analysis complete');
    return analysis;
  }

  async run() {
    try {
      await this.generateReconciliationReport();
    } catch (error) {
      console.error('❌ Error during reconciliation:', error);
      process.exit(1);
    }
  }
}

// Run the reconciliation
const reconciler = new EntityUnitReconciliation();
reconciler.run();

export default EntityUnitReconciliation;
