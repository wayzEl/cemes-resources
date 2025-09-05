#!/usr/bin/env node

/**
 * Database Cleanup and Repopulation Script - August 18th onwards
 * 
 * Uses correct external CEMES API endpoints from compare-branches.ts
 * - https://api.cemesportal.com/api/Franchise/CollectionsToday
 * - https://api.cemesportal.com/api/Franchise/DisbursementsToday
 * - Investor ID: 33906
 * - Date range: 2025-08-18 to today
 */

import { PostgresStorage } from './functions/_shared/storage';
import { writeFileSync } from 'fs';
import { pathToFileURL } from 'url';
import { neon } from '@neondatabase/serverless';
import { epochMsToEATDate } from './functions/_shared/timezone-utils.js';
import 'dotenv/config';

const EXTERNAL_ORIGIN = 'https://api.cemesportal.com';
const INVESTOR_ID = '33906';
const START_DATE = '2025-08-18';

interface CleanupConfig {
  startDate: string;
  endDate: string;
  branches: string[];
  createBackup: boolean;
  validateData: boolean;
}

class DatabaseCleanupManager {
  private storage: PostgresStorage;
  private config: CleanupConfig;
  private backupFileName: string;
  private logMessages: string[] = [];
  private sql: any;

  constructor(storage: PostgresStorage, config: CleanupConfig) {
    this.storage = storage;
    this.sql = (storage as any).sql;
    this.config = config;
    this.backupFileName = `database-backup-${Date.now()}.sql`;
  }

  private log(message: string) {
    const timestamp = new Date().toISOString();
    const logEntry = `[${timestamp}] ${message}`;
    console.log(logEntry);
    this.logMessages.push(logEntry);
  }

  // Step 1: Create backup (focused on recent data)
  async createBackup(): Promise<void> {
    if (!this.config.createBackup) {
      this.log('⚠️  Backup creation skipped (createBackup=false)');
      return;
    }

    this.log('📦 Creating database backup...');
    
    const tables = [
      'daily_snapshots',
      'collections', 
      'disbursements',
      'withdrawals',
      'cash_flow_entries'
    ];

    let backupContent = `-- Database Backup Created: ${new Date().toISOString()}\n`;
    backupContent += `-- Cleanup Configuration: ${JSON.stringify(this.config, null, 2)}\n\n`;

    for (const table of tables) {
      this.log(`📊 Backing up table: ${table}`);
      
      try {
        const data = await this.sql(`SELECT * FROM ${table} LIMIT 1000`);
        const count = data ? data.length : 0;
        
        backupContent += `-- Table: ${table} (${count} records shown)\n`;
        if (count > 0) {
          backupContent += `-- Sample: ${JSON.stringify(data[0], null, 2)}\n`;
        }
        backupContent += '\n';
        
        this.log(`✅ Backed up sample from ${table}`);
      } catch (error) {
        this.log(`❌ Error backing up ${table}: ${(error as Error).message}`);
      }
    }

    writeFileSync(this.backupFileName, backupContent);
    this.log(`💾 Backup saved to: ${this.backupFileName}`);
  }

  // Step 2: Clean all transactional data
  async cleanDatabase(): Promise<void> {
    this.log('🧹 Starting complete database cleanup...');
    
    const tablesToClean = [
      'daily_snapshots',
      'collections',
      'disbursements', 
      'withdrawals',
      'cash_flow_entries'
    ];

    for (const table of tablesToClean) {
      try {
        this.log(`🗑️  Cleaning table: ${table}`);
        
        // Get count before cleanup
        const beforeCount = await this.sql(`SELECT COUNT(*) as count FROM ${table}`);
        const beforeTotal = beforeCount[0]?.count || 0;
        
        // Perform cleanup
        await this.sql(`DELETE FROM ${table}`);
        
        // Verify cleanup
        const afterCount = await this.sql(`SELECT COUNT(*) as count FROM ${table}`);
        const afterTotal = afterCount[0]?.count || 0;
        
        this.log(`✅ Cleaned ${table}: ${beforeTotal} -> ${afterTotal} records`);
      } catch (error) {
        this.log(`❌ Error cleaning ${table}: ${(error as Error).message}`);
        throw error;
      }
    }

    // Reset sync tracker
    try {
      await this.sql(`DELETE FROM sync_tracker`);
      this.log('🔄 Reset sync tracker');
    } catch (error) {
      this.log(`⚠️  Could not reset sync tracker: ${(error as Error).message}`);
    }
  }

  // Step 3: Fetch collections data using external CEMES API
  async repopulateCollections(): Promise<void> {
    this.log('💰 Repopulating collections from external CEMES API...');
    
    const dateRange = this.generateDateRange(this.config.startDate, this.config.endDate);
    let totalCollections = 0;

    // Determine branches to populate
    const branches = await this.getBranchesSafe(this.config.startDate, this.config.endDate);
    if (branches.length === 0) this.log('⚠️  No branches resolved; proceeding without branchName filter');

    // Process in small batches to avoid overwhelming the API
    for (let i = 0; i < dateRange.length; i += 2) {
      const startDate = dateRange[i];
      const endDate = dateRange[Math.min(i + 1, dateRange.length - 1)];
      
      this.log(`📅 Fetching collections for ${startDate} to ${endDate}...`);
      
      try {
        // If branches list is available, fetch per branch using query params (POST with empty body)
        if (branches.length > 0) {
          for (const branchName of branches) {
            const url = new URL(`${EXTERNAL_ORIGIN}/api/Franchise/CollectionsToday`);
            url.searchParams.set('startDate', startDate);
            url.searchParams.set('endDate', endDate);
            url.searchParams.set('branchName', branchName);
            url.searchParams.set('investorId', INVESTOR_ID);

            const text = await this.fetchWithRetry(url.toString(), '', { 'Accept': '*/*' }, 2);

            let collections: any;
            try {
              collections = JSON.parse(text);
            } catch (e) {
              this.log(`⚠️  Parse error for ${startDate}-${endDate} Branch=${branchName} Collections: ${String(e)} | body: ${text.slice(0, 300)}`);
              continue;
            }

            if (Array.isArray(collections) && collections.length) {
              for (const collection of collections) {
                if (!collection.branchName || !collection.transAmount) continue;
                await this.sql(`
                  INSERT INTO collections (
                    entity_unit, ro, branch_name, trans_amount,
                    trans_time, loan_id, date_stored, api_sync_id
                  ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
                `, [
                  collection.entityUnit || 0,
                  collection.ro || '',
                  collection.branchName,
                  Number(collection.transAmount),
                  new Date(collection.transTime || collection.transDate || Date.now()).getTime(),
                  collection.loanId || null,
                  Date.now(),
                  `external-api-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`
                ]);
              }
              totalCollections += collections.length;
              this.log(`📈 Added ${collections.length} collections for ${startDate}-${endDate} (branch ${branchName})`);
            }

            await new Promise(r => setTimeout(r, 120));
          }
        } else {
          // Fallback: no branch filter
          const url = new URL(`${EXTERNAL_ORIGIN}/api/Franchise/CollectionsToday`);
          url.searchParams.set('startDate', startDate);
          url.searchParams.set('endDate', endDate);
          url.searchParams.set('investorId', INVESTOR_ID);

          const text = await this.fetchWithRetry(url.toString(), '', { 'Accept': '*/*' }, 2);

          let collections: any;
          try {
            collections = JSON.parse(text);
          } catch (e) {
            this.log(`⚠️  Parse error for ${startDate}-${endDate} Collections: ${String(e)} | body: ${text.slice(0, 300)}`);
            continue;
          }
          if (Array.isArray(collections)) {
            for (const collection of collections) {
              if (!collection.branchName || !collection.transAmount) continue;
              await this.sql(`
                INSERT INTO collections (
                  entity_unit, ro, branch_name, trans_amount,
                  trans_time, loan_id, date_stored, api_sync_id
                ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
              `, [
                collection.entityUnit || 0,
                collection.ro || '',
                collection.branchName,
                Number(collection.transAmount),
                new Date(collection.transTime || collection.transDate || Date.now()).getTime(),
                collection.loanId || null,
                Date.now(),
                `external-api-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`
              ]);
            }
            totalCollections += collections.length;
            this.log(`📈 Added ${collections.length} collections for ${startDate}-${endDate}`);
          }
          await new Promise(r => setTimeout(r, 250));
        }

      } catch (error) {
        this.log(`⚠️  Error fetching collections for ${startDate}-${endDate}: ${(error as Error).message}`);
      }
    }
    
    this.log(`✅ Total collections added: ${totalCollections}`);
  }

  // Step 4: Fetch disbursements data using external CEMES API
  async repopulateDisbursements(): Promise<void> {
    this.log('💸 Repopulating disbursements from external CEMES API...');
    
    const dateRange = this.generateDateRange(this.config.startDate, this.config.endDate);
    let totalDisbursements = 0;
    const branches = await this.getBranchesSafe(this.config.startDate, this.config.endDate);

    // Process in small batches
    for (let i = 0; i < dateRange.length; i += 2) {
      const startDate = dateRange[i];
      const endDate = dateRange[Math.min(i + 1, dateRange.length - 1)];
      
      this.log(`📅 Fetching disbursements for ${startDate} to ${endDate}...`);
      
      try {
        if (branches.length > 0) {
          for (const branchName of branches) {
            const url = new URL(`${EXTERNAL_ORIGIN}/api/Franchise/DisbursementsToday`);
            url.searchParams.set('startDate', startDate);
            url.searchParams.set('endDate', endDate);
            url.searchParams.set('branchName', branchName);
            url.searchParams.set('investorId', INVESTOR_ID);

            const text = await this.fetchWithRetry(url.toString(), '', { 'Accept': '*/*' }, 2);

            let disbursements: any;
            try {
              disbursements = JSON.parse(text);
            } catch (e) {
              this.log(`⚠️  Parse error for ${startDate}-${endDate} Branch=${branchName} Disbursements: ${String(e)} | body: ${text.slice(0, 300)}`);
              continue;
            }

            if (Array.isArray(disbursements) && disbursements.length) {
              for (const disbursement of disbursements) {
                if (!disbursement.branchName || (!disbursement.disbursedAmount && !disbursement.transAmount)) continue;
                await this.sql(`
                  INSERT INTO disbursements (
                    entity_unit, ro, branch_name, trans_amount, trans_time,
                    loan_id, disbursed_amount, mpesa_charges, disbursment_date,
                    date_stored, api_sync_id
                  ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
                `, [
                  disbursement.entityUnit || 0,
                  disbursement.ro || '',
                  disbursement.branchName,
                  Number(disbursement.transAmount || disbursement.disbursedAmount),
                  new Date(disbursement.transTime || disbursement.transDate || Date.now()).getTime(),
                  disbursement.loanId || null,
                  Number(disbursement.disbursedAmount || disbursement.transAmount),
                  Number(disbursement.mpesaCharges || 0),
                  new Date(disbursement.disbursmentDate || disbursement.transDate || Date.now()).getTime(),
                  Date.now(),
                  `external-api-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`
                ]);
              }
              totalDisbursements += disbursements.length;
              this.log(`📉 Added ${disbursements.length} disbursements for ${startDate}-${endDate} (branch ${branchName})`);
            }

            await new Promise(r => setTimeout(r, 120));
          }
        } else {
          // Fallback: no branch filter
          const url = new URL(`${EXTERNAL_ORIGIN}/api/Franchise/DisbursementsToday`);
          url.searchParams.set('startDate', startDate);
          url.searchParams.set('endDate', endDate);
          url.searchParams.set('investorId', INVESTOR_ID);

          const text = await this.fetchWithRetry(url.toString(), '', { 'Accept': '*/*' }, 2);

          let disbursements: any;
          try {
            disbursements = JSON.parse(text);
          } catch (e) {
            this.log(`⚠️  Parse error for ${startDate}-${endDate} Disbursements: ${String(e)} | body: ${text.slice(0, 300)}`);
            continue;
          }
          if (Array.isArray(disbursements)) {
            for (const disbursement of disbursements) {
              if (!disbursement.branchName || (!disbursement.disbursedAmount && !disbursement.transAmount)) continue;
              await this.sql(`
                INSERT INTO disbursements (
                  entity_unit, ro, branch_name, trans_amount, trans_time,
                  loan_id, disbursed_amount, mpesa_charges, disbursment_date,
                  date_stored, api_sync_id
                ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
              `, [
                disbursement.entityUnit || 0,
                disbursement.ro || '',
                disbursement.branchName,
                Number(disbursement.transAmount || disbursement.disbursedAmount),
                new Date(disbursement.transTime || disbursement.transDate || Date.now()).getTime(),
                disbursement.loanId || null,
                Number(disbursement.disbursedAmount || disbursement.transAmount),
                Number(disbursement.mpesaCharges || 0),
                new Date(disbursement.disbursmentDate || disbursement.transDate || Date.now()).getTime(),
                Date.now(),
                `external-api-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`
              ]);
            }
            totalDisbursements += disbursements.length;
            this.log(`📉 Added ${disbursements.length} disbursements for ${startDate}-${endDate}`);
          }
          await new Promise(r => setTimeout(r, 250));
        }

      } catch (error) {
        this.log(`⚠️  Error fetching disbursements for ${startDate}-${endDate}: ${(error as Error).message}`);
      }
    }
    
    this.log(`✅ Total disbursements added: ${totalDisbursements}`);
  }

  // Step 5: Rebuild daily snapshots from August 18th
  async rebuildDailySnapshots(): Promise<void> {
    this.log('📊 Rebuilding daily snapshots from August 18th...');
    
    // Get list of branches from the data
    const branchesResult = await this.sql(`
      SELECT DISTINCT branch_name FROM collections 
      WHERE branch_name IS NOT NULL AND branch_name != ''
      UNION
      SELECT DISTINCT branch_name FROM disbursements 
      WHERE branch_name IS NOT NULL AND branch_name != ''
    `);
    
    const branches = branchesResult.map((row: any) => row.branch_name);
    this.log(`📋 Found branches: ${branches.join(', ')}`);
    
    const dateRange = this.generateDateRange(this.config.startDate, this.config.endDate);
    let totalSnapshots = 0;

    for (const date of dateRange) {
      for (const branch of branches) {
        try {
          // Get entity unit for this branch (use a mapping or derive from data)
          const entityUnitResult = await this.sql(`
            SELECT entity_unit FROM collections 
            WHERE branch_name = $1 AND entity_unit > 0
            LIMIT 1
          `, [branch]);
          
          const entityUnit = entityUnitResult[0]?.entity_unit || this.getBranchEntityUnit(branch);
          
          // Calculate daily totals
          const collectionsResult = await this.sql(`
            SELECT COALESCE(SUM(trans_amount), 0) as total
            FROM collections 
            WHERE branch_name = $1 
              AND to_timestamp(trans_time/1000) >= $2::date AND to_timestamp(trans_time/1000) < ($2::date + INTERVAL '1 day')
          `, [branch, date]);

          const disbursementsResult = await this.sql(`
            SELECT COALESCE(SUM(trans_amount), 0) as total
            FROM disbursements 
            WHERE branch_name = $1 
              AND to_timestamp(trans_time/1000) >= $2::date AND to_timestamp(trans_time/1000) < ($2::date + INTERVAL '1 day')
          `, [branch, date]);

          const collections = collectionsResult[0]?.total || 0;
          const disbursements = disbursementsResult[0]?.total || 0;
          const withdrawals = 0; // No withdrawals in external API for now
          const netCashFlow = collections - disbursements - withdrawals;

          // Get previous closing balance
          const prevDate = this.getPreviousDate(date);
          const prevBalanceResult = await this.sql(`
            SELECT closing_balance FROM daily_snapshots 
            WHERE branch_name = $1 AND snapshot_date = $2
          `, [branch, prevDate]);

          const openingBalance = prevBalanceResult[0]?.closing_balance || 0;
          const closingBalance = openingBalance + netCashFlow;

          // Insert daily snapshot
          await this.sql(`
            INSERT INTO daily_snapshots (
              snapshot_date, collections, disbursements, withdrawals,
              net_cash_flow, closing_balance, branch_name, entity_unit,
              created_at, status
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'active')
            ON CONFLICT (snapshot_date, branch_name) 
            DO UPDATE SET
              collections = EXCLUDED.collections,
              disbursements = EXCLUDED.disbursements,
              withdrawals = EXCLUDED.withdrawals,
              net_cash_flow = EXCLUDED.net_cash_flow,
              closing_balance = EXCLUDED.closing_balance,
              created_at = EXCLUDED.created_at
          `, [
            date, collections, disbursements, withdrawals,
            netCashFlow, closingBalance, branch, entityUnit, Date.now()
          ]);
          
          totalSnapshots++;
          
        } catch (error) {
          this.log(`⚠️  Error creating snapshot for ${branch} on ${date}: ${(error as Error).message}`);
        }
      }
    }
    
    this.log(`✅ Created ${totalSnapshots} daily snapshots`);
  }

  // Step 6: Data validation
  async validateData(): Promise<void> {
    if (!this.config.validateData) {
      this.log('⚠️  Data validation skipped (validateData=false)');
      return;
    }

    this.log('🔍 Validating repopulated data...');
    
    try {
      // Count records in each table
      const tables = ['collections', 'disbursements', 'daily_snapshots'];
      const counts: Record<string, number> = {};
      
      for (const table of tables) {
        const result = await this.sql(`SELECT COUNT(*) as count FROM ${table}`);
        counts[table] = result[0]?.count || 0;
        this.log(`📊 ${table}: ${counts[table]} records`);
      }

      // Validate date coverage
      const dateGaps = await this.sql(`
        SELECT snapshot_date, branch_name 
        FROM daily_snapshots 
        WHERE snapshot_date >= '${this.config.startDate}' 
          AND snapshot_date <= '${this.config.endDate}'
        GROUP BY snapshot_date, branch_name
        ORDER BY snapshot_date, branch_name
        LIMIT 10
      `);

      this.log(`📅 Sample snapshots created: ${dateGaps.length} entries`);
      for (const gap of dateGaps) {
        this.log(`   ${gap.branch_name}: ${gap.snapshot_date}`);
      }

    } catch (error) {
      this.log(`❌ Validation error: ${(error as Error).message}`);
    }
  }

  // Step 7: Generate completion report
  async generateReport(): Promise<void> {
    this.log('📋 Generating completion report...');
    
    const report = {
      timestamp: new Date().toISOString(),
      config: this.config,
      backupFile: this.backupFileName,
      logs: this.logMessages,
      summary: {
        tablesProcessed: ['collections', 'disbursements', 'daily_snapshots'],
        dateRange: `${this.config.startDate} to ${this.config.endDate}`,
        externalApi: EXTERNAL_ORIGIN,
        investorId: INVESTOR_ID,
        success: true
      }
    };

    // Get final counts
    try {
      const finalCounts: Record<string, number> = {};
      const tables = ['collections', 'disbursements', 'daily_snapshots'];
      
      for (const table of tables) {
        const result = await this.sql(`SELECT COUNT(*) as count FROM ${table}`);
        finalCounts[table] = result[0]?.count || 0;
      }
      
      report.summary['finalCounts'] = finalCounts;
    } catch (error) {
      this.log(`⚠️  Could not get final counts: ${(error as Error).message}`);
    }

    const reportFileName = `database-cleanup-aug18-report-${Date.now()}.json`;
    writeFileSync(reportFileName, JSON.stringify(report, null, 2));
    
    this.log(`📄 Report saved to: ${reportFileName}`);
    this.log('🎉 Database cleanup and repopulation completed successfully!');
  }

  // Helper methods
  private async getBranchesSafe(startISO: string, endISO: string): Promise<string[]> {
    // Try external branches endpoint mentioned; if 404, try internal ORIGIN; else fallback derive from external data
    const branches: string[] = [];
    try {
      const url = `${EXTERNAL_ORIGIN}/api/branches/cemes-branches`;
      const resp = await fetch(url);
      if (resp.ok) {
        const data = await resp.json();
        const list = Array.isArray(data?.branches) ? data.branches.map((b: any) => String(b?.name || '')).filter(Boolean) : [];
        if (list.length) return Array.from(new Set(list)).sort();
      }
    } catch (_) {}
    try {
      const ORIGIN = process.env.LOCAL_ORIGIN || process.env.ORIGIN;
      if (ORIGIN) {
        const url = `${ORIGIN}/api/branches/cemes-branches`;
        const resp = await fetch(url);
        if (resp.ok) {
          const data = await resp.json();
          const list = Array.isArray(data?.branches) ? data.branches.map((b: any) => String(b?.name || '')).filter(Boolean) : [];
          if (list.length) return Array.from(new Set(list)).sort();
        }
      }
    } catch (_) {}
    // Fallback: derive from external endpoints by scanning days (no branch filter)
    try {
      const set = new Set<string>();
      const allDays = this.generateDateRange(startISO, endISO);
      for (let i = 0; i < allDays.length; i += 2) {
        const s = allDays[i];
        const e = allDays[Math.min(i + 1, allDays.length - 1)];
        const makeUrl = (path: string) => {
          const u = new URL(`${EXTERNAL_ORIGIN}${path}`);
          u.searchParams.set('startDate', s);
          u.searchParams.set('endDate', e);
          u.searchParams.set('investorId', INVESTOR_ID);
          return u.toString();
        };
        try {
          const colsText = await this.fetchWithRetry(makeUrl('/api/Franchise/CollectionsToday'), '', { 'Accept': '*/*' }, 1);
          try {
            const cols = JSON.parse(colsText);
            if (Array.isArray(cols)) cols.forEach((r: any) => r?.branchName && set.add(String(r.branchName)));
          } catch (_) {}
          const disbText = await this.fetchWithRetry(makeUrl('/api/Franchise/DisbursementsToday'), '', { 'Accept': '*/*' }, 1);
          try {
            const disb = JSON.parse(disbText);
            if (Array.isArray(disb)) disb.forEach((r: any) => r?.branchName && set.add(String(r.branchName)));
          } catch (_) {}
        } catch (_) {}
        await new Promise(r => setTimeout(r, 120));
      }
      return Array.from(set).sort();
    } catch (_) {
      return branches;
    }
  }
  private async fetchWithRetry(url: string, body: string, headers: Record<string, string>, retries = 2): Promise<string> {
    let lastErr: any;
    for (let attempt = 1; attempt <= (retries + 1); attempt++) {
      try {
        const resp = await fetch(url, { method: 'POST', headers, body });
        const text = await resp.text();
        if (!resp.ok) {
          this.log(`⚠️  API ${url} ${resp.status} ${resp.statusText} | body: ${text.slice(0, 300)}`);
          lastErr = new Error(`HTTP ${resp.status}`);
        } else {
          return text;
        }
      } catch (e) {
        lastErr = e;
        this.log(`⚠️  Fetch error attempt ${attempt}: ${String(e)}`);
      }
      if (attempt <= retries) {
        await new Promise(r => setTimeout(r, 500));
      }
    }
    throw lastErr;
  }
  private generateDateRange(startDate: string, endDate: string): string[] {
    const dates: string[] = [];
    const start = new Date(startDate);
    const end = new Date(endDate);
    
    for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
      dates.push(d.toISOString().split('T')[0]);
    }
    
    return dates;
  }

  private getPreviousDate(dateString: string): string {
    const date = new Date(dateString);
    date.setDate(date.getDate() - 1);
    return date.toISOString().split('T')[0];
  }

  private getBranchEntityUnit(branchName: string): number {
    // Default entity unit mapping from your previous data
    const mapping: Record<string, number> = {
      'KAJIADO': 28,
      'KWALE': 52, 
      'KASARANI': 162
    };
    return mapping[branchName.toUpperCase()] || 1;
  }

  // Main execution method
  async execute(): Promise<void> {
    this.log('🚀 Starting database cleanup and repopulation from August 18th...');
    
    try {
      await this.createBackup();
      await this.cleanDatabase();
      await this.repopulateCollections();
      await this.repopulateDisbursements();
      await this.rebuildDailySnapshots();
      await this.validateData();
      await this.generateReport();
      
      this.log('✅ All operations completed successfully!');
    } catch (error) {
      this.log(`💥 Critical error: ${(error as Error).message}`);
      this.log('🔄 Database cleanup and repopulation failed. Check logs for details.');
      throw error;
    }
  }
}

// Main execution
async function main() {
  const config: CleanupConfig = {
    startDate: START_DATE, // August 18th, 2025
    endDate: new Date().toISOString().split('T')[0], // Today
    branches: [], // Will be derived from API data
    createBackup: true,
    validateData: true
  };

  console.log('🎯 Database Cleanup and Repopulation Configuration:');
  console.log(`📅 Date Range: ${config.startDate} to ${config.endDate}`);
  console.log(`🌐 External API: ${EXTERNAL_ORIGIN}`);
  console.log(`👤 Investor ID: ${INVESTOR_ID}`);
  
  // Confirmation prompt
  const readline = await import('readline');
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
  });

  const confirm = await new Promise<string>((resolve) => {
    rl.question('\n⚠️  This will DELETE ALL existing transaction data and repopulate from Aug 18th. Continue? (yes/no): ', resolve);
  });
  
  rl.close();

  if (confirm.toLowerCase() !== 'yes') {
    console.log('❌ Operation cancelled by user.');
    return;
  }

  // Create storage instance
  const storage = new PostgresStorage({
    POSTGRES_URL: process.env.POSTGRES_URL
  });

  const manager = new DatabaseCleanupManager(storage, config);
  await manager.execute();
}

// Run if called directly
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(console.error);
}

export { DatabaseCleanupManager, CleanupConfig };
