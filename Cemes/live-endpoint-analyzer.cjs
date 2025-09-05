#!/usr/bin/env node

/**
 * LIVE ENDPOINT ANALYZER v2.0
 * 
 * Direct analysis using live collections and disbursements endpoints
 * from your deployed dashboard to detect real discrepancies.
 */

const https = require('https');
const fs = require('fs');

class LiveEndpointAnalyzer {
    constructor() {
        this.baseUrl = 'https://418d4263.cemes.pages.dev';
        this.results = {
            timestamp: new Date().toISOString(),
            summary: {
                totalBranchesAnalyzed: 0,
                collectionsDiscrepancies: 0,
                disbursementsDiscrepancies: 0,
                criticalIssues: 0,
                avgResponseTime: 0
            },
            branchAnalysis: {},
            rawData: {
                collections: null,
                disbursements: null,
                metrics: null
            },
            errors: []
        };
    }

    async makeRequest(endpoint) {
        return new Promise((resolve, reject) => {
            const startTime = Date.now();
            const url = `${this.baseUrl}${endpoint}`;
            
            console.log(`📡 Fetching: ${url}`);
            
            https.get(url, {
                headers: {
                    'User-Agent': 'LiveEndpointAnalyzer/2.0',
                    'Accept': 'application/json'
                },
                timeout: 30000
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
                            statusCode: res.statusCode,
                            url
                        });
                    } catch (e) {
                        resolve({
                            success: false,
                            error: 'Invalid JSON response',
                            raw: data.substring(0, 500),
                            responseTime,
                            statusCode: res.statusCode,
                            url
                        });
                    }
                });
            }).on('error', (err) => {
                const responseTime = Date.now() - startTime;
                resolve({
                    success: false,
                    error: err.message,
                    responseTime,
                    url
                });
            }).on('timeout', () => {
                const responseTime = Date.now() - startTime;
                resolve({
                    success: false,
                    error: 'Request timeout',
                    responseTime,
                    url
                });
            });
        });
    }

    async fetchLiveData() {
        console.log('🚀 Fetching live data from dashboard endpoints...');
        
        const endpoints = [
            '/api/cemes/collections-today',
            '/api/cemes/disbursements-today',
            '/api/dashboard/metrics'
        ];

        const responses = {};
        let totalResponseTime = 0;

        for (const endpoint of endpoints) {
            const response = await this.makeRequest(endpoint);
            const endpointName = endpoint.split('/').pop();
            
            responses[endpointName] = response;
            totalResponseTime += response.responseTime;
            
            if (response.success) {
                console.log(`✅ ${endpoint}: ${response.statusCode} (${response.responseTime}ms)`);
                if (Array.isArray(response.data)) {
                    console.log(`   📊 Records: ${response.data.length}`);
                } else if (typeof response.data === 'object') {
                    console.log(`   📊 Object keys: ${Object.keys(response.data).length}`);
                }
            } else {
                console.log(`❌ ${endpoint}: ${response.error} (${response.responseTime}ms)`);
                this.results.errors.push({
                    endpoint,
                    error: response.error,
                    statusCode: response.statusCode
                });
            }
        }

        this.results.summary.avgResponseTime = Math.round(totalResponseTime / endpoints.length);
        this.results.rawData = {
            collections: responses['collections-today'],
            disbursements: responses['disbursements-today'],
            metrics: responses['metrics']
        };

        return responses;
    }

    analyzeCollectionsData(collectionsResponse) {
        console.log('\n📊 Analyzing Collections Data...');
        
        if (!collectionsResponse.success) {
            console.log(`❌ Collections endpoint failed: ${collectionsResponse.error}`);
            return null;
        }

        const collections = collectionsResponse.data;
        
        if (!Array.isArray(collections)) {
            console.log('❌ Collections data is not an array');
            return null;
        }

        console.log(`✅ Collections records found: ${collections.length}`);

        // Analyze by branch (entityUnit)
        const branchSummary = {};
        let totalAmount = 0;

        for (const transaction of collections) {
            const branch = transaction.entityUnit || 'UNKNOWN';
            const amount = parseFloat(transaction.transAmount) || 0;
            
            if (!branchSummary[branch]) {
                branchSummary[branch] = {
                    count: 0,
                    totalAmount: 0,
                    transactions: []
                };
            }
            
            branchSummary[branch].count++;
            branchSummary[branch].totalAmount += amount;
            branchSummary[branch].transactions.push(transaction);
            totalAmount += amount;
        }

        console.log(`💰 Total collections amount: ${totalAmount.toLocaleString()} KES`);
        console.log(`🏢 Branches with collections: ${Object.keys(branchSummary).length}`);

        // Show top 5 branches by amount
        const topBranches = Object.entries(branchSummary)
            .sort(([,a], [,b]) => b.totalAmount - a.totalAmount)
            .slice(0, 5);

        console.log('\n🏆 Top 5 branches by collections:');
        topBranches.forEach(([branch, data], index) => {
            console.log(`${index + 1}. Branch ${branch}: ${data.totalAmount.toLocaleString()} KES (${data.count} transactions)`);
        });

        return {
            totalTransactions: collections.length,
            totalAmount,
            branchCount: Object.keys(branchSummary).length,
            branchSummary,
            topBranches: topBranches.map(([branch, data]) => ({ branch, ...data }))
        };
    }

    analyzeDisbursementsData(disbursementsResponse) {
        console.log('\n💸 Analyzing Disbursements Data...');
        
        if (!disbursementsResponse.success) {
            console.log(`❌ Disbursements endpoint failed: ${disbursementsResponse.error}`);
            return null;
        }

        const disbursements = disbursementsResponse.data;
        
        if (!Array.isArray(disbursements)) {
            console.log('❌ Disbursements data is not an array');
            return null;
        }

        console.log(`✅ Disbursements records found: ${disbursements.length}`);

        // Analyze by branch (entityUnit)
        const branchSummary = {};
        let totalAmount = 0;

        for (const transaction of disbursements) {
            const branch = transaction.entityUnit || 'UNKNOWN';
            const amount = parseFloat(transaction.disbursedAmount) || 0;
            
            if (!branchSummary[branch]) {
                branchSummary[branch] = {
                    count: 0,
                    totalAmount: 0,
                    transactions: []
                };
            }
            
            branchSummary[branch].count++;
            branchSummary[branch].totalAmount += amount;
            branchSummary[branch].transactions.push(transaction);
            totalAmount += amount;
        }

        console.log(`💰 Total disbursements amount: ${totalAmount.toLocaleString()} KES`);
        console.log(`🏢 Branches with disbursements: ${Object.keys(branchSummary).length}`);

        // Show top 5 branches by amount
        const topBranches = Object.entries(branchSummary)
            .sort(([,a], [,b]) => b.totalAmount - a.totalAmount)
            .slice(0, 5);

        console.log('\n🏆 Top 5 branches by disbursements:');
        topBranches.forEach(([branch, data], index) => {
            console.log(`${index + 1}. Branch ${branch}: ${data.totalAmount.toLocaleString()} KES (${data.count} transactions)`);
        });

        return {
            totalTransactions: disbursements.length,
            totalAmount,
            branchCount: Object.keys(branchSummary).length,
            branchSummary,
            topBranches: topBranches.map(([branch, data]) => ({ branch, ...data }))
        };
    }

    analyzeDashboardMetrics(metricsResponse) {
        console.log('\n📈 Analyzing Dashboard Metrics...');
        
        if (!metricsResponse.success) {
            console.log(`❌ Metrics endpoint failed: ${metricsResponse.error}`);
            return null;
        }

        const metrics = metricsResponse.data;
        
        if (typeof metrics !== 'object') {
            console.log('❌ Metrics data is not an object');
            return null;
        }

        console.log('✅ Dashboard metrics available:');
        
        // Key metrics to analyze
        const keyMetrics = [
            'todaysCollections',
            'todaysDisbursements', 
            'netDailyCashFlow',
            'totalLoansDisbursed',
            'activeBorrowers',
            'repaymentRate'
        ];

        const extractedMetrics = {};
        for (const key of keyMetrics) {
            if (metrics[key] !== undefined) {
                extractedMetrics[key] = metrics[key];
                console.log(`   📊 ${key}: ${metrics[key]}`);
            }
        }

        // Check API status
        if (metrics.cemesApiStatus) {
            console.log('\n🔌 CEMES API Status:');
            Object.entries(metrics.cemesApiStatus).forEach(([key, status]) => {
                const statusIcon = status ? '✅' : '❌';
                console.log(`   ${statusIcon} ${key}: ${status}`);
            });
        }

        return {
            extractedMetrics,
            apiStatus: metrics.cemesApiStatus,
            fullMetrics: metrics
        };
    }

    crossReferenceData(collectionsAnalysis, disbursementsAnalysis, metricsAnalysis) {
        console.log('\n🔍 Cross-referencing data sources...');
        
        const discrepancies = [];

        if (collectionsAnalysis && metricsAnalysis) {
            // Compare collections total with dashboard metrics
            const collectionsTotal = collectionsAnalysis.totalAmount;
            const metricsCollections = this.parseAmount(metricsAnalysis.extractedMetrics.todaysCollections);
            
            if (metricsCollections > 0) {
                const discrepancy = Math.abs(collectionsTotal - metricsCollections);
                const discrepancyPercent = discrepancy / metricsCollections;
                
                console.log(`📊 Collections comparison:`);
                console.log(`   Raw endpoint: ${collectionsTotal.toLocaleString()} KES`);
                console.log(`   Dashboard metrics: ${metricsCollections.toLocaleString()} KES`);
                console.log(`   Discrepancy: ${discrepancy.toLocaleString()} KES (${(discrepancyPercent * 100).toFixed(2)}%)`);
                
                if (discrepancyPercent > 0.05) { // 5% threshold
                    discrepancies.push({
                        type: 'COLLECTIONS_MISMATCH',
                        severity: discrepancyPercent > 0.10 ? 'CRITICAL' : 'WARNING',
                        rawAmount: collectionsTotal,
                        metricsAmount: metricsCollections,
                        discrepancy,
                        discrepancyPercent
                    });
                }
            }
        }

        if (disbursementsAnalysis && metricsAnalysis) {
            // Compare disbursements total with dashboard metrics
            const disbursementsTotal = disbursementsAnalysis.totalAmount;
            const metricsDisbursements = this.parseAmount(metricsAnalysis.extractedMetrics.todaysDisbursements);
            
            if (metricsDisbursements > 0) {
                const discrepancy = Math.abs(disbursementsTotal - metricsDisbursements);
                const discrepancyPercent = discrepancy / metricsDisbursements;
                
                console.log(`📊 Disbursements comparison:`);
                console.log(`   Raw endpoint: ${disbursementsTotal.toLocaleString()} KES`);
                console.log(`   Dashboard metrics: ${metricsDisbursements.toLocaleString()} KES`);
                console.log(`   Discrepancy: ${discrepancy.toLocaleString()} KES (${(discrepancyPercent * 100).toFixed(2)}%)`);
                
                if (discrepancyPercent > 0.05) { // 5% threshold
                    discrepancies.push({
                        type: 'DISBURSEMENTS_MISMATCH',
                        severity: discrepancyPercent > 0.10 ? 'CRITICAL' : 'WARNING',
                        rawAmount: disbursementsTotal,
                        metricsAmount: metricsDisbursements,
                        discrepancy,
                        discrepancyPercent
                    });
                }
            }
        }

        return discrepancies;
    }

    parseAmount(amountStr) {
        if (typeof amountStr === 'number') return amountStr;
        if (typeof amountStr !== 'string') return 0;
        
        // Handle K, M notation
        const cleaned = amountStr.replace(/[,\s]/g, '');
        if (cleaned.includes('K')) {
            return parseFloat(cleaned.replace('K', '')) * 1000;
        }
        if (cleaned.includes('M')) {
            return parseFloat(cleaned.replace('M', '')) * 1000000;
        }
        
        return parseFloat(cleaned) || 0;
    }

    detectDataQualityIssues(collectionsAnalysis, disbursementsAnalysis) {
        console.log('\n🔍 Detecting data quality issues...');
        
        const issues = [];

        // Check for zero data
        if (collectionsAnalysis && collectionsAnalysis.totalTransactions === 0) {
            issues.push({
                type: 'ZERO_COLLECTIONS_DATA',
                severity: 'CRITICAL',
                description: 'No collections transactions found - potential data sync failure'
            });
        }

        if (disbursementsAnalysis && disbursementsAnalysis.totalTransactions === 0) {
            issues.push({
                type: 'ZERO_DISBURSEMENTS_DATA',
                severity: 'WARNING',
                description: 'No disbursements transactions found - may be normal for weekends/holidays'
            });
        }

        // Check for unusual patterns
        if (collectionsAnalysis && collectionsAnalysis.branchCount < 5) {
            issues.push({
                type: 'LOW_BRANCH_ACTIVITY',
                severity: 'WARNING',
                description: `Only ${collectionsAnalysis.branchCount} branches have collections - unusually low`
            });
        }

        // Check for outliers
        if (collectionsAnalysis && collectionsAnalysis.topBranches.length > 0) {
            const topBranch = collectionsAnalysis.topBranches[0];
            const avgBranchAmount = collectionsAnalysis.totalAmount / collectionsAnalysis.branchCount;
            
            if (topBranch.totalAmount > avgBranchAmount * 10) {
                issues.push({
                    type: 'EXTREME_OUTLIER_BRANCH',
                    severity: 'WARNING',
                    description: `Branch ${topBranch.branch} has ${topBranch.totalAmount.toLocaleString()} KES - 10x higher than average`,
                    branch: topBranch.branch,
                    amount: topBranch.totalAmount
                });
            }
        }

        console.log(`🚨 Data quality issues detected: ${issues.length}`);
        issues.forEach(issue => {
            const icon = issue.severity === 'CRITICAL' ? '🚨' : '⚠️';
            console.log(`${icon} ${issue.type}: ${issue.description}`);
        });

        return issues;
    }

    generateLiveAnalysisReport(collectionsAnalysis, disbursementsAnalysis, metricsAnalysis, discrepancies, dataQualityIssues) {
        const timestamp = new Date().toISOString();
        const filename = `live-endpoint-analysis-${timestamp.split('T')[0]}.html`;
        
        const html = `
<!DOCTYPE html>
<html>
<head>
    <meta charset="utf-8">
    <title>Live Endpoint Analysis Report</title>
    <style>
        body { font-family: system-ui, sans-serif; margin: 20px; background: #f5f5f5; }
        .container { max-width: 1000px; margin: 0 auto; }
        .header { background: linear-gradient(135deg, #28a745, #20c997); color: white; padding: 25px; border-radius: 12px; margin-bottom: 20px; }
        .summary-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 15px; margin: 20px 0; }
        .metric-card { background: white; padding: 20px; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.1); text-align: center; }
        .metric-value { font-size: 2em; font-weight: bold; color: #28a745; margin-bottom: 8px; }
        .metric-label { color: #666; font-size: 0.9em; }
        .section { background: white; padding: 20px; margin: 20px 0; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.1); }
        .alert { padding: 15px; margin: 15px 0; border-radius: 8px; }
        .alert-critical { background: #f8d7da; border: 2px solid #dc3545; color: #721c24; }
        .alert-warning { background: #fff3e0; border: 2px solid #ff9800; color: #8b4513; }
        .alert-success { background: #d4edda; border: 2px solid #28a745; color: #155724; }
        table { width: 100%; border-collapse: collapse; margin: 15px 0; }
        th, td { padding: 12px; text-align: left; border-bottom: 1px solid #eee; }
        th { background: #f8f9fa; font-weight: 600; }
        .branch-row:hover { background: #f8f9fa; }
        .amount { font-family: 'Courier New', monospace; text-align: right; }
        .status-icon { font-size: 1.2em; margin-right: 8px; }
        .endpoint-status { display: inline-block; padding: 4px 8px; border-radius: 12px; font-size: 0.8em; font-weight: bold; }
        .status-success { background: #d4edda; color: #155724; }
        .status-error { background: #f8d7da; color: #721c24; }
    </style>
</head>
<body>
    <div class="container">
        <div class="header">
            <h1>📡 Live Endpoint Analysis Report</h1>
            <p><strong>Dashboard URL:</strong> ${this.baseUrl}</p>
            <p><strong>Generated:</strong> ${timestamp}</p>
            <p><strong>Average Response Time:</strong> ${this.results.summary.avgResponseTime}ms</p>
        </div>

        <div class="summary-grid">
            <div class="metric-card">
                <div class="metric-value">${collectionsAnalysis ? collectionsAnalysis.totalTransactions : 0}</div>
                <div class="metric-label">Collections Transactions</div>
            </div>
            <div class="metric-card">
                <div class="metric-value">${disbursementsAnalysis ? disbursementsAnalysis.totalTransactions : 0}</div>
                <div class="metric-label">Disbursements Transactions</div>
            </div>
            <div class="metric-card">
                <div class="metric-value">${collectionsAnalysis ? collectionsAnalysis.branchCount : 0}</div>
                <div class="metric-label">Active Branches (Collections)</div>
            </div>
            <div class="metric-card">
                <div class="metric-value">${discrepancies.length}</div>
                <div class="metric-label">Discrepancies Found</div>
            </div>
        </div>

        <div class="section">
            <h2>🔌 Endpoint Status</h2>
            <table>
                <thead>
                    <tr><th>Endpoint</th><th>Status</th><th>Response Time</th><th>Data</th></tr>
                </thead>
                <tbody>
                    <tr>
                        <td>/api/cemes/collections-today</td>
                        <td><span class="endpoint-status ${this.results.rawData.collections?.success ? 'status-success' : 'status-error'}">
                            ${this.results.rawData.collections?.success ? 'SUCCESS' : 'FAILED'}
                        </span></td>
                        <td>${this.results.rawData.collections?.responseTime || 0}ms</td>
                        <td>${collectionsAnalysis ? `${collectionsAnalysis.totalTransactions} records` : 'No data'}</td>
                    </tr>
                    <tr>
                        <td>/api/cemes/disbursements-today</td>
                        <td><span class="endpoint-status ${this.results.rawData.disbursements?.success ? 'status-success' : 'status-error'}">
                            ${this.results.rawData.disbursements?.success ? 'SUCCESS' : 'FAILED'}
                        </span></td>
                        <td>${this.results.rawData.disbursements?.responseTime || 0}ms</td>
                        <td>${disbursementsAnalysis ? `${disbursementsAnalysis.totalTransactions} records` : 'No data'}</td>
                    </tr>
                    <tr>
                        <td>/api/dashboard/metrics</td>
                        <td><span class="endpoint-status ${this.results.rawData.metrics?.success ? 'status-success' : 'status-error'}">
                            ${this.results.rawData.metrics?.success ? 'SUCCESS' : 'FAILED'}
                        </span></td>
                        <td>${this.results.rawData.metrics?.responseTime || 0}ms</td>
                        <td>${metricsAnalysis ? 'Metrics available' : 'No data'}</td>
                    </tr>
                </tbody>
            </table>
        </div>

        ${discrepancies.length > 0 ? `
        <div class="alert alert-${discrepancies.some(d => d.severity === 'CRITICAL') ? 'critical' : 'warning'}">
            <h2>🚨 Data Discrepancies Detected</h2>
            ${discrepancies.map(disc => `
                <div style="margin: 10px 0; padding: 10px; background: rgba(255,255,255,0.5); border-radius: 4px;">
                    <strong>${disc.type.replace(/_/g, ' ')}:</strong> ${disc.severity}<br>
                    Raw Amount: ${disc.rawAmount.toLocaleString()} KES<br>
                    Metrics Amount: ${disc.metricsAmount.toLocaleString()} KES<br>
                    Discrepancy: ${disc.discrepancy.toLocaleString()} KES (${(disc.discrepancyPercent * 100).toFixed(2)}%)
                </div>
            `).join('')}
        </div>
        ` : `
        <div class="alert alert-success">
            <h2>✅ No Significant Discrepancies</h2>
            <p>Collections and disbursements data appears consistent between raw endpoints and dashboard metrics.</p>
        </div>
        `}

        ${dataQualityIssues.length > 0 ? `
        <div class="section">
            <h2>⚠️ Data Quality Issues</h2>
            ${dataQualityIssues.map(issue => `
                <div class="alert alert-${issue.severity.toLowerCase() === 'critical' ? 'critical' : 'warning'}">
                    <strong>${issue.type.replace(/_/g, ' ')}:</strong> ${issue.description}
                    ${issue.branch ? `<br><strong>Branch:</strong> ${issue.branch}` : ''}
                    ${issue.amount ? `<br><strong>Amount:</strong> ${issue.amount.toLocaleString()} KES` : ''}
                </div>
            `).join('')}
        </div>
        ` : ''}

        ${collectionsAnalysis ? `
        <div class="section">
            <h2>📊 Collections Analysis</h2>
            <p><strong>Total Amount:</strong> ${collectionsAnalysis.totalAmount.toLocaleString()} KES</p>
            <p><strong>Total Transactions:</strong> ${collectionsAnalysis.totalTransactions}</p>
            <p><strong>Active Branches:</strong> ${collectionsAnalysis.branchCount}</p>
            
            <h3>Top Branches by Collections</h3>
            <table>
                <thead>
                    <tr><th>Branch</th><th>Transactions</th><th>Amount (KES)</th><th>% of Total</th></tr>
                </thead>
                <tbody>
                    ${collectionsAnalysis.topBranches.map(branch => `
                        <tr class="branch-row">
                            <td>${branch.branch}</td>
                            <td>${branch.count}</td>
                            <td class="amount">${branch.totalAmount.toLocaleString()}</td>
                            <td>${((branch.totalAmount / collectionsAnalysis.totalAmount) * 100).toFixed(1)}%</td>
                        </tr>
                    `).join('')}
                </tbody>
            </table>
        </div>
        ` : ''}

        ${disbursementsAnalysis ? `
        <div class="section">
            <h2>💸 Disbursements Analysis</h2>
            <p><strong>Total Amount:</strong> ${disbursementsAnalysis.totalAmount.toLocaleString()} KES</p>
            <p><strong>Total Transactions:</strong> ${disbursementsAnalysis.totalTransactions}</p>
            <p><strong>Active Branches:</strong> ${disbursementsAnalysis.branchCount}</p>
            
            <h3>Top Branches by Disbursements</h3>
            <table>
                <thead>
                    <tr><th>Branch</th><th>Transactions</th><th>Amount (KES)</th><th>% of Total</th></tr>
                </thead>
                <tbody>
                    ${disbursementsAnalysis.topBranches.map(branch => `
                        <tr class="branch-row">
                            <td>${branch.branch}</td>
                            <td>${branch.count}</td>
                            <td class="amount">${branch.totalAmount.toLocaleString()}</td>
                            <td>${((branch.totalAmount / disbursementsAnalysis.totalAmount) * 100).toFixed(1)}%</td>
                        </tr>
                    `).join('')}
                </tbody>
            </table>
        </div>
        ` : ''}

        ${metricsAnalysis ? `
        <div class="section">
            <h2>📈 Dashboard Metrics</h2>
            <table>
                <thead>
                    <tr><th>Metric</th><th>Value</th></tr>
                </thead>
                <tbody>
                    ${Object.entries(metricsAnalysis.extractedMetrics).map(([key, value]) => `
                        <tr>
                            <td>${key.replace(/([A-Z])/g, ' $1').replace(/^./, str => str.toUpperCase())}</td>
                            <td class="amount">${value}</td>
                        </tr>
                    `).join('')}
                </tbody>
            </table>
            
            ${metricsAnalysis.apiStatus ? `
            <h3>🔌 CEMES API Status</h3>
            <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px;">
                ${Object.entries(metricsAnalysis.apiStatus).map(([key, status]) => `
                    <div style="padding: 10px; background: ${status ? '#d4edda' : '#f8d7da'}; border-radius: 4px; text-align: center;">
                        <div class="status-icon">${status ? '✅' : '❌'}</div>
                        <div>${key.replace(/([A-Z])/g, ' $1').toUpperCase()}</div>
                    </div>
                `).join('')}
            </div>
            ` : ''}
        </div>
        ` : ''}

        <div class="section">
            <h2>📋 Summary & Recommendations</h2>
            <div class="alert alert-${discrepancies.length > 0 || dataQualityIssues.some(i => i.severity === 'CRITICAL') ? 'warning' : 'success'}">
                <h3>Overall Assessment</h3>
                <p><strong>Total Issues:</strong> ${discrepancies.length + dataQualityIssues.length}</p>
                <p><strong>Critical Issues:</strong> ${[...discrepancies, ...dataQualityIssues].filter(i => i.severity === 'CRITICAL').length}</p>
                <p><strong>Data Sources:</strong> Live dashboard endpoints</p>
                <p><strong>Analysis Time:</strong> ${timestamp}</p>
            </div>
            
            <h3>🎯 Recommended Actions</h3>
            <ul>
                ${discrepancies.length > 0 ? '<li><strong>Investigate discrepancies</strong> between raw endpoints and dashboard metrics</li>' : ''}
                ${dataQualityIssues.some(i => i.severity === 'CRITICAL') ? '<li><strong>Address critical data quality issues</strong> immediately</li>' : ''}
                <li><strong>Monitor trends</strong> by running this analysis daily</li>
                <li><strong>Set up alerts</strong> for endpoint failures or large discrepancies</li>
                ${this.results.errors.length > 0 ? '<li><strong>Fix API connectivity issues</strong> for failed endpoints</li>' : ''}
            </ul>
        </div>

        <div style="margin-top: 30px; padding: 15px; background: #f8f9fa; border-radius: 8px; text-align: center; color: #666;">
            <p>Generated by Live Endpoint Analyzer v2.0 | Dashboard: ${this.baseUrl}</p>
        </div>
    </div>
</body>
</html>`;

        fs.writeFileSync(filename, html);
        console.log(`\n📄 Report generated: ${filename}`);
        return filename;
    }

    async run() {
        try {
            console.log('🚀 Starting Live Endpoint Analysis...');
            console.log('=' .repeat(60));
            
            // Fetch live data
            const responses = await this.fetchLiveData();
            
            // Analyze collections
            const collectionsAnalysis = this.analyzeCollectionsData(responses['collections-today']);
            
            // Analyze disbursements
            const disbursementsAnalysis = this.analyzeDisbursementsData(responses['disbursements-today']);
            
            // Analyze dashboard metrics
            const metricsAnalysis = this.analyzeDashboardMetrics(responses['metrics']);
            
            // Cross-reference for discrepancies
            const discrepancies = this.crossReferenceData(collectionsAnalysis, disbursementsAnalysis, metricsAnalysis);
            
            // Detect data quality issues
            const dataQualityIssues = this.detectDataQualityIssues(collectionsAnalysis, disbursementsAnalysis);
            
            // Update summary
            this.results.summary.collectionsDiscrepancies = discrepancies.filter(d => d.type.includes('COLLECTIONS')).length;
            this.results.summary.disbursementsDiscrepancies = discrepancies.filter(d => d.type.includes('DISBURSEMENTS')).length;
            this.results.summary.criticalIssues = [...discrepancies, ...dataQualityIssues].filter(i => i.severity === 'CRITICAL').length;
            
            // Generate report
            const reportFile = this.generateLiveAnalysisReport(
                collectionsAnalysis, 
                disbursementsAnalysis, 
                metricsAnalysis, 
                discrepancies, 
                dataQualityIssues
            );
            
            console.log('\n' + '=' .repeat(60));
            console.log('✅ Live Endpoint Analysis Complete!');
            console.log(`📊 Collections: ${collectionsAnalysis ? collectionsAnalysis.totalTransactions : 0} transactions`);
            console.log(`💸 Disbursements: ${disbursementsAnalysis ? disbursementsAnalysis.totalTransactions : 0} transactions`);
            console.log(`🚨 Discrepancies: ${discrepancies.length}`);
            console.log(`⚠️  Quality Issues: ${dataQualityIssues.length}`);
            console.log(`📄 Report: ${reportFile}`);
            console.log('=' .repeat(60));
            
            return {
                collectionsAnalysis,
                disbursementsAnalysis,
                metricsAnalysis,
                discrepancies,
                dataQualityIssues,
                reportFile,
                summary: this.results.summary
            };
            
        } catch (error) {
            console.error('❌ Live endpoint analysis failed:', error);
            throw error;
        }
    }
}

// CLI execution
if (require.main === module) {
    const analyzer = new LiveEndpointAnalyzer();
    analyzer.run().catch(console.error);
}

module.exports = LiveEndpointAnalyzer;
