#!/usr/bin/env node

import { Pool } from 'pg';
import fetch from 'node-fetch';
import fs from 'fs';

const POSTGRES_URL = process.env.POSTGRES_URL || "postgresql://neondb_owner:npg_C5P3mQ5Tc4IM@ep-small-mouse-a5vhcmfz.us-east-2.aws.neon.tech/neondb?sslmode=require";

class MissingDataAnalyzer {
  constructor() {
    this.pool = new Pool({ connectionString: POSTGRES_URL });
    this.sessionCookies = null;
  }

  async loginToMyBranch() {
    console.log('🔐 Logging into MyBranch Portal...');
    try {
      const response = await fetch('https://mybranch.cemesportal.com/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: JSON.stringify({ username: "TestInvestor", password: "@Cemes2030." }),
      });

      // Read cookies from file
      this.sessionCookies = fs.readFileSync('/tmp/cookies.txt', 'utf8').trim();
      console.log('✅ Using existing session cookies');
    } catch (error) {
      console.error('❌ Login failed:', error.message);
      throw error;
    }
  }

  async getCurrentOfficialData() {
    if (!this.sessionCookies) {
      await this.loginToMyBranch();
    }

    console.log('📊 Fetching current official data...');
    
    const endpoints = {
      collections: 'collections-today',
      disbursements: 'disbursements-today',
      withdrawals: 'withdrawals-daily'
    };

    const officialData = {};
    
    for (const [type, endpoint] of Object.entries(endpoints)) {
      try {
        const response = await fetch(`https://mybranch.cemesportal.com/api/cemes/${endpoint}`, {
          headers: { 'Cookie': this.sessionCookies }
        });
        
        if (response.ok) {
          const data = await response.json();
          officialData[type] = data;
          console.log(`✅ ${type}: ${data.length} records`);
        } else {
          console.error(`❌ Failed to fetch ${type}: ${response.status}`);
          officialData[type] = [];
        }
      } catch (error) {
        console.error(`❌ Error fetching ${type}:`, error.message);
        officialData[type] = [];
      }
    }
    
    return officialData;
  }

  async getCurrentDatabaseData() {
    console.log('📊 Fetching current database data...');
    
    const queries = {
      collections: `SELECT * FROM collections WHERE trans_time::date = '2025-08-06' ORDER BY trans_time`,
      disbursements: `SELECT * FROM disbursements WHERE trans_time::date = '2025-08-06' ORDER BY trans_time`,
      withdrawals: `SELECT * FROM withdrawals WHERE trans_time::date = '2025-08-06' ORDER BY trans_time`
    };

    const databaseData = {};
    
    for (const [type, query] of Object.entries(queries)) {
      try {
        const result = await this.pool.query(query);
        databaseData[type] = result.rows;
        console.log(`✅ Database ${type}: ${result.rows.length} records`);
      } catch (error) {
        console.error(`❌ Database query failed for ${type}:`, error.message);
        databaseData[type] = [];
      }
    }
    
    return databaseData;
  }

  findMissingRecords(officialData, databaseData) {
    console.log('\n🔍 Analyzing missing records...');
    
    const missing = {};
    
    for (const type of ['collections', 'disbursements', 'withdrawals']) {
      const official = officialData[type] || [];
      const database = databaseData[type] || [];
      
      // Create sets of unique identifiers from database
      const databaseIds = new Set();
      database.forEach(record => {
        // Create unique key based on multiple fields to avoid duplicates
        const key = `${record.trans_amount}_${record.entity_unit}_${record.trans_time}`;
        databaseIds.add(key);
      });
      
      // Find records in official data that aren't in database
      const missingRecords = official.filter(record => {
        const key = `${record.transAmount || record.disbursedAmount || record.amount}_${record.entityUnit}_${record.transTime}`;
        return !databaseIds.has(key);
      });
      
      missing[type] = missingRecords;
      
      console.log(`📊 ${type.toUpperCase()}:`);
      console.log(`   Official: ${official.length} records`);
      console.log(`   Database: ${database.length} records`);
      console.log(`   Missing:  ${missingRecords.length} records`);
      
      if (missingRecords.length > 0) {
        console.log(`   📝 Sample missing record:`, JSON.stringify(missingRecords[0], null, 2));
      }
    }
    
    return missing;
  }

  async backfillMissingData(missingData) {
    console.log('\n🔄 Starting backfill of missing data...');
    
    let totalProcessed = 0;
    
    for (const [type, records] of Object.entries(missingData)) {
      if (records.length === 0) {
        console.log(`✅ No missing ${type} data to backfill`);
        continue;
      }
      
      console.log(`🔄 Backfilling ${records.length} missing ${type} records...`);
      
      try {
        const processed = await this.insertRecords(type, records);
        totalProcessed += processed;
        console.log(`✅ Successfully backfilled ${processed} ${type} records`);
      } catch (error) {
        console.error(`❌ Failed to backfill ${type}:`, error.message);
      }
    }
    
    console.log(`\n🎉 Backfill complete! Total processed: ${totalProcessed} records`);
    return totalProcessed;
  }

  async insertRecords(type, records) {
    if (records.length === 0) return 0;

    const batchSize = 100;
    let processed = 0;

    for (let i = 0; i < records.length; i += batchSize) {
      const batch = records.slice(i, i + batchSize);
      
      try {
        if (type === 'collections') {
          await this.insertCollections(batch);
        } else if (type === 'disbursements') {
          await this.insertDisbursements(batch);
        } else if (type === 'withdrawals') {
          await this.insertWithdrawals(batch);
        }
        
        processed += batch.length;
        console.log(`   📝 Processed ${processed}/${records.length} ${type} records`);
      } catch (error) {
        console.error(`❌ Batch insert failed for ${type}:`, error.message);
        // Continue with next batch
      }
    }

    return processed;
  }

  async insertCollections(collections) {
    const values = collections.map(c => [
      c.transAmount,
      c.entityUnit,
      c.transTime,
      c.transId,
      c.transType || 'collection',
      c.branchName || 'Unknown'
    ]);

    const query = `
      INSERT INTO collections (trans_amount, entity_unit, trans_time, trans_id, trans_type, branch_name)
      VALUES ${values.map((_, i) => `($${i * 6 + 1}, $${i * 6 + 2}, $${i * 6 + 3}, $${i * 6 + 4}, $${i * 6 + 5}, $${i * 6 + 6})`).join(', ')}
      ON CONFLICT (trans_id) DO UPDATE SET
        trans_amount = EXCLUDED.trans_amount,
        trans_time = EXCLUDED.trans_time
    `;

    await this.pool.query(query, values.flat());
  }

  async insertDisbursements(disbursements) {
    const values = disbursements.map(d => [
      d.disbursedAmount,
      d.entityUnit,
      d.transTime,
      d.transId,
      d.transType || 'disbursement',
      d.branchName || 'Unknown'
    ]);

    const query = `
      INSERT INTO disbursements (disbursed_amount, entity_unit, trans_time, trans_id, trans_type, branch_name)
      VALUES ${values.map((_, i) => `($${i * 6 + 1}, $${i * 6 + 2}, $${i * 6 + 3}, $${i * 6 + 4}, $${i * 6 + 5}, $${i * 6 + 6})`).join(', ')}
      ON CONFLICT (trans_id) DO UPDATE SET
        disbursed_amount = EXCLUDED.disbursed_amount,
        trans_time = EXCLUDED.trans_time
    `;

    await this.pool.query(query, values.flat());
  }

  async insertWithdrawals(withdrawals) {
    const values = withdrawals.map(w => [
      w.amount,
      w.entityUnit,
      w.transTime,
      w.transId,
      w.transType || 'withdrawal',
      w.branchName || 'Unknown'
    ]);

    const query = `
      INSERT INTO withdrawals (amount, entity_unit, trans_time, trans_id, trans_type, branch_name)
      VALUES ${values.map((_, i) => `($${i * 6 + 1}, $${i * 6 + 2}, $${i * 6 + 3}, $${i * 6 + 4}, $${i * 6 + 5}, $${i * 6 + 6})`).join(', ')}
      ON CONFLICT (trans_id) DO UPDATE SET
        amount = EXCLUDED.amount,
        trans_time = EXCLUDED.trans_time
    `;

    await this.pool.query(query, values.flat());
  }

  async run() {
    try {
      console.log('🚀 Starting missing data analysis and backfill...\n');
      
      // Get current data from both sources
      const [officialData, databaseData] = await Promise.all([
        this.getCurrentOfficialData(),
        this.getCurrentDatabaseData()
      ]);
      
      // Find missing records
      const missingData = this.findMissingRecords(officialData, databaseData);
      
      // Backfill missing data
      const totalProcessed = await this.backfillMissingData(missingData);
      
      console.log('\n✅ Analysis and backfill completed successfully!');
      console.log(`📊 Total records processed: ${totalProcessed}`);
      
    } catch (error) {
      console.error('❌ Analysis failed:', error.message);
      throw error;
    } finally {
      await this.pool.end();
    }
  }
}

// Run the analysis
const analyzer = new MissingDataAnalyzer();
analyzer.run().catch(console.error);