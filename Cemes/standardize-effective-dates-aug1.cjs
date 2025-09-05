#!/usr/bin/env node

// Standardize all opening balance effective dates to August 1, 2025
const { Pool } = require('pg');

const POSTGRES_URL = process.env.POSTGRES_URL || 'postgresql://neondb_owner:npg_o1OFW4VCmcrj@ep-cool-dust-abcqa7rx-pooler.eu-west-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require';

class EffectiveDateStandardizer {
  constructor() {
    this.pool = new Pool({ connectionString: POSTGRES_URL });
  }

  async standardizeToAugust1() {
    console.log('🗓️ Standardizing all opening balance effective dates to August 1, 2025...\n');
    
    const targetDate = '2025-08-01';
    
    // Update all opening balances to August 1st effective date
    const updateResult = await this.pool.query(`
      UPDATE opening_balances 
      SET effective_date = $1,
          created_at = NOW(),
          created_by = 'admin-standardization-aug1'
      WHERE effective_date != $1
    `, [targetDate]);

    console.log(`📊 Updated ${updateResult.rowCount} opening balance entries to ${targetDate}`);

    // Verify the update
    const verificationResult = await this.pool.query(`
      SELECT 
        effective_date,
        COUNT(*) as count
      FROM opening_balances 
      GROUP BY effective_date 
      ORDER BY effective_date
    `);

    console.log(`\n🔍 Verification - Effective dates in system:`);
    for (const row of verificationResult.rows) {
      const dateStr = typeof row.effective_date === 'string' 
        ? row.effective_date.split('T')[0] 
        : new Date(row.effective_date).toISOString().split('T')[0];
      console.log(`   📅 ${dateStr}: ${row.count} entries`);
    }

    // Show sample of updated branches
    const sampleResult = await this.pool.query(`
      SELECT branch_name, entity_unit, amount, effective_date
      FROM opening_balances 
      ORDER BY branch_name
      LIMIT 5
    `);

    console.log(`\n📋 Sample updated entries:`);
    for (const row of sampleResult.rows) {
      const dateStr = typeof row.effective_date === 'string' 
        ? row.effective_date.split('T')[0] 
        : new Date(row.effective_date).toISOString().split('T')[0];
      console.log(`   🏢 ${row.branch_name}: ${row.amount.toLocaleString()} KES (${dateStr})`);
    }
  }

  async close() {
    await this.pool.end();
  }
}

async function main() {
  const standardizer = new EffectiveDateStandardizer();
  
  try {
    console.log('🚀 Starting effective date standardization to August 1st...');
    
    await standardizer.standardizeToAugust1();
    
    console.log('\n✅ Effective date standardization completed successfully!');
    console.log('\n🎯 All opening balances now effective from August 1, 2025!');
    console.log('\n📊 This will create a cleaner chart transition and eliminate the cliff recovery pattern.');
  } catch (error) {
    console.error('❌ Standardization failed:', error);
    process.exit(1);
  } finally {
    await standardizer.close();
  }
}

if (require.main === module) {
  main().catch(console.error);
}










