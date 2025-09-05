#!/usr/bin/env node

/**
 * Neon PostgreSQL Backfill Script from July 27th
 * 
 * This script will backfill data from July 27, 2025 to today using:
 * - Correct YYYY-MM-DD date format
 * - Existing working CEMES API integration
 * - Direct Neon PostgreSQL insertion
 * - Progress tracking with error handling
 */

import { Pool } from 'pg';
import fetch from 'node-fetch';

const NEON_DATABASE_URL = "postgresql://neondb_owner:npg_o1OFW4VCmcrj@ep-cool-dust-abcqa7rx-pooler.eu-west-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require";

// CEMES API Client (simplified working version)
class CemesApiClient {
  constructor() {
    this.userId = null;
    this.baseUrl = 'https://api.cemesportal.com/api';
  }

  formatDate(date) {
    return date.toISOString().split('T')[0]; // ✅ Correct YYYY-MM-DD format
  }

  async login(credentials) {
    try {
      const response = await fetch(`${this.baseUrl}/Franchise/User/Login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json',
        },
        body: JSON.stringify(credentials),
        signal: AbortSignal.timeout(30000),
      });

      if (!response.ok) {
        throw new Error(`Login failed: ${response.status} ${response.statusText}`);
      }

      const data = await response.json();
      
      if (data.statusCode === 200 && data.message === "Login Succeeded") {
        this.userId = data.userDataViewModel?.userId;
        return { success: true, data };
      } else {
        throw new Error(`Login failed: ${data.message || 'Unknown error'}`);
      }
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  async getCollectionsToday(branchName, startDate, endDate) {
    try {
      const queryParams = new URLSearchParams({
        investorId: this.userId.toString(),
        startDate: this.formatDate(startDate),
        endDate: this.formatDate(endDate),
        ...(branchName && { branchName })
      });
      
      const response = await fetch(`${this.baseUrl}/Franchise/CollectionsToday?${queryParams}`, {
        method: 'POST',
        headers: {
          'Accept': '*/*',
          'Content-Type': 'application/json',
        },
        body: '',
        signal: AbortSignal.timeout(30000),
      });

      if (!response.ok) {
        return { success: false, error: `Collections API failed: ${response.status}` };
      }

      const data = await response.json();
      return { success: true, data: Array.isArray(data) ? data : [] };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  async getDisbursementsToday(branchName, startDate, endDate) {
    try {
      const queryParams = new URLSearchParams({
        investorId: this.userId.toString(),
        startDate: this.formatDate(startDate),
        endDate: this.formatDate(endDate),
        ...(branchName && { branchName })
      });
      
      const response = await fetch(`${this.baseUrl}/Franchise/DisbursementsToday?${queryParams}`, {
        method: 'POST',
        headers: {
          'Accept': '*/*',
          'Content-Type': 'application/json',
        },
        body: '',
        signal: AbortSignal.timeout(30000),
      });

      if (!response.ok) {
        return { success: false, error: `Disbursements API failed: ${response.status}` };
      }

      const data = await response.json();
      return { success: true, data: Array.isArray(data) ? data : [] };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  async getInvestorWithdrawalsDaily(branchName, startDate, endDate) {
    try {
      const response = await fetch(`${this.baseUrl}/Franchise/InvestorWithdrawalsDaily`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json',
        },
        body: JSON.stringify({ investorId: this.userId }),
        signal: AbortSignal.timeout(30000),
      });

      if (!response.ok) {
        return { success: false, error: `Withdrawals API failed: ${response.status}` };
      }

      const data = await response.json();
      return { success: true, data: Array.isArray(data) ? data : [] };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }
}

async function backfillNeonFromJuly27() {
  const startDate = new Date('2025-07-27'); // July 27, 2025
  const endDate = new Date(); // Today
  
  console.log('🚀 NEON POSTGRESQL BACKFILL FROM JULY 27TH');
  console.log('='.repeat(50));
  console.log(`📅 Start Date: ${startDate.toISOString().split('T')[0]} (July 27, 2025)`);
  console.log(`📅 End Date: ${endDate.toISOString().split('T')[0]} (Today)`);
  console.log(`📊 Date Format: YYYY-MM-DD (ISO Standard) ✅`);
  console.log(`🗄️  Database: Neon PostgreSQL`);
  console.log('');
  
  // Calculate total days
  const totalDays = Math.ceil((endDate - startDate) / (1000 * 60 * 60 * 24)) + 1;
  console.log(`📈 Total days to process: ${totalDays}`);
  console.log('');
  
  // Initialize connections
  const pool = new Pool({ connectionString: NEON_DATABASE_URL });
  const cemesApi = new CemesApiClient();
  
  try {
    // Test database connection
    console.log('🔧 Testing database connection...');
    const testResult = await pool.query('SELECT COUNT(*) FROM opening_balances');
    console.log(`✅ Database connected. Opening balances: ${testResult.rows[0].count}`);
    
    // Login to CEMES API
    console.log('🔐 Logging into CEMES API...');
    const loginResult = await cemesApi.login({ 
      username: "TestInvestor", 
      password: "@Cemes2030." 
    });
    
    if (!loginResult.success) {
      throw new Error(`CEMES API login failed: ${loginResult.error}`);
    }
    
    console.log(`✅ CEMES API login successful (User ID: ${cemesApi.userId})`);
    console.log('');
    
    // Get all branches
    const branchesResult = await pool.query(`
      SELECT DISTINCT branch_name, entity_unit 
      FROM opening_balances 
      ORDER BY branch_name
    `);
    const branches = branchesResult.rows;
    console.log(`🏢 Found ${branches.length} branches to process`);
    console.log('');

    const results = {
      successful: [],
      failed: [],
      skipped: []
    };

    let processedDays = 0;

    // Process each day
    for (let d = new Date(startDate); d <= endDate; d.setDate(d.getDate() + 1)) {
      const dateStr = d.toISOString().split('T')[0];
      processedDays++;
      
      // Progress bar
      const progress = Math.floor((processedDays / totalDays) * 40);
      const progressBar = '█'.repeat(progress) + '░'.repeat(40 - progress);
      const percentage = Math.floor((processedDays / totalDays) * 100);
      
      console.log(`📅 [${processedDays}/${totalDays}] [${progressBar}] ${percentage}% - Processing ${dateStr}...`);
      
      try {
        let successfulBranches = 0;
        let totalTransactions = { collections: 0, disbursements: 0, withdrawals: 0 };
        
        for (let branchIndex = 0; branchIndex < branches.length; branchIndex++) {
          const branch = branches[branchIndex];
          const branchProgress = Math.floor(((branchIndex + 1) / branches.length) * 20);
          const branchBar = '▓'.repeat(branchProgress) + '░'.repeat(20 - branchProgress);
          
          process.stdout.write(`\r  🏢 [${branchBar}] ${branchIndex + 1}/${branches.length} Processing ${branch.branch_name.padEnd(15)}...`);
          
          try {
            // Fetch data from CEMES API
            const date = new Date(dateStr);
            console.log(`\n    📡 Fetching data for ${branch.branch_name}...`);
            
            const [collectionsResult, disbursementsResult, withdrawalsResult] = await Promise.all([
              cemesApi.getCollectionsToday(branch.branch_name, date, date),
              cemesApi.getDisbursementsToday(branch.branch_name, date, date),
              cemesApi.getInvestorWithdrawalsDaily(branch.branch_name, date, date)
            ]);

            const collections = collectionsResult.data || [];
            const disbursements = disbursementsResult.data || [];
            const withdrawals = withdrawalsResult.data || [];
            
            console.log(`    📊 API Response: Collections(${collections.length}), Disbursements(${disbursements.length}), Withdrawals(${withdrawals.length})`);
            
            // Store individual transactions with detailed logging
            if (collections.length > 0) {
              console.log(`    💰 Storing ${collections.length} collections...`);
              await storeTransactions(pool, 'collections', collections, branch, dateStr);
            }
            
            if (disbursements.length > 0) {
              console.log(`    💸 Storing ${disbursements.length} disbursements...`);
              await storeTransactions(pool, 'disbursements', disbursements, branch, dateStr);
            }
            
            if (withdrawals.length > 0) {
              console.log(`    🏦 Storing ${withdrawals.length} withdrawals...`);
              await storeTransactions(pool, 'withdrawals', withdrawals, branch, dateStr);
            }
            
            // Calculate totals
            const collectionsTotal = collections.reduce((sum, t) => sum + (t.transAmount || 0), 0);
            const disbursementsTotal = disbursements.reduce((sum, t) => sum + (t.disbursedAmount || t.transAmount || 0), 0);
            const withdrawalsTotal = withdrawals.reduce((sum, w) => sum + (w.amount || 0), 0);
            const netCashFlow = collectionsTotal - disbursementsTotal - withdrawalsTotal;
            
            console.log(`    📈 Totals: C=${collectionsTotal.toLocaleString()}, D=${disbursementsTotal.toLocaleString()}, W=${withdrawalsTotal.toLocaleString()}, Net=${netCashFlow.toLocaleString()}`);
            
            // Get opening balance
            const openingBalanceResult = await pool.query(`
              SELECT amount FROM opening_balances 
              WHERE branch_name = $1 AND entity_unit = $2
            `, [branch.branch_name, branch.entity_unit]);
            
            const openingBalance = openingBalanceResult.rows[0]?.amount || 0;
            const closingBalance = openingBalance + netCashFlow;
            
            console.log(`    🏦 Balance: Opening=${openingBalance.toLocaleString()}, Closing=${closingBalance.toLocaleString()}`);
            
            // Insert daily snapshot
            await pool.query(`
              INSERT INTO daily_snapshots (
                snapshot_date, branch_name, entity_unit, 
                collections, disbursements, withdrawals, 
                net_cash_flow, closing_balance, status, created_at
              ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
              ON CONFLICT (snapshot_date, entity_unit) 
              DO UPDATE SET
                collections = EXCLUDED.collections,
                disbursements = EXCLUDED.disbursements,
                withdrawals = EXCLUDED.withdrawals,
                net_cash_flow = EXCLUDED.net_cash_flow,
                closing_balance = EXCLUDED.closing_balance,
                status = EXCLUDED.status
            `, [
              dateStr, branch.branch_name, branch.entity_unit,
              collectionsTotal, disbursementsTotal, withdrawalsTotal,
              netCashFlow, closingBalance, 'completed', new Date()
            ]);
            
            console.log(`    ✅ Snapshot created for ${branch.branch_name}`);
            
            totalTransactions.collections += collections.length;
            totalTransactions.disbursements += disbursements.length;
            totalTransactions.withdrawals += withdrawals.length;
            successfulBranches++;
            
            // Small delay between branches
            await new Promise(resolve => setTimeout(resolve, 100));
            
          } catch (branchError) {
            console.warn(`\n    ❌ ${branch.branch_name} failed: ${branchError.message}`);
          }
        }
        
        console.log(`  ✅ Success for ${dateStr} - ${successfulBranches}/${branches.length} branches`);
        console.log(`     📊 Collections: ${totalTransactions.collections}, Disbursements: ${totalTransactions.disbursements}, Withdrawals: ${totalTransactions.withdrawals}`);
        results.successful.push(dateStr);
        
      } catch (error) {
        console.error(`  ❌ Failed for ${dateStr}: ${error.message}`);
        results.failed.push({date: dateStr, error: error.message});
      }
      
      // Brief pause between dates
      if (processedDays < totalDays) {
        await new Promise(resolve => setTimeout(resolve, 1000)); // 1 second pause
      }
    }

    // Final Results Summary
    console.log('\n' + '='.repeat(50));
    console.log('📊 NEON BACKFILL PROCESS COMPLETED');
    console.log('='.repeat(50));
    
    console.log(`✅ Successful: ${results.successful.length} days`);
    if (results.successful.length > 0) {
      console.log('   Dates:', results.successful.join(', '));
    }
    
    console.log(`❌ Failed: ${results.failed.length} days`);
    if (results.failed.length > 0) {
      results.failed.forEach(item => {
        console.log(`   ${item.date}: ${item.error}`);
      });
    }
    
    console.log(`\n📈 Success Rate: ${((results.successful.length / totalDays) * 100).toFixed(1)}%`);
    
    // Verify data was added
    console.log('\n🔍 Verifying data was added...');
    const verifyResults = await pool.query(`
      SELECT 
        'collections' as table_name, COUNT(*) as count FROM collections
      UNION ALL
      SELECT 'disbursements', COUNT(*) FROM disbursements
      UNION ALL  
      SELECT 'withdrawals', COUNT(*) FROM withdrawals
      UNION ALL
      SELECT 'daily_snapshots', COUNT(*) FROM daily_snapshots
    `);
    
    console.log('📊 Final database counts:');
    verifyResults.rows.forEach(row => {
      console.log(`   ${row.table_name}: ${row.count} records`);
    });
    
    console.log('\n🎉 Neon PostgreSQL backfill from July 27th completed!');
    
    if (results.successful.length === totalDays) {
      console.log('🌟 All days processed successfully!');
    } else if (results.successful.length > 0) {
      console.log('⚠️  Some days had issues, but data was processed.');
    }
    
  } catch (error) {
    console.error('💥 Fatal error in backfill process:', error);
    throw error;
  } finally {
    await pool.end();
  }
}

async function storeTransactions(pool, type, transactions, branch, dateStr) {
  if (!transactions.length) return;
  
  let stored = 0;
  let duplicates = 0;
  let errors = 0;
  
  for (const trx of transactions) {
    try {
      const query = getInsertQuery(type);
      const values = mapTransactionValues(type, trx, branch);
      
      await pool.query(query, values);
      stored++;
      
      // Show progress for larger batches
      if (transactions.length > 10 && stored % 10 === 0) {
        process.stdout.write(`\r      📝 Storing ${type}: ${stored}/${transactions.length}`);
      }
      
    } catch (error) {
      if (error.message.includes('duplicate key') || error.message.includes('unique constraint')) {
        duplicates++;
      } else {
        errors++;
        console.warn(`\n      ⚠️  Transaction insert failed for ${type}:`, error.message);
      }
    }
  }
  
  if (transactions.length > 10) {
    console.log(`\n      ✅ ${type}: ${stored} stored, ${duplicates} duplicates, ${errors} errors`);
  } else if (stored > 0) {
    console.log(`      ✅ ${type}: ${stored} stored`);
  }
}

function getInsertQuery(type) {
  switch (type) {
    case 'collections':
      return `
        INSERT INTO collections (entity_unit, ro, branch_name, trans_amount, trans_time, loan_id, date_stored, api_sync_id)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        ON CONFLICT (api_sync_id) DO NOTHING
      `;
    case 'disbursements':
      return `
        INSERT INTO disbursements (entity_unit, ro, branch_name, trans_amount, trans_time, loan_id, disbursed_amount, mpesa_charges, disbursment_date, date_stored, api_sync_id)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
        ON CONFLICT (api_sync_id) DO NOTHING
      `;
    case 'withdrawals':
      return `
        INSERT INTO withdrawals (entity_unit, branch_name, investor_id, amount, mpesa_charges, create_date, date_stored, api_sync_id)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        ON CONFLICT (api_sync_id) DO NOTHING
      `;
  }
}

function mapTransactionValues(type, trx, branch) {
  const now = new Date();
  const syncId = trx.id || `${type}_${branch.entity_unit}_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  
  if (type === 'withdrawals') {
    return [
      branch.entity_unit,
      branch.branch_name,
      trx.investorId || 33906, // Default to our investor ID
      trx.amount || 0,
      trx.mpesaCharges || 0,
      new Date(trx.transTime || trx.createdAt || trx.createDate || now),
      now,
      syncId
    ];
  } else if (type === 'disbursements') {
    const transTime = new Date(trx.transTime || trx.createdAt || now);
    return [
      branch.entity_unit,
      trx.ro || null,
      branch.branch_name,
      trx.transAmount || 0,
      transTime,
      trx.loanId || null,
      trx.disbursedAmount || trx.transAmount || 0,
      trx.mpesaCharges || 0,
      transTime, // disbursment_date same as trans_time
      now,
      syncId
    ];
  } else { // collections
    return [
      branch.entity_unit,
      trx.ro || null,
      branch.branch_name,
      trx.transAmount || 0,
      new Date(trx.transTime || trx.createdAt || now),
      trx.loanId || null,
      now,
      syncId
    ];
  }
}

backfillNeonFromJuly27().catch(error => {
  console.error('💥 Fatal error in backfill process:', error);
  process.exit(1);
});