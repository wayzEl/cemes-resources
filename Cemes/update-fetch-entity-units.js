#!/usr/bin/env node

import { neon } from '@neondatabase/serverless';
import dotenv from 'dotenv';
dotenv.config();

class EntityUnitUpdater {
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
    const currentEntityUnits = new Map();
    branches.forEach(branch => {
      currentEntityUnits.set(branch.unitTitle, branch.unitId);
    });

    console.log(`✅ Retrieved ${branches.length} current entity units`);
    return currentEntityUnits;
  }

  async updateFetchMissingDateScript() {
    console.log('🔧 Updating fetch-missing-date.js with current entity units...\n');

    const currentUnits = await this.getCurrentCemesEntityUnits();
    
    // Convert to the format needed for the script
    const entityUnitObject = {};
    for (const [branchName, entityUnit] of currentUnits) {
      entityUnitObject[branchName] = entityUnit;
    }

    // Generate the new getBranchMap function
    const newGetBranchMapFunction = `  async getBranchMap() {
    if (this.branchMap) return this.branchMap;

    // Entity units fetched from CEMES API on ${new Date().toISOString().split('T')[0]}
    const entityUnitMap = ${JSON.stringify(entityUnitObject, null, 6).replace(/^/gm, '    ')};

    this.branchMap = new Map(Object.entries(entityUnitMap));
    return this.branchMap;
  }`;

    console.log('Updated entity unit mappings:');
    console.log('Branch'.padEnd(15) + 'Entity Unit');
    console.log('-'.repeat(25));
    
    // Show first 10 mappings as sample
    let count = 0;
    for (const [branch, unit] of currentUnits) {
      if (count < 10) {
        console.log(branch.padEnd(15) + unit);
        count++;
      }
    }
    if (currentUnits.size > 10) {
      console.log(`... and ${currentUnits.size - 10} more`);
    }

    return newGetBranchMapFunction;
  }

  async run() {
    try {
      console.log('🚀 Updating Data Fetching Script with Current Entity Units\n');
      console.log('=' .repeat(55));

      const newFunction = await this.updateFetchMissingDateScript();

      console.log('\n' + '=' .repeat(55));
      console.log('🎯 NEXT STEPS:');
      console.log('1. Replace the getBranchMap() function in fetch-missing-date.js');
      console.log('2. Test the updated script with a recent date');
      console.log('3. Verify entity units match current CEMES API');
      
      console.log('\n📝 New getBranchMap function:');
      console.log(newFunction);

    } catch (error) {
      console.error('❌ Error:', error);
      process.exit(1);
    }
  }
}

const updater = new EntityUnitUpdater();
updater.run();
