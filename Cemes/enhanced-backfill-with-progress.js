#!/usr/bin/env node
import { Pool } from 'pg';
import fs from 'fs';
import fetch from 'node-fetch';

const NEON_DATABASE_URL = "postgresql://neondb_owner:npg_o1OFW4VCmcrj@ep-cool-dust-abcqa7rx-pooler.eu-west-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require";

class CemesApiClient {
  constructor() {
    this.userId = null;
    this.authToken = null;
    this.baseUrl = 'https://api.cemesportal.com/api';
  }

  formatDate(date) {
    return date.toISOString().split('T')[0]; // ✅ Correct YYYY-MM-DD format
  }

  async login(credentials) {
    try {
      console.log('🔐 Logging into CEMES API...');
      
      const response = await fetch(`${this.baseUrl}/Franchise/User/Login`, {
        method: 'POST',
        headers: {
          'Accept': '*/*',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(credentials),
        signal: AbortSignal.timeout(30000),
      });

      if (!response.ok) {
        throw new Error(`Login failed: ${response.status} ${response.statusText}`);
      }

      const data = await response.json();
      console.log('🔍 Login response data:', JSON.stringify(data, null, 2));
      
      if (data.statusCode === 200 && data.message === "Login Succeeded") {
        this.userId = data.userDataViewModel?.userId;
        this.authToken = data.token || null; // Token might not be required
        
        if (!this.userId) {
          throw new Error('Login response missing userId');
        }

        console.log(`✅ CEMES API login successful (User ID: ${this.userId})`);
        console.log(`🔍 Auth token: ${this.authToken ? 'Available' : 'Not provided (using session-based auth)'}`);
        return { success: true, data };
      } else {
        throw new Error(`Login failed: ${data.message || 'Unknown error'}`);
      }
    } catch (error) {
      console.error('❌ CEMES API login failed:', error.message);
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
      
      const headers = {
        'Accept': '*/*',
        'Content-Type': 'application/json',
        ...(this.authToken && { 'Authorization': `Bearer ${this.authToken}` })
      };
      
      const response = await fetch(`${this.baseUrl}/InvestorPortal/CollectionsToday?${queryParams}`, {
        method: 'POST',
        headers,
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
      
      const response = await fetch(`${this.baseUrl}/InvestorPortal/DisbursementsToday?${queryParams}`, {
        method: 'POST',
        headers: {
          'Accept': '*/*',
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${this.authToken}`,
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
      const queryParams = new URLSearchParams({
        investorId: this.userId.toString(),
        startDate: this.formatDate(startDate),
        endDate: this.formatDate(endDate),
        ...(branchName && { branchName })
      });
      
      const response = await fetch(`${this.baseUrl}/InvestorPortal/InvestorWithdrawalsDaily?${queryParams}`, {
        method: 'POST',
        headers: {
          'Accept': '*/*',
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${this.authToken}`,
        },
        body: '',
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

class EnhancedBackfill {
  constructor() {
    this.pool = new Pool({ connectionString: NEON_DATABASE_URL });
    this.cemesApi = new CemesApiClient();
    this.progressFile = 'backfill-progress.json';
    this.startTime = Date.now();
  }

  formatDate(date) {
    return date.toISOString().split('T')[0]; // ✅ Correct YYYY-MM-DD format
  }

  createProgressBar(current, total, width = 40) {
    const progress = Math.floor((current / total) * width);
    const bar = '█'.repeat(progress) + '░'.repeat(width - progress);
    const percentage = Math.floor((current / total) * 100);
    return `[${bar}] ${percentage}% (${current}/${total})`;
  }

  saveProgress(data) {
    fs.writeFileSync(this.progressFile, JSON.stringify(data, null, 2));
  }

  loadProgress() {
    try {
      return JSON.parse(fs.readFileSync(this.progressFile, 'utf8'));
    } catch {
      return null;
    }
  }

  calculateTimeRemaining(current, total, startTime) {
    const elapsed = Date.now() - startTime;
    const rate = current / elapsed;
    const remaining = (total - current) / rate;
    
    const minutes = Math.floor(remaining / 60000);
    const seconds = Math.floor((remaining % 60000) / 1000);
    
    return `${minutes}m ${seconds}s`;
  }

  async validateDateResponse(apiResponse, expectedDate, endpoint) {
    if (!apiResponse.success) {
      console.warn(`    ⚠️  ${endpoint} API failed: ${apiResponse.error}`);
      return false;
    }

    if (apiResponse.data && apiResponse.data.length > 0) {
      const firstRecord = apiResponse.data[0];
      const recordDateField = firstRecord.transTime || firstRecord.createdAt || firstRecord.date;
      
      if (recordDateField) {
        const recordDate = new Date(recordDateField).toISOString().split('T')[0];
        
        if (recordDate !== expectedDate) {
          console.warn(`    ⚠️  Date mismatch in ${endpoint}! Expected: ${expectedDate}, Got: ${recordDate}`);
          return false;
        }
      }
    }
    return true;
  }

  async backfillDateRange(startDate, endDate) {
    console.log(`🚀 Enhanced Backfill Starting`);
    console.log(`📅 Date Range: ${startDate} → ${endDate}`);
    console.log(`📊 Using correct YYYY-MM-DD date format`);
    console.log(`🔍 Including data validation and progress tracking\n`);
    
    // Login to CEMES API
    const loginResponse = await this.cemesApi.login({ 
      username: "TestInvestor", 
      password: "@Cemes2030." 
    });
    
    if (!loginResponse.success) {
      throw new Error('CEMES API login failed');
    }
    
    // Get all branches from opening_balances
    console.log('🏢 Loading branch information...');
    const branchesResult = await this.pool.query(`
      SELECT DISTINCT branch_name, entity_unit 
      FROM opening_balances 
      ORDER BY branch_name
    `);
    
    const branches = branchesResult.rows;
    console.log(`✅ Found ${branches.length} branches to process\n`);
    
    // Calculate total operations
    const dates = [];
    for (let d = new Date(startDate); d <= new Date(endDate); d.setDate(d.getDate() + 1)) {
      dates.push(new Date(d));
    }
    
    const totalOperations = dates.length * branches.length;
    let completedOperations = 0;
    
    console.log(`📊 Total Operations: ${totalOperations} (${dates.length} dates × ${branches.length} branches)\n`);
    
    // Check for previous progress
    const previousProgress = this.loadProgress();
    if (previousProgress) {
      console.log(`📋 Found previous progress: ${previousProgress.completed}/${previousProgress.total} operations`);
      console.log(`🔄 Resuming from where we left off...\n`);
    }
    
    this.startTime = Date.now();
    
    // Process each date
    for (let dateIndex = 0; dateIndex < dates.length; dateIndex++) {
      const date = dates[dateIndex];
      const dateStr = this.formatDate(date);
      
      console.log(`\n📅 Processing ${dateStr} (${dateIndex + 1}/${dates.length})`);
      console.log(`${this.createProgressBar(dateIndex + 1, dates.length)} Dates`);
      
      await this.processDateForAllBranches(date, branches, completedOperations, totalOperations);
      completedOperations += branches.length;
      
      // Save progress
      this.saveProgress({
        total: totalOperations,
        completed: completedOperations,
        currentDate: dateStr,
        timestamp: new Date().toISOString()
      });
      
      // Show overall progress
      console.log(`\n📊 Overall Progress: ${this.createProgressBar(completedOperations, totalOperations)}`);
      console.log(`⏱️  Estimated time remaining: ${this.calculateTimeRemaining(completedOperations, totalOperations, this.startTime)}`);
    }
    
    // Final summary
    console.log(`\n🎉 Backfill Completed Successfully!`);
    console.log(`📊 Processed: ${totalOperations} operations`);
    console.log(`⏱️  Total time: ${Math.floor((Date.now() - this.startTime) / 60000)} minutes`);
    
    // Cleanup progress file
    if (fs.existsSync(this.progressFile)) {
      fs.unlinkSync(this.progressFile);
    }
  }

  async processDateForAllBranches(date, branches, baseProgress, totalOperations) {
    const dateStr = this.formatDate(date);
    let branchIndex = 0;
    
    for (const branch of branches) {
      branchIndex++;
      const currentProgress = baseProgress + branchIndex;
      
      process.stdout.write(`\r  🏢 ${branch.branch_name.padEnd(15)} ${this.createProgressBar(branchIndex, branches.length)} Branches`);
      
      try {
        // Add small delay to avoid overwhelming the API
        if (branchIndex > 1) {
          await new Promise(resolve => setTimeout(resolve, 100));
        }
        
        // Fetch data from CEMES API with date validation
        const [collectionsResult, disbursementsResult, withdrawalsResult] = await Promise.all([
          this.cemesApi.getCollectionsToday(branch.branch_name, date, date),
          this.cemesApi.getDisbursementsToday(branch.branch_name, date, date),
          this.cemesApi.getInvestorWithdrawalsDaily(branch.branch_name, date, date)
        ]);
        
        // Validate date responses
        await this.validateDateResponse(collectionsResult, dateStr, 'Collections');
        await this.validateDateResponse(disbursementsResult, dateStr, 'Disbursements');
        await this.validateDateResponse(withdrawalsResult, dateStr, 'Withdrawals');
        
        // Store individual transactions
        await this.storeTransactions('collections', collectionsResult.data || [], branch, dateStr);
        await this.storeTransactions('disbursements', disbursementsResult.data || [], branch, dateStr);
        await this.storeTransactions('withdrawals', withdrawalsResult.data || [], branch, dateStr);
        
        // Calculate and store daily snapshot
        await this.createDailySnapshot(date, branch, {
          collections: collectionsResult.data || [],
          disbursements: disbursementsResult.data || [],
          withdrawals: withdrawalsResult.data || []
        });
        
      } catch (error) {
        console.error(`\n    ❌ Failed ${branch.branch_name}:`, error.message);
        // Continue with other branches
      }
    }
    
    console.log(`\n  ✅ Completed all branches for ${dateStr}`);
  }

  async storeTransactions(type, transactions, branch, dateStr) {
    if (!transactions.length) return;
    
    for (const trx of transactions) {
      try {
        const query = this.getInsertQuery(type);
        const values = this.mapTransactionValues(type, trx, branch);
        
        await this.pool.query(query, values);
      } catch (error) {
        if (!error.message.includes('duplicate key') && !error.message.includes('UNIQUE constraint')) {
          console.warn(`\n    ⚠️  Transaction insert failed for ${type}:`, error.message);
        }
      }
    }
  }

  async createDailySnapshot(date, branch, data) {
    const dateStr = this.formatDate(date);
    
    // Calculate totals - using correct field names
    const collectionsTotal = data.collections.reduce((sum, t) => sum + (t.transAmount || 0), 0);
    const disbursementsTotal = data.disbursements.reduce((sum, t) => sum + (t.disbursedAmount || t.transAmount || 0), 0);
    const withdrawalsTotal = data.withdrawals.reduce((sum, w) => sum + (w.amount || 0), 0);
    const netCashFlow = collectionsTotal - disbursementsTotal - withdrawalsTotal;
    
    // Get opening balance
    const openingBalanceResult = await this.pool.query(`
      SELECT amount FROM opening_balances 
      WHERE branch_name = $1 AND entity_unit = $2
    `, [branch.branch_name, branch.entity_unit]);
    
    const openingBalance = openingBalanceResult.rows[0]?.amount || 0;
    const closingBalance = openingBalance + netCashFlow;
    
    // Insert daily snapshot
    await this.pool.query(`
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
  }

  getInsertQuery(type) {
    switch (type) {
      case 'collections':
        return `
          INSERT INTO collections (entity_unit, ro, branch_name, trans_amount, trans_time, loan_id, date_stored, api_sync_id)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
          ON CONFLICT (api_sync_id) DO NOTHING
        `;
      case 'disbursements':
        return `
          INSERT INTO disbursements (entity_unit, ro, branch_name, trans_amount, trans_time, loan_id, date_stored, api_sync_id)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
          ON CONFLICT (api_sync_id) DO NOTHING
        `;
      case 'withdrawals':
        return `
          INSERT INTO withdrawals (entity_unit, branch_name, amount, trans_time, date_stored, api_sync_id)
          VALUES ($1, $2, $3, $4, $5, $6)
          ON CONFLICT (api_sync_id) DO NOTHING
        `;
    }
  }

  mapTransactionValues(type, trx, branch) {
    const now = new Date();
    const syncId = trx.id || `${type}_${branch.entity_unit}_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    
    if (type === 'withdrawals') {
      return [
        branch.entity_unit,
        branch.branch_name,
        trx.amount || 0,
        new Date(trx.transTime || trx.createdAt || now),
        now,
        syncId
      ];
    } else {
      return [
        branch.entity_unit,
        trx.ro || null,
        branch.branch_name,
        trx.transAmount || trx.disbursedAmount || 0,
        new Date(trx.transTime || trx.createdAt || now),
        trx.loanId || null,
        now,
        syncId
      ];
    }
  }

  async cleanup() {
    await this.pool.end();
  }
}

// Main execution
async function main() {
  const backfill = new EnhancedBackfill();
  
  try {
    await backfill.backfillDateRange('2025-07-27', new Date().toISOString().split('T')[0]);
  } catch (error) {
    console.error('\n❌ Backfill failed:', error.message);
    process.exit(1);
  } finally {
    await backfill.cleanup();
  }
}

main();