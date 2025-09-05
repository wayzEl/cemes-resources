#!/usr/bin/env node

import { neon } from '@neondatabase/serverless';
import { epochMillisToEATTimestamp } from './functions/_shared/timezone-utils.js';
import 'dotenv/config';
import fetch from 'node-fetch';
import { promises as fs } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const POSTGRES_URL = process.env.POSTGRES_URL || process.env.DATABASE_URL || process.env.NEON_DATABASE_URL;

class DateDataFetcher {
  constructor() {
    if (!POSTGRES_URL) {
      throw new Error('POSTGRES_URL/DATABASE_URL env variable is required');
    }
    this.pool = new Pool({ connectionString: POSTGRES_URL });
    this.processed = { collections: 0, disbursements: 0, withdrawals: 0, snapshots: 0 };
    this.branchMap = null;
    this.userId = null;
    this.cemesUsername = process.env.CEMES_USERNAME || process.env.MYBRANCH_USERNAME || null;
    this.cemesPassword = process.env.CEMES_PASSWORD || process.env.MYBRANCH_PASSWORD || null;
  }

  async fetchDataForDate(targetDate) {
    const startTime = new Date();
    console.log(`\n🕐 [${startTime.toISOString()}] Fetching data for ${targetDate}`);
    
    try {
      console.log(`📅 Fetching CEMES data for ${targetDate}...`);
      
      const [collectionsData, disbursementsData, withdrawalsData] = await Promise.all([
        this.fetchCemesData('collections', targetDate),
        this.fetchCemesData('disbursements', targetDate),
        this.fetchCemesData('withdrawals', targetDate)
      ]);

      console.log(`📊 API returned: ${collectionsData.length} collections, ${disbursementsData.length} disbursements, ${withdrawalsData.length} withdrawals`);

      // Insert new data (using ON CONFLICT to avoid duplicates)
      if (collectionsData.length > 0) {
        const inserted = await this.upsertCollections(collectionsData, targetDate);
        this.processed.collections = inserted;
      }

      if (disbursementsData.length > 0) {
        const inserted = await this.upsertDisbursements(disbursementsData, targetDate);
        this.processed.disbursements = inserted;
      }

      if (withdrawalsData.length > 0) {
        const inserted = await this.upsertWithdrawals(withdrawalsData, targetDate);
        this.processed.withdrawals = inserted;
      }

      // Generate snapshots for the date
      if (this.processed.collections > 0 || this.processed.disbursements > 0 || this.processed.withdrawals > 0) {
        await this.updateDailySnapshots(targetDate);
      }
      
      const duration = (new Date() - startTime) / 1000;
      console.log(`✅ Data fetch completed for ${targetDate} in ${duration}s`);
      console.log(`📊 Processed: ${this.processed.collections} collections, ${this.processed.disbursements} disbursements, ${this.processed.withdrawals} withdrawals, ${this.processed.snapshots} snapshots`);
      
    } catch (error) {
      console.error(`❌ Data fetch failed for ${targetDate}:`, error);
      throw error;
    } finally {
      await this.cleanup();
    }
  }

  async fetchCemesData(type, dateStr) {
    // First login to get userId if not already logged in
    if (!this.userId) {
      await this.loginToCemes();
    }

    const endpoints = {
      collections: 'CollectionsToday',
      disbursements: 'DisbursementsToday', 
      withdrawals: 'InvestorWithdrawalsDaily'
    };

    const queryParams = new URLSearchParams({
      investorId: this.userId.toString(),
      startDate: dateStr,
      endDate: dateStr
    });

    try {
      const response = await fetch(`https://api.cemesportal.com/api/Franchise/${endpoints[type]}?${queryParams}`, {
        method: 'POST',
        headers: {
          'Accept': '*/*',
          'Content-Type': 'application/json',
        },
        body: '',
        signal: AbortSignal.timeout(30000),
      });

      if (!response.ok) {
        console.log(`    ⚠️  API returned ${response.status} for ${type} on ${dateStr}`);
        return [];
      }

      const data = await response.json();
      return Array.isArray(data) ? data : [];
    } catch (error) {
      console.log(`    ⚠️  API error for ${type} on ${dateStr}: ${error.message}`);
      return [];
    }
  }

  async loginToCemes() {
    console.log('🔐 Logging into CEMES API...');
    try {
      const response = await fetch('https://api.cemesportal.com/api/Franchise/User/Login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: JSON.stringify({ username: this.cemesUsername, password: this.cemesPassword }),
      });

      const data = await response.json();
      if (data.statusCode === 200) {
        this.userId = data.userDataViewModel.userId;
        console.log(`✅ Login successful, userId: ${this.userId}`);
        return;
      }
      throw new Error(`Login failed: ${data.message}`);
    } catch (error) {
      console.error('❌ CEMES login failed:', error.message);
      throw error;
    }
  }

  async upsertCollections(collections, dateStr) {
    if (collections.length === 0) return 0;

    const branchMap = await this.getBranchMap();
    const values = [];
    const placeholders = [];
    let validCount = 0;

    collections.forEach((trx) => {
      const entityUnit = branchMap.get(trx.branchName);
      if (!entityUnit) return;

      const baseIndex = validCount * 8;
      placeholders.push(`($${baseIndex + 1}, $${baseIndex + 2}, $${baseIndex + 3}, $${baseIndex + 4}, $${baseIndex + 5}, $${baseIndex + 6}, $${baseIndex + 7}, $${baseIndex + 8})`);
      
      // Convert trans_time to epoch milliseconds for consistent storage
      const transTimeEpoch = new Date(trx.transTime || new Date()).getTime();
      values.push(
        entityUnit,
        trx.ro || null,
        trx.branchName,
        trx.transAmount || 0,
        transTimeEpoch,
        trx.loanId || null,
        new Date(),
        trx.id || `collection_${entityUnit}_${trx.transAmount}_${transTimeEpoch}_${trx.loanId || 'no_loan'}_${validCount}_${dateStr}`
      );
      validCount++;
    });

    if (values.length === 0) return 0;

    const query = `
      INSERT INTO collections (entity_unit, ro, branch_name, trans_amount, trans_time, loan_id, date_stored, api_sync_id)
      VALUES ${placeholders.join(', ')}
      ON CONFLICT (api_sync_id) DO UPDATE SET
        trans_amount = EXCLUDED.trans_amount,
        trans_time = EXCLUDED.trans_time,
        date_stored = EXCLUDED.date_stored
      RETURNING api_sync_id
    `;

    const result = await this.pool.query(query, values);
    console.log(`    ✅ Upserted ${result.rowCount} collections for ${dateStr}`);
    return result.rowCount;
  }

  async upsertDisbursements(disbursements, dateStr) {
    if (disbursements.length === 0) return 0;

    const branchMap = await this.getBranchMap();
    const values = [];
    const placeholders = [];
    let validCount = 0;

    disbursements.forEach((trx) => {
      const entityUnit = branchMap.get(trx.branchName);
      if (!entityUnit) return;

      const baseIndex = validCount * 10;
      placeholders.push(`($${baseIndex + 1}, $${baseIndex + 2}, $${baseIndex + 3}, $${baseIndex + 4}, $${baseIndex + 5}, $${baseIndex + 6}, $${baseIndex + 7}, $${baseIndex + 8}, $${baseIndex + 9}, $${baseIndex + 10})`);
      
      // Convert trans_time to epoch milliseconds for consistent storage
      const transTimeEpoch = new Date(trx.transTime || new Date()).getTime();
      values.push(
        entityUnit,
        trx.ro || null,
        trx.branchName,
        trx.transAmount || 0,
        transTimeEpoch,
        trx.loanId || null,
        trx.disbursedAmount || trx.transAmount || 0,
        trx.mpesaCharges || 0,
        new Date(),
        trx.id || `disbursement_${entityUnit}_${trx.disbursedAmount || trx.transAmount}_${transTimeEpoch}_${trx.loanId || 'no_loan'}_${validCount}_${dateStr}`
      );
      validCount++;
    });

    if (values.length === 0) return 0;

    const query = `
      INSERT INTO disbursements (entity_unit, ro, branch_name, trans_amount, trans_time, loan_id, disbursed_amount, mpesa_charges, date_stored, api_sync_id)
      VALUES ${placeholders.join(', ')}
      ON CONFLICT (api_sync_id) DO UPDATE SET
        trans_amount = EXCLUDED.trans_amount,
        disbursed_amount = EXCLUDED.disbursed_amount,
        trans_time = EXCLUDED.trans_time,
        date_stored = EXCLUDED.date_stored
      RETURNING api_sync_id
    `;

    const result = await this.pool.query(query, values);
    console.log(`    ✅ Upserted ${result.rowCount} disbursements for ${dateStr}`);
    return result.rowCount;
  }

  async upsertWithdrawals(withdrawals, dateStr) {
    if (withdrawals.length === 0) return 0;

    const branchMap = await this.getBranchMap();
    const values = [];
    const placeholders = [];
    let validCount = 0;

    withdrawals.forEach((trx) => {
      const entityUnit = branchMap.get(trx.branchName);
      if (!entityUnit) return;

      const baseIndex = validCount * 8;
      placeholders.push(`($${baseIndex + 1}, $${baseIndex + 2}, $${baseIndex + 3}, $${baseIndex + 4}, $${baseIndex + 5}, $${baseIndex + 6}, $${baseIndex + 7}, $${baseIndex + 8})`);
      
      // Convert create_date to epoch milliseconds for consistent storage
      const createDateEpoch = new Date(trx.transTime || trx.createdAt || trx.createDate || new Date()).getTime();
      values.push(
        entityUnit,
        trx.branchName,
        trx.investorId || 33906,
        trx.amount || 0,
        trx.mpesaCharges || 0,
        createDateEpoch,
        new Date(),
        trx.id || `withdrawal_${entityUnit}_${trx.amount}_${createDateEpoch}_${trx.investorId || 'no_investor'}_${validCount}_${dateStr}`
      );
      validCount++;
    });

    if (values.length === 0) return 0;

    const query = `
      INSERT INTO withdrawals (entity_unit, branch_name, investor_id, amount, mpesa_charges, create_date, date_stored, api_sync_id)
      VALUES ${placeholders.join(', ')}
      ON CONFLICT (api_sync_id) DO UPDATE SET
        amount = EXCLUDED.amount,
        mpesa_charges = EXCLUDED.mpesa_charges,
        create_date = EXCLUDED.create_date,
        date_stored = EXCLUDED.date_stored
      RETURNING api_sync_id
    `;

    const result = await this.pool.query(query, values);
    console.log(`    ✅ Upserted ${result.rowCount} withdrawals for ${dateStr}`);
    return result.rowCount;
  }

  async updateDailySnapshots(dateStr) {
    console.log(`📊 Updating daily snapshots for ${dateStr}...`);
    
    const branchMap = await this.getBranchMap();
    const snapshots = [];
    const seenKeys = new Set();
    
    for (const [branchName, entityUnit] of branchMap) {
      const key = `${dateStr}-${entityUnit}`;
      if (seenKeys.has(key)) {
        continue; // Skip duplicate entity units for same date
      }
      seenKeys.add(key);
      
      const snapshot = await this.calculateSnapshotForBranch(branchName, entityUnit, dateStr);
      if (snapshot) {
        snapshots.push(snapshot);
      }
    }

    if (snapshots.length > 0) {
      await this.upsertSnapshots(snapshots);
      this.processed.snapshots = snapshots.length;
      console.log(`✅ Updated ${snapshots.length} daily snapshots for ${dateStr}`);
    }
  }

  async calculateSnapshotForBranch(branchName, entityUnit, dateStr) {
    // Opening balance (previous day's closing or admin-set)
    const openingBalance = await this.calculateDynamicOpeningBalance(branchName, entityUnit, dateStr);

    const collectionsQuery = `
      SELECT COALESCE(SUM(trans_amount), 0) as total
      FROM collections 
      WHERE branch_name = $1 AND trans_time::date = $2
    `;
    
    const disbursementsQuery = `
      SELECT COALESCE(SUM(disbursed_amount), 0) as disbursed, COALESCE(SUM(mpesa_charges), 0) as charges
      FROM disbursements 
      WHERE branch_name = $1 AND trans_time::date = $2
    `;
    
    const withdrawalsQuery = `
      SELECT COALESCE(SUM(amount), 0) as total, COALESCE(SUM(mpesa_charges), 0) as charges
      FROM withdrawals 
      WHERE branch_name = $1 AND create_date::date = $2
    `;

    const [collectionsResult, disbursementsResult, withdrawalsResult] = await Promise.all([
      this.pool.query(collectionsQuery, [branchName, dateStr]),
      this.pool.query(disbursementsQuery, [branchName, dateStr]),
      this.pool.query(withdrawalsQuery, [branchName, dateStr])
    ]);

    const collections = parseFloat(collectionsResult.rows[0]?.total || 0);
    const disbursements = parseFloat(disbursementsResult.rows[0]?.disbursed || 0);
    const disbursementCharges = parseFloat(disbursementsResult.rows[0]?.charges || 0);
    const withdrawals = parseFloat(withdrawalsResult.rows[0]?.total || 0);
    const withdrawalCharges = parseFloat(withdrawalsResult.rows[0]?.charges || 0);
    const transactionCharges = disbursementCharges + withdrawalCharges;

    const netCashFlow = collections - disbursements - withdrawals - transactionCharges;
    const closingBalance = openingBalance + netCashFlow;
    
    return {
      branchName,
      entityUnit,
      snapshotDate: dateStr,
      openingBalance,
      collections,
      disbursements,
      withdrawals,
      transactionCharges,
      netCashFlow,
      closingBalance
    };
  }

  async calculateDynamicOpeningBalance(branchName, entityUnit, dateStr) {
    const targetDate = new Date(dateStr);
    const previousDate = new Date(targetDate);
    previousDate.setDate(previousDate.getDate() - 1);
    const previousDateStr = previousDate.toISOString().split('T')[0];

    // Prefer previous day's closing snapshot
    const prev = await this.pool.query(
      `SELECT closing_balance FROM daily_snapshots WHERE branch_name = $1 AND entity_unit = $2 AND snapshot_date = $3 ORDER BY created_at DESC LIMIT 1`,
      [branchName, entityUnit, previousDateStr]
    );
    if (prev.rows.length > 0 && prev.rows[0].closing_balance != null) return parseFloat(prev.rows[0].closing_balance);

    // Fallback to latest admin-set opening balance
    const result = await this.pool.query(
      `SELECT amount FROM opening_balances WHERE branch_name = $1 AND entity_unit = $2 AND effective_date <= $3 ORDER BY effective_date DESC, created_at DESC LIMIT 1`,
      [branchName, entityUnit, dateStr]
    );
    if (result.rows.length === 0) return 0;
    return parseFloat(result.rows[0].amount);
  }

  async upsertSnapshots(snapshots) {
    const values = [];
    const placeholders = [];

    snapshots.forEach((snapshot, i) => {
      const baseIndex = i * 10;
      placeholders.push(`($${baseIndex + 1}, $${baseIndex + 2}, $${baseIndex + 3}, $${baseIndex + 4}, $${baseIndex + 5}, $${baseIndex + 6}, $${baseIndex + 7}, $${baseIndex + 8}, $${baseIndex + 9}, $${baseIndex + 10})`);
      
      values.push(
        snapshot.branchName,
        snapshot.entityUnit,
        snapshot.snapshotDate,
        snapshot.openingBalance || 0,
        snapshot.collections,
        snapshot.disbursements,
        snapshot.withdrawals,
        snapshot.transactionCharges || 0,
        snapshot.netCashFlow,
        snapshot.closingBalance
      );
    });

    const query = `
      INSERT INTO daily_snapshots (
        branch_name, entity_unit, snapshot_date,
        opening_balance, collections, disbursements, withdrawals,
        transaction_charges, net_cash_flow, closing_balance
      )
      VALUES ${placeholders.join(', ')}
      ON CONFLICT (snapshot_date, entity_unit) DO UPDATE SET
        opening_balance = EXCLUDED.opening_balance,
        collections = EXCLUDED.collections,
        disbursements = EXCLUDED.disbursements,
        withdrawals = EXCLUDED.withdrawals,
        transaction_charges = EXCLUDED.transaction_charges,
        net_cash_flow = EXCLUDED.net_cash_flow,
        closing_balance = EXCLUDED.closing_balance,
        created_at = CURRENT_TIMESTAMP
    `;

    await this.pool.query(query, values);
  }

  async getBranchMap() {
    if (this.branchMap) return this.branchMap;
    try {
      const resp = await fetch('https://mybranch.cemesportal.com/api/branches/cemes-branches');
      if (resp.ok) {
        const data = await resp.json();
        const pairs = (data.branches || []).map(b => [b.name, b.entityUnit]);
        this.branchMap = new Map(pairs);
        return this.branchMap;
      }
      console.warn('⚠️ Failed to fetch branches from API, using fallback');
    } catch (e) {
      console.warn('⚠️ Error fetching branches from API, using fallback');
    }
    // Minimal fallback
    this.branchMap = new Map(Object.entries({ "MAKINDU": 34, "TALA": 39, "KAJIADO": 28 }));
    return this.branchMap;
  }

  async cleanup() {
    await this.pool.end();
  }
}

// Get target date from command line argument or default to August 20th
const targetDate = process.argv[2] || '2025-08-20';

console.log(`🚀 Starting data fetch for ${targetDate}...`);
const fetcher = new DateDataFetcher();
fetcher.fetchDataForDate(targetDate).catch(error => {
  console.error('Data fetch failed:', error);
  process.exit(1);
});
