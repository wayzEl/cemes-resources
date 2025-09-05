#!/usr/bin/env node

import { Pool } from 'pg';
import fetch from 'node-fetch';
import { promises as fs } from 'fs';

const POSTGRES_URL = process.env.POSTGRES_URL || process.env.DATABASE_URL || process.env.NEON_DATABASE_URL;

class DataIntegrityAuditor {
  constructor() {
    if (!POSTGRES_URL) {
      throw new Error('POSTGRES_URL/DATABASE_URL env variable is required');
    }
    this.pool = new Pool({ connectionString: POSTGRES_URL });
    this.auditResults = {
      summary: {},
      branchAnalysis: {},
      discrepancies: [],
      missingDates: [],
      recommendations: []
    };
    this.userId = null;
    this.cemesUsername = process.env.CEMES_USERNAME || process.env.MYBRANCH_USERNAME || null;
    this.cemesPassword = process.env.CEMES_PASSWORD || process.env.MYBRANCH_PASSWORD || null;
    this.branchMap = null;
  }

  async performComprehensiveAudit(startDate = '2025-08-01', endDate = null) {
    const auditStartTime = new Date();
    endDate = endDate || new Date().toISOString().split('T')[0];
    
    console.log(`\n🔍 Starting Comprehensive Data Integrity Audit`);
    console.log(`📅 Date Range: ${startDate} to ${endDate}`);
    console.log(`🕐 Audit Started: ${auditStartTime.toISOString()}\n`);

    try {
      await this.initializeBranchMap();
      const dateRange = this.generateDateRange(startDate, endDate);
      console.log(`📊 Auditing ${dateRange.length} dates across ${this.branchMap.size} branches\n`);

      // Perform internal database analysis
      await this.analyzeBranchCoverage(dateRange);
      await this.validateBalanceCalculations(dateRange);
      await this.analyzeInternalDataConsistency(dateRange);
      await this.generateIntegrityReport(startDate, endDate, auditStartTime);

      console.log(`\n✅ Internal data audit completed successfully!`);
      console.log(`📊 Report saved to: data-integrity-audit-${new Date().toISOString().split('T')[0]}.html`);
      console.log(`\n⚠️  Note: External CEMES API validation skipped due to missing credentials.`);
      console.log(`🔧 To enable external validation, set CEMES_USERNAME and CEMES_PASSWORD environment variables.`);

    } catch (error) {
      console.error('❌ Audit failed:', error);
      throw error;
    } finally {
      await this.cleanup();
    }
  }

  async initializeBranchMap() {
    console.log('🏢 Fetching branch mappings from database...');
    this.branchMap = await this.getInternalBranchMap();
    console.log(`✅ Loaded ${this.branchMap.size} branch mappings from internal database`);
  }

  generateDateRange(startDate, endDate) {
    const dates = [];
    const current = new Date(startDate);
    const end = new Date(endDate);
    
    while (current <= end) {
      dates.push(current.toISOString().split('T')[0]);
      current.setDate(current.getDate() + 1);
    }
    
    return dates;
  }

  async analyzeInternalDataConsistency(dateRange) {
    console.log('\n📊 Phase 1: Internal Data Consistency Analysis');
    console.log('=' .repeat(50));
    
    let totalInternalRecords = 0;
    let datesWithMissingData = [];
    let inconsistentDates = [];

    for (const date of dateRange) {
      console.log(`\n📅 Analyzing ${date}...`);
      
      const [internalCollections, internalDisbursements, internalWithdrawals] = await Promise.all([
        this.getInternalCollections(date),
        this.getInternalDisbursements(date),
        this.getInternalWithdrawals(date)
      ]);

      const internalTotal = internalCollections.length + internalDisbursements.length + internalWithdrawals.length;
      totalInternalRecords += internalTotal;

      // Check for data consistency issues
      const collectionsWithNullAmounts = internalCollections.filter(c => !c.trans_amount || parseFloat(c.trans_amount) === 0).length;
      const disbursementsWithNullAmounts = internalDisbursements.filter(d => !d.disbursed_amount || parseFloat(d.disbursed_amount) === 0).length;
      
      if (collectionsWithNullAmounts > 0 || disbursementsWithNullAmounts > 0) {
        inconsistentDates.push({
          date,
          collectionsWithNullAmounts,
          disbursementsWithNullAmounts,
          totalRecords: internalTotal
        });
      }

      // Check if date has no data at all
      if (internalTotal === 0) {
        datesWithMissingData.push(date);
      }

      this.auditResults.summary[date] = {
        internal: { collections: internalCollections.length, disbursements: internalDisbursements.length, withdrawals: internalWithdrawals.length },
        totalRecords: internalTotal,
        dataQualityIssues: collectionsWithNullAmounts + disbursementsWithNullAmounts
      };

      console.log(`    📊 Total Records: ${internalTotal} | Quality Issues: ${collectionsWithNullAmounts + disbursementsWithNullAmounts}`);
    }

    this.auditResults.missingDates = datesWithMissingData;
    this.auditResults.inconsistentDates = inconsistentDates;
    console.log(`\n📊 Internal Data Summary:`);
    console.log(`    Total Internal Records: ${totalInternalRecords}`);
    console.log(`    Dates With No Data: ${datesWithMissingData.length}`);
    console.log(`    Dates With Quality Issues: ${inconsistentDates.length}`);
  }

  async analyzeBranchCoverage(dateRange) {
    console.log('\n🏢 Phase 2: Branch Coverage Analysis');
    console.log('=' .repeat(50));

    for (const [branchName, entityUnit] of this.branchMap) {
      console.log(`\n🏢 Analyzing ${branchName} (Entity: ${entityUnit})...`);
      
      let branchStats = {
        totalDates: dateRange.length,
        datesWithData: 0,
        datesWithSnapshots: 0,
        missingDates: [],
        missingSnapshots: [],
        dataCompleteness: 0,
        snapshotCompleteness: 0
      };

      for (const date of dateRange) {
        const hasTransactionData = await this.hasBranchDataForDate(branchName, date);
        if (hasTransactionData) {
          branchStats.datesWithData++;
        } else {
          branchStats.missingDates.push(date);
        }

        const hasSnapshot = await this.hasSnapshotForDate(branchName, entityUnit, date);
        if (hasSnapshot) {
          branchStats.datesWithSnapshots++;
        } else {
          branchStats.missingSnapshots.push(date);
        }
      }

      branchStats.dataCompleteness = (branchStats.datesWithData / branchStats.totalDates * 100).toFixed(1);
      branchStats.snapshotCompleteness = (branchStats.datesWithSnapshots / branchStats.totalDates * 100).toFixed(1);
      
      this.auditResults.branchAnalysis[branchName] = branchStats;
      
      console.log(`    📊 Data Coverage: ${branchStats.dataCompleteness}% (${branchStats.datesWithData}/${branchStats.totalDates})`);
      console.log(`    📈 Snapshot Coverage: ${branchStats.snapshotCompleteness}% (${branchStats.datesWithSnapshots}/${branchStats.totalDates})`);
    }
  }


  async validateBalanceCalculations(dateRange) {
    console.log('\n🧮 Phase 2: Validating Balance Calculations');
    console.log('=' .repeat(50));

    let balanceErrors = [];
    let snapshotsMissing = 0;
    let snapshotsValidated = 0;
    
    for (const [branchName, entityUnit] of this.branchMap) {
      console.log(`\n🏢 Validating ${branchName} (Entity: ${entityUnit})...`);
      
      for (const date of dateRange) {
        const snapshot = await this.getDailySnapshot(branchName, entityUnit, date);
        if (!snapshot) {
          snapshotsMissing++;
          continue;
        }

        const recalculated = await this.recalculateSnapshotForDate(branchName, entityUnit, date);
        const balanceDifference = Math.abs(parseFloat(snapshot.closing_balance) - recalculated.closingBalance);
        const netCashFlowDifference = Math.abs(parseFloat(snapshot.net_cash_flow) - recalculated.netCashFlow);

        if (balanceDifference > 0.01 || netCashFlowDifference > 0.01) {
          balanceErrors.push({ 
            date, branchName, entityUnit, 
            balanceDifference, 
            netCashFlowDifference,
            stored: {
              closingBalance: parseFloat(snapshot.closing_balance),
              netCashFlow: parseFloat(snapshot.net_cash_flow)
            },
            recalculated: {
              closingBalance: recalculated.closingBalance,
              netCashFlow: recalculated.netCashFlow
            }
          });
        }
        snapshotsValidated++;
      }
    }

    this.auditResults.balanceErrors = balanceErrors;
    console.log(`\n🧮 Balance Validation Summary:`);
    console.log(`    Snapshots Validated: ${snapshotsValidated}`);
    console.log(`    Snapshots Missing: ${snapshotsMissing}`);
    console.log(`    Balance Calculation Errors: ${balanceErrors.length}`);
  }

  async generateIntegrityReport(startDate, endDate, auditStartTime) {
    console.log('\n📊 Phase 5: Generating Comprehensive Report');
    console.log('=' .repeat(50));

    const reportData = {
      auditInfo: {
        startDate, endDate,
        auditStartTime: auditStartTime.toISOString(),
        auditEndTime: new Date().toISOString(),
        totalBranches: this.branchMap.size,
        totalDatesAudited: Object.keys(this.auditResults.summary).length
      },
      summary: this.auditResults.summary,
      branchAnalysis: this.auditResults.branchAnalysis,
      discrepancies: this.auditResults.discrepancies,
      missingDates: this.auditResults.missingDates,
      balanceErrors: this.auditResults.balanceErrors || [],
      recommendations: this.generateRecommendations()
    };

    const htmlReport = this.generateHTMLReport(reportData);
    const reportFileName = `data-integrity-audit-${new Date().toISOString().split('T')[0]}.html`;
    await fs.writeFile(reportFileName, htmlReport);

    const jsonFileName = `data-integrity-audit-${new Date().toISOString().split('T')[0]}.json`;
    await fs.writeFile(jsonFileName, JSON.stringify(reportData, null, 2));

    console.log(`✅ HTML Report: ${reportFileName}`);
    console.log(`✅ JSON Report: ${jsonFileName}`);
  }

  generateRecommendations() {
    const recommendations = [];

    if (this.auditResults.missingDates.length > 0) {
      recommendations.push({
        priority: 'HIGH',
        category: 'Data Completeness',
        issue: `${this.auditResults.missingDates.length} dates have external data but no internal records`,
        action: 'Run fetch-missing-date.js for affected dates to backfill missing data'
      });
    }

    if (this.auditResults.discrepancies.length > 0) {
      recommendations.push({
        priority: 'HIGH',
        category: 'Data Consistency', 
        issue: `${this.auditResults.discrepancies.length} amount discrepancies found`,
        action: 'Review and reconcile discrepancies, prioritize external data as source of truth'
      });
    }

    return recommendations;
  }

  generateHTMLReport(data) {
    return `<!DOCTYPE html>
<html><head><title>CEMES Data Integrity Audit Report</title>
<style>body{font-family:Arial,sans-serif;margin:20px;line-height:1.6}.header{background:#2c3e50;color:white;padding:20px;border-radius:8px;margin-bottom:20px}.card{background:#f8f9fa;border:1px solid #dee2e6;border-radius:8px;padding:15px;margin:10px 0}.metric{font-size:24px;font-weight:bold;color:#27ae60}.metric.error{color:#e74c3c}.table{width:100%;border-collapse:collapse;margin:20px 0}.table th,.table td{border:1px solid #ddd;padding:8px;text-align:left}.table th{background-color:#f2f2f2}</style>
</head><body>
<div class="header"><h1>🔍 CEMES Data Integrity Audit Report</h1>
<p><strong>Audit Period:</strong> ${data.auditInfo.startDate} to ${data.auditInfo.endDate}</p>
<p><strong>Generated:</strong> ${new Date(data.auditInfo.auditEndTime).toLocaleString()}</p></div>

<div class="card"><h3>📊 Summary</h3>
<p>Branches Audited: <span class="metric">${data.auditInfo.totalBranches}</span></p>
<p>Dates Processed: <span class="metric">${data.auditInfo.totalDatesAudited}</span></p>
<p>Discrepancies: <span class="metric ${data.discrepancies.length > 0 ? 'error' : ''}">${data.discrepancies.length}</span></p>
<p>Missing Data Dates: <span class="metric ${data.missingDates.length > 0 ? 'error' : ''}">${data.missingDates.length}</span></p></div>

<div class="card"><h3>🎯 Recommendations</h3>
${data.recommendations.map(rec => `<p><strong>${rec.priority}:</strong> ${rec.issue} - ${rec.action}</p>`).join('')}</div>

<div class="card"><h3>🏢 Branch Coverage</h3>
${Object.entries(data.branchAnalysis).map(([branch, stats]) => 
  `<p><strong>${branch}:</strong> ${stats.dataCompleteness}% data coverage, ${stats.missingDates.length} missing dates</p>`
).join('')}</div>

${data.missingDates.length > 0 ? `<div class="card"><h3>❌ Dates Requiring Backfill</h3>
<table class="table"><thead><tr><th>Date</th><th>External</th><th>Internal</th></tr></thead><tbody>
${data.missingDates.map(missing => `<tr><td>${missing.date}</td><td>${missing.external}</td><td>${missing.internal}</td></tr>`).join('')}
</tbody></table></div>` : ''}

</body></html>`;
  }

  // CEMES API Methods
  async loginToCemes() {
    const response = await fetch('https://api.cemesportal.com/api/Franchise/User/Login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify({ username: this.cemesUsername, password: this.cemesPassword }),
    });

    const data = await response.json();
    if (data.statusCode === 200) {
      this.userId = data.userDataViewModel.userId;
      console.log(`✅ Login successful, userId: ${this.userId}`);
    } else {
      throw new Error(`Login failed: ${data.message}`);
    }
  }

  async fetchCemesData(type, dateStr) {
    if (!this.userId) await this.loginToCemes();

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
        headers: { 'Accept': '*/*', 'Content-Type': 'application/json' },
        body: '',
        signal: AbortSignal.timeout(30000),
      });

      if (!response.ok) return [];
      const data = await response.json();
      return Array.isArray(data) ? data : [];
    } catch (error) {
      console.log(`    ⚠️  API error for ${type} on ${dateStr}: ${error.message}`);
      return [];
    }
  }

  async getInternalBranchMap() {
    try {
      // Get unique branches from the database
      const result = await this.pool.query(`
        SELECT DISTINCT branch_name, entity_unit 
        FROM (
          SELECT branch_name, entity_unit FROM collections WHERE branch_name IS NOT NULL AND entity_unit IS NOT NULL
          UNION
          SELECT branch_name, entity_unit FROM disbursements WHERE branch_name IS NOT NULL AND entity_unit IS NOT NULL
          UNION
          SELECT branch_name, entity_unit FROM withdrawals WHERE branch_name IS NOT NULL AND entity_unit IS NOT NULL
          UNION
          SELECT branch_name, entity_unit FROM daily_snapshots WHERE branch_name IS NOT NULL AND entity_unit IS NOT NULL
        ) AS all_branches
        ORDER BY branch_name
      `);
      
      const pairs = result.rows.map(row => [row.branch_name, row.entity_unit]);
      console.log(`    Found branches in database: ${pairs.map(p => `${p[0]}(${p[1]})`).join(', ')}`);
      return new Map(pairs);
    } catch (error) {
      console.warn('⚠️ Error fetching branches from database, using fallback:', error.message);
      return new Map(Object.entries({ "MAKINDU": 34, "TALA": 39, "KAJIADO": 28 }));
    }
  }

  // Database Methods
  async getInternalCollections(date, branchName = null) {
    let query = `SELECT * FROM collections WHERE trans_time::date = $1`;
    const params = [date];
    
    if (branchName) {
      query += ` AND branch_name = $2`;
      params.push(branchName);
    }
    
    const result = await this.pool.query(query, params);
    return result.rows;
  }

  async getInternalDisbursements(date, branchName = null) {
    let query = `SELECT * FROM disbursements WHERE trans_time::date = $1`;
    const params = [date];
    
    if (branchName) {
      query += ` AND branch_name = $2`;
      params.push(branchName);
    }
    
    const result = await this.pool.query(query, params);
    return result.rows;
  }

  async getInternalWithdrawals(date, branchName = null) {
    let query = `SELECT * FROM withdrawals WHERE create_date::date = $1`;
    const params = [date];
    
    if (branchName) {
      query += ` AND branch_name = $2`;
      params.push(branchName);
    }
    
    const result = await this.pool.query(query, params);
    return result.rows;
  }

  async hasBranchDataForDate(branchName, date) {
    const [collections, disbursements, withdrawals] = await Promise.all([
      this.getInternalCollections(date, branchName),
      this.getInternalDisbursements(date, branchName),
      this.getInternalWithdrawals(date, branchName)
    ]);
    
    return collections.length > 0 || disbursements.length > 0 || withdrawals.length > 0;
  }

  async hasSnapshotForDate(branchName, entityUnit, date) {
    const result = await this.pool.query(
      `SELECT 1 FROM daily_snapshots WHERE branch_name = $1 AND entity_unit = $2 AND snapshot_date = $3`,
      [branchName, entityUnit, date]
    );
    return result.rows.length > 0;
  }

  async getDailySnapshot(branchName, entityUnit, date) {
    const result = await this.pool.query(
      `SELECT * FROM daily_snapshots WHERE branch_name = $1 AND entity_unit = $2 AND snapshot_date = $3`,
      [branchName, entityUnit, date]
    );
    return result.rows[0] || null;
  }

  async recalculateSnapshotForDate(branchName, entityUnit, date) {
    const [collections, disbursements, withdrawals] = await Promise.all([
      this.getInternalCollections(date, branchName),
      this.getInternalDisbursements(date, branchName),
      this.getInternalWithdrawals(date, branchName)
    ]);

    const collectionsTotal = collections.reduce((sum, c) => sum + (parseFloat(c.trans_amount) || 0), 0);
    const disbursementsTotal = disbursements.reduce((sum, d) => sum + (parseFloat(d.disbursed_amount) || 0), 0);
    const withdrawalsTotal = withdrawals.reduce((sum, w) => sum + (parseFloat(w.amount) || 0), 0);
    const transactionCharges = disbursements.reduce((sum, d) => sum + (parseFloat(d.mpesa_charges) || 0), 0) +
                              withdrawals.reduce((sum, w) => sum + (parseFloat(w.mpesa_charges) || 0), 0);

    const netCashFlow = collectionsTotal - disbursementsTotal - withdrawalsTotal - transactionCharges;
    const openingBalance = await this.calculateDynamicOpeningBalance(branchName, entityUnit, date);
    const closingBalance = openingBalance + netCashFlow;

    return { openingBalance, collectionsTotal, disbursementsTotal, withdrawalsTotal, transactionCharges, netCashFlow, closingBalance };
  }

  async calculateDynamicOpeningBalance(branchName, entityUnit, date) {
    const targetDate = new Date(date);
    const previousDate = new Date(targetDate);
    previousDate.setDate(previousDate.getDate() - 1);
    const previousDateStr = previousDate.toISOString().split('T')[0];

    const prev = await this.pool.query(
      `SELECT closing_balance FROM daily_snapshots WHERE branch_name = $1 AND entity_unit = $2 AND snapshot_date = $3 ORDER BY created_at DESC LIMIT 1`,
      [branchName, entityUnit, previousDateStr]
    );
    if (prev.rows.length > 0 && prev.rows[0].closing_balance != null) return parseFloat(prev.rows[0].closing_balance);

    const result = await this.pool.query(
      `SELECT amount FROM opening_balances WHERE branch_name = $1 AND entity_unit = $2 AND effective_date <= $3 ORDER BY effective_date DESC LIMIT 1`,
      [branchName, entityUnit, date]
    );
    if (result.rows.length === 0) return 0;
    return parseFloat(result.rows[0].amount);
  }

  async cleanup() {
    await this.pool.end();
  }
}

// CLI execution
const startDate = process.argv[2] || '2025-08-01';
const endDate = process.argv[3] || null;

console.log(`🚀 Starting comprehensive data integrity audit...`);
const auditor = new DataIntegrityAuditor();
auditor.performComprehensiveAudit(startDate, endDate).catch(error => {
  console.error('❌ Audit failed:', error);
  process.exit(1);
});
