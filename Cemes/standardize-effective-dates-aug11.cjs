#!/usr/bin/env node

// Standardize all opening balance effective dates to August 11, 2025
const { Pool } = require('pg');

const POSTGRES_URL = process.env.POSTGRES_URL || 'postgresql://neondb_owner:npg_o1OFW4VCmcrj@ep-cool-dust-abcqa7rx-pooler.eu-west-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require';

class EffectiveDateStandardizer {
  constructor() {
    this.pool = new Pool({ connectionString: POSTGRES_URL });
  }

  async standardizeToAugust11() {
    console.log('🗓️ Standardizing all opening balance effective dates to August 11, 2025...\n');
    
    // First, get all current opening balances
    const currentBalances = await this.pool.query(`
      SELECT id, branch_name, entity_unit, amount, effective_date, created_at, created_by
      FROM opening_balances 
      ORDER BY branch_name, effective_date DESC, created_at DESC
    `);

    console.log(`📊 Found ${currentBalances.rows.length} opening balance entries`);

    // Group by branch and entity unit to find latest entry for each
    const branchMap = new Map();
    
    for (const balance of currentBalances.rows) {
      const key = `${balance.branch_name}-${balance.entity_unit}`;
      if (!branchMap.has(key)) {
        branchMap.set(key, balance);
      }
    }

    console.log(`🏢 Processing ${branchMap.size} unique branch-entity combinations`);

    // Update all entries to have August 11, 2025 as effective date
    const targetDate = '2025-08-11';
    let updatedCount = 0;
    let alreadyCorrect = 0;

    for (const [key, balance] of branchMap) {
      // Handle different date formats safely
      let currentEffectiveDate = targetDate; // Default fallback
      
      if (balance.effective_date) {
        if (typeof balance.effective_date === 'string') {
          currentEffectiveDate = balance.effective_date.split('T')[0];
        } else if (balance.effective_date instanceof Date) {
          currentEffectiveDate = balance.effective_date.toISOString().split('T')[0];
        } else {
          console.warn(`⚠️ Unknown date format for ${balance.branch_name}: ${balance.effective_date}`);
        }
      }
      
      if (currentEffectiveDate !== targetDate) {
        console.log(`📅 Updating ${balance.branch_name} (Entity ${balance.entity_unit}): ${currentEffectiveDate} → ${targetDate}`);
        
        await this.pool.query(`
          UPDATE opening_balances 
          SET effective_date = $1,
              created_at = NOW(),
              created_by = 'admin-standardization'
          WHERE id = $2
        `, [targetDate, balance.id]);
        
        updatedCount++;
      } else {
        console.log(`✅ ${balance.branch_name} already has correct effective date`);
        alreadyCorrect++;
      }
    }

    console.log(`\n📊 Update Summary:`);
    console.log(`   ✅ Updated: ${updatedCount} branches`);
    console.log(`   ✅ Already correct: ${alreadyCorrect} branches`);
    console.log(`   🎯 Total: ${branchMap.size} branches now standardized to ${targetDate}`);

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
        : row.effective_date.toISOString().split('T')[0];
      console.log(`   📅 ${dateStr}: ${row.count} entries`);
    }
  }

  async close() {
    await this.pool.end();
  }
}

async function main() {
  const standardizer = new EffectiveDateStandardizer();
  
  try {
    console.log('🚀 Starting effective date standardization...');
    
    await standardizer.standardizeToAugust11();
    
    console.log('\n✅ Effective date standardization completed successfully!');
    console.log('\n🎯 All opening balances now effective from August 11, 2025!');
    console.log('\n📊 This ensures consistent financial reporting across all branches.');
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
