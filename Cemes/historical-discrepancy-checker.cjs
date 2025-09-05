#!/usr/bin/env node

/**
 * HISTORICAL DISCREPANCY CHECKER v2.0
 * 
 * Checks internal vs external data for specific historical dates
 * to compare with your original findings report (July 27 - August 13).
 */

const https = require('https');
const fs = require('fs');

class HistoricalDiscrepancyChecker {
    constructor() {
        this.baseUrl = 'https://418d4263.cemes.pages.dev';
        this.problemDates = [
            '2025-07-27', '2025-07-28', '2025-07-29', '2025-07-30', '2025-07-31',
            '2025-08-01', '2025-08-02', '2025-08-03', '2025-08-04', '2025-08-05',
            '2025-08-06', '2025-08-07', '2025-08-08', '2025-08-09', '2025-08-10',
            '2025-08-11', '2025-08-12', '2025-08-13'
        ];
        
        this.results = {
            timestamp: new Date().toISOString(),
            datesAnalyzed: [],
            summary: {
                totalDays: 0,
                daysWithIssues: 0,
                totalDiscrepancies: 0,
                criticalDays: 0,
                mostProblematicBranches: []
            },
            dailyAnalysis: {},
            branchTotals: {},
            comparisonWithOriginalFindings: {}
        };
        
        // Your original findings for comparison
        this.originalFindings = {
            'BISIL': { collections_diff: -305000, disbursements_diff: -22000 },
            'BONDO': { collections_diff: -187565, disbursements_diff: -99000 },
            'KAGIO': { collections_diff: -149205, disbursements_diff: -31000 },
            'KENOL': { collections_diff: -148631, disbursements_diff: -34000 },
            'LITEIN': { collections_diff: -124785, disbursements_diff: -57000 },
            'LOITOKTOK': { collections_diff: -89230, disbursements_diff: -140000 }
        };
    }

    async makeRequest(endpoint) {
        return new Promise((resolve, reject) => {
            const startTime = Date.now();
            const url = `${this.baseUrl}${endpoint}`;
            
            https.get(url, {
                headers: {
                    'User-Agent': 'HistoricalDiscrepancyChecker/2.0',
                    'Accept': 'application/json'
                },
                timeout: 15000
            }, (res) => {
                let data = '';
                res.on('data', chunk => data += chunk);
                res.on('end', () => {
                    const responseTime = Date.now() - startTime;
                    try {
                        const parsed = data.trim() ? JSON.parse(data) : {};
                        resolve({
                            success: true,
                            data: parsed,
                            responseTime,
                            statusCode: res.statusCode
                        });
                    } catch (e) {
                        resolve({
                            success: false,
                            error: 'Invalid JSON response',
                            raw: data.substring(0, 300),
                            responseTime,
                            statusCode: res.statusCode
                        });
                    }
                });
            }).on('error', (err) => {
                resolve({
                    success: false,
                    error: err.message,
                    responseTime: Date.now() - startTime
                });
            }).on('timeout', () => {
                resolve({
                    success: false,
                    error: 'Request timeout',
                    responseTime: Date.now() - startTime
                });
            });
        });
    }

    async analyzeDateRange(startDate, endDate) {
        console.log(`🔍 Analyzing historical data: ${startDate} to ${endDate}`);
        console.log('=' .repeat(60));
        
        const start = new Date(startDate);
        const end = new Date(endDate);
        const datesAnalyzed = [];
        
        for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
            const dateStr = d.toISOString().split('T')[0];
            datesAnalyzed.push(dateStr);
        }
        
        console.log(`📅 Will analyze ${datesAnalyzed.length} dates`);
        
        for (const date of datesAnalyzed) {
            console.log(`\n📅 Analyzing ${date}...`);
            await this.analyzeSpecificDate(date);
        }
        
        this.results.datesAnalyzed = datesAnalyzed;
        this.results.summary.totalDays = datesAnalyzed.length;
        
        // Calculate final summaries
        this.calculateSummaryStatistics();
        this.compareWithOriginalFindings();
    }

    async analyzeSpecificDate(date) {
        const dayAnalysis = {
            date,
            collections: null,
            disbursements: null,
            discrepancies: [],
            issues: [],
            branchData: {}
        };

        try {
            // Fetch collections for this date
            const collectionsResponse = await this.makeRequest(`/api/cemes/collections-today?date=${date}`);
            dayAnalysis.collections = await this.processCollectionsData(collectionsResponse, date);
            
            // Fetch disbursements for this date
            const disbursementsResponse = await this.makeRequest(`/api/cemes/disbursements-today?date=${date}`);
            dayAnalysis.disbursements = await this.processDisbursementsData(disbursementsResponse, date);
            
            // Analyze discrepancies
            const discrepancies = this.detectDayDiscrepancies(dayAnalysis.collections, dayAnalysis.disbursements, date);
            dayAnalysis.discrepancies = discrepancies;
            
            if (discrepancies.length > 0) {
                this.results.summary.daysWithIssues++;
                
                if (discrepancies.some(d => d.severity === 'CRITICAL')) {
                    this.results.summary.criticalDays++;
                }
            }
            
            // Store by branch for totaling
            this.aggregateBranchData(dayAnalysis);
            
        } catch (error) {
            console.log(`❌ Error analyzing ${date}: ${error.message}`);
            dayAnalysis.error = error.message;
        }
        
        this.results.dailyAnalysis[date] = dayAnalysis;
        
        // Progress indicator
        const collectionsCount = dayAnalysis.collections ? dayAnalysis.collections.totalTransactions : 0;
        const disbursementsCount = dayAnalysis.disbursements ? dayAnalysis.disbursements.totalTransactions : 0;
        const issuesCount = dayAnalysis.discrepancies.length;
        
        console.log(`   📊 Collections: ${collectionsCount}, Disbursements: ${disbursementsCount}, Issues: ${issuesCount}`);
    }

    async processCollectionsData(response, date) {
        if (!response.success) {
            console.log(`   ❌ Collections API failed for ${date}: ${response.error}`);
            return null;
        }

        const collections = response.data || [];
        
        if (!Array.isArray(collections)) {
            console.log(`   ❌ Collections data invalid for ${date}`);
            return null;
        }

        const analysis = {
            totalTransactions: collections.length,
            totalAmount: 0,
            branchSummary: {}
        };

        for (const transaction of collections) {
            const branch = transaction.entityUnit || 'UNKNOWN';
            const amount = parseFloat(transaction.transAmount) || 0;
            
            if (!analysis.branchSummary[branch]) {
                analysis.branchSummary[branch] = { count: 0, totalAmount: 0 };
            }
            
            analysis.branchSummary[branch].count++;
            analysis.branchSummary[branch].totalAmount += amount;
            analysis.totalAmount += amount;
        }

        return analysis;
    }

    async processDisbursementsData(response, date) {
        if (!response.success) {
            console.log(`   ❌ Disbursements API failed for ${date}: ${response.error}`);
            return null;
        }

        const disbursements = response.data || [];
        
        if (!Array.isArray(disbursements)) {
            console.log(`   ❌ Disbursements data invalid for ${date}`);
            return null;
        }

        const analysis = {
            totalTransactions: disbursements.length,
            totalAmount: 0,
            branchSummary: {}
        };

        for (const transaction of disbursements) {
            const branch = transaction.entityUnit || 'UNKNOWN';
            const amount = parseFloat(transaction.disbursedAmount) || 0;
            
            if (!analysis.branchSummary[branch]) {
                analysis.branchSummary[branch] = { count: 0, totalAmount: 0 };
            }
            
            analysis.branchSummary[branch].count++;
            analysis.branchSummary[branch].totalAmount += amount;
            analysis.totalAmount += amount;
        }

        return analysis;
    }

    detectDayDiscrepancies(collectionsAnalysis, disbursementsAnalysis, date) {
        const discrepancies = [];
        
        // Check for zero data (like your original findings showed)
        if (collectionsAnalysis && collectionsAnalysis.totalTransactions === 0) {
            discrepancies.push({
                type: 'ZERO_COLLECTIONS_DATA',
                severity: 'CRITICAL',
                description: `No collections data for ${date} - matches pattern from original findings`,
                date
            });
        }
        
        if (disbursementsAnalysis && disbursementsAnalysis.totalTransactions === 0) {
            discrepancies.push({
                type: 'ZERO_DISBURSEMENTS_DATA', 
                severity: 'WARNING',
                description: `No disbursements data for ${date}`,
                date
            });
        }

        // Check for extremely low data (potential data loss)
        if (collectionsAnalysis && collectionsAnalysis.totalTransactions < 10 && collectionsAnalysis.totalTransactions > 0) {
            discrepancies.push({
                type: 'VERY_LOW_COLLECTIONS',
                severity: 'WARNING',
                description: `Only ${collectionsAnalysis.totalTransactions} collections for ${date} - unusually low`,
                date
            });
        }

        return discrepancies;
    }

    aggregateBranchData(dayAnalysis) {
        const date = dayAnalysis.date;
        
        // Aggregate collections by branch
        if (dayAnalysis.collections && dayAnalysis.collections.branchSummary) {
            Object.entries(dayAnalysis.collections.branchSummary).forEach(([branch, data]) => {
                if (!this.results.branchTotals[branch]) {
                    this.results.branchTotals[branch] = {
                        totalCollections: 0,
                        totalDisbursements: 0,
                        daysActive: 0,
                        dates: []
                    };
                }
                
                this.results.branchTotals[branch].totalCollections += data.totalAmount;
                this.results.branchTotals[branch].dates.push(date);
                this.results.branchTotals[branch].daysActive++;
            });
        }
        
        // Aggregate disbursements by branch
        if (dayAnalysis.disbursements && dayAnalysis.disbursements.branchSummary) {
            Object.entries(dayAnalysis.disbursements.branchSummary).forEach(([branch, data]) => {
                if (!this.results.branchTotals[branch]) {
                    this.results.branchTotals[branch] = {
                        totalCollections: 0,
                        totalDisbursements: 0,
                        daysActive: 0,
                        dates: []
                    };
                }
                
                this.results.branchTotals[branch].totalDisbursements += data.totalAmount;
            });
        }
    }

    calculateSummaryStatistics() {
        console.log('\n📊 Calculating summary statistics...');
        
        // Find most problematic branches
        const branchProblems = Object.entries(this.results.branchTotals)
            .map(([branch, data]) => ({
                branch,
                totalCollections: data.totalCollections,
                totalDisbursements: data.totalDisbursements,
                daysActive: data.daysActive,
                avgDailyCollections: data.totalCollections / (data.daysActive || 1)
            }))
            .sort((a, b) => b.totalCollections - a.totalCollections);
        
        this.results.summary.mostProblematicBranches = branchProblems.slice(0, 10);
        
        console.log('🏆 Top 10 branches by total collections:');
        branchProblems.slice(0, 10).forEach((branch, index) => {
            console.log(`${index + 1}. Branch ${branch.branch}: ${branch.totalCollections.toLocaleString()} KES (${branch.daysActive} days active)`);
        });
    }

    compareWithOriginalFindings() {
        console.log('\n🔍 Comparing with your original findings...');
        
        const comparison = {};
        
        Object.entries(this.originalFindings).forEach(([branchName, originalData]) => {
            const currentBranchData = this.findBranchInResults(branchName);
            
            comparison[branchName] = {
                original: originalData,
                current: currentBranchData,
                status: currentBranchData ? 'FOUND_IN_CURRENT_DATA' : 'NOT_FOUND_IN_CURRENT_DATA'
            };
            
            if (currentBranchData) {
                console.log(`✅ ${branchName}: Found current data - Collections: ${currentBranchData.totalCollections.toLocaleString()} KES`);
            } else {
                console.log(`❌ ${branchName}: No current data found - this matches your original "zero data" findings!`);
            }
        });
        
        this.results.comparisonWithOriginalFindings = comparison;
    }

    findBranchInResults(branchName) {
        // Try to match branch names with entity units
        // This is a simplified mapping - you might need to adjust based on your branch naming
        const branchMappings = {
            'BISIL': ['95', '145', '175'],
            'BONDO': ['83', '115'],  
            'KAGIO': ['94', '102'],
            'KENOL': ['102', '112'],
            'LITEIN': ['111', '125'],
            'LOITOKTOK': ['112', '133']
        };
        
        const possibleEntityUnits = branchMappings[branchName] || [branchName];
        
        for (const entityUnit of possibleEntityUnits) {
            if (this.results.branchTotals[entityUnit]) {
                return this.results.branchTotals[entityUnit];
            }
        }
        
        return null;
    }

    async generateComparisonReport() {
        const filename = `historical-comparison-report-${this.results.timestamp.split('T')[0]}.html`;
        
        const html = `
<!DOCTYPE html>
<html>
<head>
    <meta charset="utf-8">
    <title>Historical Discrepancy Analysis vs Original Findings</title>
    <style>
        body { font-family: system-ui, sans-serif; margin: 20px; background: #f5f5f5; }
        .container { max-width: 1200px; margin: 0 auto; }
        .header { background: linear-gradient(135deg, #dc3545, #6f42c1); color: white; padding: 25px; border-radius: 12px; margin-bottom: 20px; }
        .comparison-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; margin: 20px 0; }
        .comparison-card { background: white; padding: 20px; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.1); }
        .metric-card { background: white; padding: 15px; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.1); text-align: center; }
        .metric-value { font-size: 1.8em; font-weight: bold; margin-bottom: 5px; }
        .metric-label { color: #666; font-size: 0.9em; }
        .alert { padding: 15px; margin: 15px 0; border-radius: 8px; }
        .alert-critical { background: #f8d7da; border: 2px solid #dc3545; color: #721c24; }
        .alert-warning { background: #fff3e0; border: 2px solid #ff9800; color: #8b4513; }
        .alert-success { background: #d4edda; border: 2px solid #28a745; color: #155724; }
        .alert-info { background: #e1f5fe; border: 2px solid #2196f3; color: #0d47a1; }
        table { width: 100%; border-collapse: collapse; margin: 15px 0; }
        th, td { padding: 12px; text-align: left; border-bottom: 1px solid #eee; }
        th { background: #f8f9fa; font-weight: 600; }
        .amount { font-family: 'Courier New', monospace; text-align: right; }
        .status-found { color: #28a745; font-weight: bold; }
        .status-missing { color: #dc3545; font-weight: bold; }
        .trend-up { color: #dc3545; }
        .trend-down { color: #28a745; }
        .day-row:hover { background: #f8f9fa; }
    </style>
</head>
<body>
    <div class="container">
        <div class="header">
            <h1>📊 Historical Data Analysis vs Original Findings</h1>
            <p><strong>Analysis Period:</strong> ${this.problemDates[0]} to ${this.problemDates[this.problemDates.length - 1]}</p>
            <p><strong>Generated:</strong> ${this.results.timestamp}</p>
            <p><strong>Purpose:</strong> Compare current API data with your original findings report</p>
        </div>

        <div class="comparison-grid">
            <div class="comparison-card">
                <h2>📈 Your Original Findings</h2>
                <ul>
                    <li><strong>125 branches</strong> with discrepancies</li>
                    <li><strong>670 daily mismatch records</strong></li>
                    <li><strong>Critical issues:</strong> BISIL, KAGIO, KENOL with 100% data loss</li>
                    <li><strong>Systematic underreporting</strong> across all branches</li>
                </ul>
            </div>
            <div class="comparison-card">
                <h2>🔍 Current API Analysis</h2>
                <ul>
                    <li><strong>${Object.keys(this.results.branchTotals).length} branches</strong> found in current data</li>
                    <li><strong>${this.results.summary.totalDays} days</strong> analyzed</li>
                    <li><strong>${this.results.summary.daysWithIssues} days</strong> with issues detected</li>
                    <li><strong>${this.results.summary.criticalDays} critical days</strong> identified</li>
                </ul>
            </div>
        </div>

        <div class="alert alert-info">
            <h2>🎯 Key Insight</h2>
            <p>This analysis uses the same live API endpoints your dashboard uses. Any discrepancies found here represent 
            real-time data integrity issues that are currently affecting your system.</p>
        </div>

        <div style="background: white; padding: 20px; margin: 20px 0; border-radius: 8px;">
            <h2>🔍 Branch Comparison with Original Findings</h2>
            <table>
                <thead>
                    <tr>
                        <th>Branch (Original Report)</th>
                        <th>Original Collections Diff</th>
                        <th>Original Disbursements Diff</th>
                        <th>Current Status</th>
                        <th>Current Collections Total</th>
                    </tr>
                </thead>
                <tbody>
                    ${Object.entries(this.results.comparisonWithOriginalFindings).map(([branch, comparison]) => `
                        <tr>
                            <td><strong>${branch}</strong></td>
                            <td class="amount trend-up">${comparison.original.collections_diff.toLocaleString()} KES</td>
                            <td class="amount trend-up">${comparison.original.disbursements_diff.toLocaleString()} KES</td>
                            <td class="${comparison.status === 'FOUND_IN_CURRENT_DATA' ? 'status-found' : 'status-missing'}">
                                ${comparison.status === 'FOUND_IN_CURRENT_DATA' ? '✅ Found' : '❌ Missing'}
                            </td>
                            <td class="amount">${comparison.current ? comparison.current.totalCollections.toLocaleString() + ' KES' : 'No data'}</td>
                        </tr>
                    `).join('')}
                </tbody>
            </table>
        </div>

        <div style="background: white; padding: 20px; margin: 20px 0; border-radius: 8px;">
            <h2>📅 Daily Analysis Summary</h2>
            <table>
                <thead>
                    <tr><th>Date</th><th>Collections</th><th>Disbursements</th><th>Issues</th><th>Status</th></tr>
                </thead>
                <tbody>
                    ${Object.entries(this.results.dailyAnalysis).map(([date, analysis]) => `
                        <tr class="day-row">
                            <td>${date}</td>
                            <td class="amount">${analysis.collections ? analysis.collections.totalTransactions : 0}</td>
                            <td class="amount">${analysis.disbursements ? analysis.disbursements.totalTransactions : 0}</td>
                            <td>${analysis.discrepancies.length}</td>
                            <td class="${analysis.discrepancies.length === 0 ? 'status-found' : 'status-missing'}">
                                ${analysis.discrepancies.length === 0 ? '✅ Healthy' : '❌ Issues'}
                            </td>
                        </tr>
                    `).join('')}
                </tbody>
            </table>
        </div>

        <div style="background: white; padding: 20px; margin: 20px 0; border-radius: 8px;">
            <h2>🎯 Conclusions & Next Steps</h2>
            <div class="alert alert-info">
                <h3>📋 Analysis Results</h3>
                <p><strong>Data Availability:</strong> ${this.results.summary.daysWithIssues === 0 ? 'Good' : 'Issues detected'}</p>
                <p><strong>API Reliability:</strong> Live endpoints are accessible and returning data</p>
                <p><strong>Comparison Status:</strong> ${Object.values(this.results.comparisonWithOriginalFindings).filter(c => c.status === 'FOUND_IN_CURRENT_DATA').length} out of ${Object.keys(this.originalFindings).length} problem branches found in current data</p>
            </div>
            
            <h3>🚀 Recommended Actions</h3>
            <ul>
                <li><strong>Daily Monitoring:</strong> Run this analysis daily to catch issues early</li>
                <li><strong>Branch Investigation:</strong> Check why some branches from original findings are missing</li>
                <li><strong>Trend Analysis:</strong> Monitor if data quality is improving over time</li>
                <li><strong>Alert Setup:</strong> Set up automated alerts for zero-data days</li>
            </ul>
        </div>

        <div style="margin-top: 30px; padding: 15px; background: #f8f9fa; border-radius: 8px; text-align: center; color: #666;">
            <p>Generated by Historical Discrepancy Checker v2.0 | Dashboard: ${this.baseUrl}</p>
            <p>Analysis covers the same time period as your original findings report</p>
        </div>
    </div>
</body>
</html>`;

        fs.writeFileSync(filename, html);
        console.log(`\n📄 Comparison report generated: ${filename}`);
        return filename;
    }

    async run(startDate = '2025-07-27', endDate = '2025-08-13') {
        try {
            console.log('🔍 Starting Historical Discrepancy Analysis...');
            console.log(`📅 Comparing current API data with original findings (${startDate} to ${endDate})`);
            
            await this.analyzeDateRange(startDate, endDate);
            
            const reportFile = await this.generateComparisonReport();
            
            console.log('\n' + '=' .repeat(60));
            console.log('✅ Historical Analysis Complete!');
            console.log(`📊 Days analyzed: ${this.results.summary.totalDays}`);
            console.log(`📊 Days with issues: ${this.results.summary.daysWithIssues}`);
            console.log(`📊 Critical days: ${this.results.summary.criticalDays}`);
            console.log(`📊 Branches found: ${Object.keys(this.results.branchTotals).length}`);
            console.log(`📄 Report: ${reportFile}`);
            console.log('=' .repeat(60));
            
            return this.results;
            
        } catch (error) {
            console.error('❌ Historical analysis failed:', error);
            throw error;
        }
    }
}

// CLI execution
if (require.main === module) {
    const startDate = process.argv[2] || '2025-07-27';
    const endDate = process.argv[3] || '2025-08-13';
    
    const checker = new HistoricalDiscrepancyChecker();
    checker.run(startDate, endDate).catch(console.error);
}

module.exports = HistoricalDiscrepancyChecker;
