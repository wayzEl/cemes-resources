#!/usr/bin/env node
import { Pool } from 'pg';

const NEON_DATABASE_URL = "postgresql://neondb_owner:npg_o1OFW4VCmcrj@ep-cool-dust-abcqa7rx-pooler.eu-west-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require";

async function cleanupCorruptedData() {
  const pool = new Pool({ connectionString: NEON_DATABASE_URL });
  
  try {
    console.log('🧹 Starting database cleanup...');
    console.log('⚠️  WARNING: This will clear all transaction data while preserving opening balances');
    
    // Get current counts before cleanup
    console.log('\n📊 Current data counts:');
    
    const tables = ['daily_snapshots', 'collections', 'disbursements', 'withdrawals', 'cash_flow_entries', 'sync_tracker'];
    
    for (const table of tables) {
      try {
        const result = await pool.query(`SELECT COUNT(*) as count FROM ${table}`);
        console.log(`  ${table}: ${result.rows[0].count} records`);
      } catch (error) {
        console.log(`  ${table}: Error counting (${error.message})`);
      }
    }
    
    // Verify we're keeping opening_balances
    const openingBalancesResult = await pool.query('SELECT COUNT(*) as count FROM opening_balances');
    console.log(`  opening_balances: ${openingBalancesResult.rows[0].count} records (WILL BE PRESERVED)`);
    
    console.log('\n🚨 Starting cleanup in 3 seconds...');
    await new Promise(resolve => setTimeout(resolve, 3000));
    
    // Clear corrupted tables (preserve opening_balances)
    console.log('\n🗑️  Clearing corrupted data tables...');
    
    for (const table of tables) {
      try {
        console.log(`  Clearing ${table}...`);
        await pool.query(`TRUNCATE TABLE ${table} CASCADE`);
        console.log(`  ✅ ${table} cleared`);
      } catch (error) {
        console.log(`  ⚠️  ${table}: ${error.message}`);
      }
    }
    
    // Verify cleanup
    console.log('\n✅ Cleanup verification:');
    for (const table of tables) {
      try {
        const result = await pool.query(`SELECT COUNT(*) as count FROM ${table}`);
        console.log(`  ${table}: ${result.rows[0].count} records`);
      } catch (error) {
        console.log(`  ${table}: Error verifying (${error.message})`);
      }
    }
    
    // Confirm opening_balances are still intact
    const finalOpeningBalances = await pool.query('SELECT COUNT(*) as count FROM opening_balances');
    console.log(`  opening_balances: ${finalOpeningBalances.rows[0].count} records (PRESERVED ✅)`);
    
    console.log('\n🎉 Database cleanup completed successfully!');
    console.log('📋 Ready for fresh data backfill from July 27th onwards');
    
  } catch (error) {
    console.error('❌ Cleanup failed:', error.message);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

cleanupCorruptedData();