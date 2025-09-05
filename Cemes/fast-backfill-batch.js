#!/usr/bin/env node

/**
 * FAST Batch Backfill - July 27th to Present
 * 
 * Optimizations:
 * - 3 API calls per date (not 67×3 = 201!)
 * - Fetch all data once, filter by branch in code  
 * - Batch insert transactions for speed
 * - No duplicate data storage
 */

import { Pool } from 'pg';
import fetch from 'node-fetch';

const NEON_DATABASE_URL = "postgresql://neondb_owner:npg_o1OFW4VCmcrj@ep-cool-dust-abcqa7rx-pooler.eu-west-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require";

class FastCemesApi {
  constructor() {
    this.baseUrl = 'https://api.cemesportal.com/api';
    this.userId = null;
  }

  formatDate(date) {
    return date.toISOString().split('T')[0];
  }

  async login() {
    const response = await fetch(`${this.baseUrl}/Franchise/User/Login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify({ username: "TestInvestor", password: "@Cemes2030." }),
    });

    const data = await response.json();
    if (data.statusCode === 200) {
      this.userId = data.userDataViewModel.userId;
      return { success: true, data };
    }
    throw new Error(`Login failed: ${data.message}`);
  }

  // Fetch ALL data for a date (no branch filter)
  async getAllDataForDate(date) {
    const dateStr = this.formatDate(date);
    console.log(`  📡 Fetching ALL data for ${dateStr}...`);
    
    const queryParams = new URLSearchParams({
      investorId: this.userId.toString(),
      startDate: dateStr,
      endDate: dateStr
    });
    
    const [collectionsResult, disbursementsResult, withdrawalsResult] = await Promise.all([
      fetch(`${this.baseUrl}/Franchise/CollectionsToday?${queryParams}`, {
        method: 'POST',
        headers: { 'Accept': '*/*', 'Content-Type': 'application/json' },
        body: '',
      }).then(r => r.json()),
      
      fetch(`${this.baseUrl}/Franchise/DisbursementsToday?${queryParams}`, {
        method: 'POST',
        headers: { 'Accept': '*/*', 'Content-Type': 'application/json' },
        body: '',
      }).then(r => r.json()),
      
      fetch(`${this.baseUrl}/Franchise/InvestorWithdrawalsDaily`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: JSON.stringify({ investorId: this.userId }),
      }).then(r => r.json())
    ]);

    const collections = Array.isArray(collectionsResult) ? collectionsResult : [];
    const disbursements = Array.isArray(disbursementsResult) ? disbursementsResult : [];
    const withdrawals = Array.isArray(withdrawalsResult) ? withdrawalsResult : [];
    
    console.log(`  📊 Total API Data: Collections(${collections.length}), Disbursements(${disbursements.length}), Withdrawals(${withdrawals.length})`);
    
    return { collections, disbursements, withdrawals };
  }
}

async function fastBackfill() {
  const startDate = new Date('2025-07-27');
  const endDate = new Date();
  
  console.log('🚀 FAST BATCH BACKFILL FROM JULY 27TH');
  console.log('='.repeat(50));
  console.log(`📅 Date Range: ${startDate.toISOString().split('T')[0]} → ${endDate.toISOString().split('T')[0]}`);
  console.log(`⚡ Optimized: 3 API calls per date (instead of 201!)`);
  console.log('');
  
  const pool = new Pool({ connectionString: NEON_DATABASE_URL });
  const cemesApi = new FastCemesApi();
  
  try {
    // Login
    await cemesApi.login();
    console.log(`✅ CEMES API login successful (User ID: ${cemesApi.userId})`);
    
    // Get branches
    const branchesResult = await pool.query(`
      SELECT DISTINCT branch_name, entity_unit 
      FROM opening_balances 
      ORDER BY branch_name
    `);
    const branches = branchesResult.rows;
    console.log(`🏢 Found ${branches.length} branches`);
    
    // Create branch lookup map
    const branchMap = new Map();
    branches.forEach(branch => {
      branchMap.set(branch.branch_name, branch.entity_unit);
    });
    
    const dates = [];
    for (let d = new Date(startDate); d <= endDate; d.setDate(d.getDate() + 1)) {
      dates.push(new Date(d));
    }
    
    console.log(`📈 Processing ${dates.length} dates with batch optimization\n`);
    
    for (let dateIndex = 0; dateIndex < dates.length; dateIndex++) {
      const date = dates[dateIndex];
      const dateStr = date.toISOString().split('T')[0];
      const progress = Math.floor(((dateIndex + 1) / dates.length) * 40);
      const progressBar = '█'.repeat(progress) + '░'.repeat(40 - progress);
      
      console.log(`📅 [${dateIndex + 1}/${dates.length}] [${progressBar}] ${dateStr}`);
      
      try {
        // 🚀 FAST: Only 3 API calls per date!
        const { collections, disbursements, withdrawals } = await cemesApi.getAllDataForDate(date);
        
        // Filter and group by branch
        const branchData = new Map();
        branches.forEach(branch => {
          branchData.set(branch.branch_name, {
            collections: [],
            disbursements: [],
            withdrawals: [],
            entityUnit: branch.entity_unit
          });
        });
        
        // Distribute collections by branch
        collections.forEach(trx => {
          if (branchData.has(trx.branchName)) {
            branchData.get(trx.branchName).collections.push(trx);
          }
        });
        
        // Distribute disbursements by branch  
        disbursements.forEach(trx => {
          if (branchData.has(trx.branchName)) {
            branchData.get(trx.branchName).disbursements.push(trx);
          }
        });
        
        // Distribute withdrawals by branch
        withdrawals.forEach(trx => {
          if (branchData.has(trx.branchName)) {
            branchData.get(trx.branchName).withdrawals.push(trx);
          }
        });
        
        console.log(`  🔄 Processing ${branches.length} branches...`);
        
        // Batch insert all transactions first
        await batchInsertTransactions(pool, 'collections', collections, branchMap, dateStr);
        await batchInsertTransactions(pool, 'disbursements', disbursements, branchMap, dateStr);
        await batchInsertTransactions(pool, 'withdrawals', withdrawals, branchMap, dateStr);
        
        // Create daily snapshots for each branch
        let successfulBranches = 0;
        for (const [branchName, data] of branchData) {
          try {
            const collectionsTotal = data.collections.reduce((sum, t) => sum + (t.transAmount || 0), 0);
            const disbursementsTotal = data.disbursements.reduce((sum, t) => sum + (t.disbursedAmount || t.transAmount || 0), 0);
            const withdrawalsTotal = data.withdrawals.reduce((sum, w) => sum + (w.amount || 0), 0);
            const netCashFlow = collectionsTotal - disbursementsTotal - withdrawalsTotal;
            
            // Get opening balance
            const openingBalanceResult = await pool.query(`
              SELECT amount FROM opening_balances 
              WHERE branch_name = $1 AND entity_unit = $2
            `, [branchName, data.entityUnit]);
            
            const openingBalance = openingBalanceResult.rows[0]?.amount || 0;
            const closingBalance = openingBalance + netCashFlow;
            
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
              dateStr, branchName, data.entityUnit,
              collectionsTotal, disbursementsTotal, withdrawalsTotal,
              netCashFlow, closingBalance, 'completed', new Date()
            ]);
            
            successfulBranches++;
          } catch (branchError) {
            console.warn(`    ⚠️  ${branchName}: ${branchError.message}`);
          }
        }
        
        const totalTransactions = collections.length + disbursements.length + withdrawals.length;
        console.log(`  ✅ ${dateStr}: ${successfulBranches}/${branches.length} branches, ${totalTransactions} transactions`);
        
      } catch (dateError) {
        console.error(`  ❌ ${dateStr}: ${dateError.message}`);
      }
      
      // Brief pause
      await new Promise(resolve => setTimeout(resolve, 500));
    }
    
    // Final verification
    console.log('\n🔍 Final verification...');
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
    
    console.log('\n🎉 Fast batch backfill completed!');
    
  } catch (error) {
    console.error('💥 Fatal error:', error);
  } finally {
    await pool.end();
  }
}

async function batchInsertTransactions(pool, type, transactions, branchMap, dateStr) {
  if (!transactions.length) return;
  
  console.log(`    💾 Batch inserting ${transactions.length} ${type}...`);
  
  let inserted = 0;
  let duplicates = 0;
  let errors = 0;
  
  // Process in chunks of 100 for better performance
  const chunkSize = 100;
  for (let i = 0; i < transactions.length; i += chunkSize) {
    const chunk = transactions.slice(i, i + chunkSize);
    
    for (const trx of chunk) {
      try {
        const query = getInsertQuery(type);
        const values = mapTransactionValues(type, trx, branchMap, dateStr);
        
        if (values) {
          await pool.query(query, values);
          inserted++;
        }
      } catch (error) {
        if (error.message.includes('duplicate key') || error.message.includes('unique constraint')) {
          duplicates++;
        } else {
          errors++;
          if (errors <= 3) { // Only show first few errors
            console.warn(`      ⚠️  ${type} insert failed:`, error.message.substring(0, 100));
          }
        }
      }
    }
    
    // Show progress for large batches
    if (transactions.length > 100) {
      process.stdout.write(`\r      📝 ${type}: ${Math.min(i + chunkSize, transactions.length)}/${transactions.length}`);
    }
  }
  
  console.log(`\n      ✅ ${type}: ${inserted} inserted, ${duplicates} duplicates, ${errors} errors`);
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

function mapTransactionValues(type, trx, branchMap, dateStr) {
  const entityUnit = branchMap.get(trx.branchName);
  if (!entityUnit) return null; // Skip if branch not found
  
  const now = new Date();
  const syncId = trx.id || `${type}_${entityUnit}_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  
  if (type === 'withdrawals') {
    return [
      entityUnit,
      trx.branchName,
      trx.investorId || 33906,
      trx.amount || 0,
      trx.mpesaCharges || 0,
      new Date(trx.transTime || trx.createdAt || trx.createDate || now),
      now,
      syncId
    ];
  } else if (type === 'disbursements') {
    const transTime = new Date(trx.transTime || trx.createdAt || now);
    return [
      entityUnit,
      trx.ro || null,
      trx.branchName,
      trx.transAmount || 0,
      transTime,
      trx.loanId || null,
      trx.disbursedAmount || trx.transAmount || 0,
      trx.mpesaCharges || 0,
      transTime,
      now,
      syncId
    ];
  } else { // collections
    return [
      entityUnit,
      trx.ro || null,
      trx.branchName,
      trx.transAmount || 0,
      new Date(trx.transTime || trx.createdAt || now),
      trx.loanId || null,
      now,
      syncId
    ];
  }
}

fastBackfill();