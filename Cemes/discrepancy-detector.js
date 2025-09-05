#!/usr/bin/env node

/**
 * ADVANCED DISCREPANCY DETECTOR v2.0
 * 
 * Specialized script for detecting, quantifying and categorizing data discrepancies
 * with real-time comparison and anomaly detection capabilities.
 */

const https = require('https');
const http = require('http');
const fs = require('fs');

class DiscrepancyDetector {
    constructor(config = {}) {
        this.baseUrl = config.baseUrl || 'https://cemes-dashboard.pages.dev';
        this.cemesApiUrl = config.cemesApiUrl || 'https://api.cemesportal.co';
        
        // Detection configuration
        this.config = {
            toleranceThreshold: 0.01, // 1%
            warningThreshold: 0.05,   // 5% 
            criticalThreshold: 0.10,  // 10%
            zeroDataThreshold: 0.90,  // 90%
            sampleSize: 1000,         // Max transactions to analyze per branch/day
            confidenceLevel: 0.95     // Statistical confidence level
        };
        
        // Anomaly patterns database
        this.anomalyPatterns = {
            COMPLETE_DATA_LOSS: {
                pattern: (internal, external) => internal.length === 0 && external.length > 0,
                severity: 'CRITICAL',
                description: 'Internal system has no data while external source contains transactions'
            },
            MASSIVE_UNDERCOUNT: {
                pattern: (internal, external) => internal.length > 0 && internal.length < (external.length * 0.1),
                severity: 'CRITICAL', 
                description: 'Internal count is less than 10% of external count'
            },
            DUPLICATE_TRANSACTIONS: {
                pattern: (internal) => this.hasDuplicateTransactions(internal),
                severity: 'HIGH',
                description: 'Duplicate transaction IDs detected in internal data'
            },
            TIMESTAMP_CORRUPTION: {
                pattern: (internal) => this.hasTimestampIssues(internal),
                severity: 'MEDIUM',
                description: 'Inconsistent or invalid timestamp formats detected'
            },
            AMOUNT_FORMATTING_ERROR: {
                pattern: (internal, external) => this.hasAmountFormattingIssues(internal, external),
                severity: 'HIGH',
                description: 'Significant amount formatting or calculation errors detected'
            }
        };
        
        this.results = {
            detectedAnomalies: [],
            branchAnalysis: {},
            statisticalSummary: {},
            comparisonMatrix: {},
            confidenceScores: {}
        };
        
        this.sessionCookie = null;
    }

    async makeRequest(url, options = {}) {
        return new Promise((resolve, reject) => {
            const protocol = url.startsWith('https') ? https : http;
            
            const reqOptions = {
                headers: {
                    'User-Agent': 'DiscrepancyDetector/2.0',
                    'Accept': 'application/json',
                    ...options.headers
                },
                timeout: 30000,
                ...options
            };

            if (this.sessionCookie && url.includes('cemesportal.co')) {
                reqOptions.headers['Cookie'] = this.sessionCookie;
            }
            
            const req = protocol.get(url, reqOptions, (res) => {
                let data = '';
                res.on('data', chunk => data += chunk);
                res.on('end', () => {
                    try {
                        const parsed = data.trim() ? JSON.parse(data) : {};
                        resolve({
                            success: true,
                            data: parsed,
                            statusCode: res.statusCode,
                            headers: res.headers
                        });
                    } catch (e) {
                        resolve({
                            success: false,
                            error: 'Invalid JSON response',
                            raw: data,
                            statusCode: res.statusCode
                        });
                    }
                });
            });
            
            req.on('error', (err) => resolve({
                success: false,
                error: err.message,
                type: 'network_error'
            }));
            
            req.on('timeout', () => resolve({
                success: false,
                error: 'Request timeout',
                type: 'timeout'
            }));
            
            req.end();
        });
    }

    hasDuplicateTransactions(transactions) {
        if (!Array.isArray(transactions) || transactions.length === 0) return false;
        
        const seen = new Set();
        for (const transaction of transactions) {
            const id = `${transaction.entityUnit}_${transaction.transAmount}_${transaction.transTime}`;
            if (seen.has(id)) return true;
            seen.add(id);
        }
        return false;
    }

    hasTimestampIssues(transactions) {
        if (!Array.isArray(transactions) || transactions.length === 0) return false;
        
        const invalidTimestamps = transactions.filter(t => {
            if (!t.transTime) return true;
            const date = new Date(t.transTime);
            return isNaN(date.getTime()) || date.getFullYear() < 2020 || date.getFullYear() > 2030;
        });
        
        return invalidTimestamps.length > (transactions.length * 0.1); // >10% invalid
    }

    hasAmountFormattingIssues(internal, external) {
        if (!Array.isArray(internal) || !Array.isArray(external)) return false;
        
        const internalTotal = internal.reduce((sum, t) => sum + (parseFloat(t.transAmount) || 0), 0);
        const externalTotal = external.reduce((sum, t) => sum + (parseFloat(t.transAmount) || 0), 0);
        
        if (internalTotal === 0 && externalTotal === 0) return false;
        
        // Check for order-of-magnitude differences (suggesting formatting issues)
        const ratio = internalTotal / externalTotal;
        return ratio < 0.01 || ratio > 100; // 100x difference suggests formatting issue
    }

    async detectDiscrepancies(date, branchFilter = null) {
        console.log(`🔍 Detecting discrepancies for ${date}${branchFilter ? ` (branch: ${branchFilter})` : ''}`);
        
        const detectionResults = {
            date,
            branchFilter,
            summary: {
                totalBranchesAnalyzed: 0,
                anomaliesDetected: 0,
                criticalAnomalies: 0,
                avgDiscrepancyPercent: 0
            },
            branchResults: {},
            detectedAnomalies: []
        };

        try {
            // Fetch collections data
            const collectionsAnalysis = await this.analyzeCollectionsDiscrepancies(date, branchFilter);
            
            // Fetch disbursements data  
            const disbursementsAnalysis = await this.analyzeDisbursementsDiscrepancies(date, branchFilter);
            
            // Combine results
            detectionResults.collections = collectionsAnalysis;
            detectionResults.disbursements = disbursementsAnalysis;
            
            // Detect cross-cutting anomalies
            const crossCuttingAnomalies = this.detectCrossCuttingAnomalies(collectionsAnalysis, disbursementsAnalysis);
            detectionResults.detectedAnomalies.push(...crossCuttingAnomalies);
            
            // Update summary
            detectionResults.summary.totalBranchesAnalyzed = 
                Math.max(collectionsAnalysis.branchesAnalyzed || 0, disbursementsAnalysis.branchesAnalyzed || 0);
            
            detectionResults.summary.anomaliesDetected = detectionResults.detectedAnomalies.length;
            detectionResults.summary.criticalAnomalies = 
                detectionResults.detectedAnomalies.filter(a => a.severity === 'CRITICAL').length;
            
        } catch (error) {
            console.error(`❌ Error detecting discrepancies: ${error.message}`);
            detectionResults.error = error.message;
        }
        
        return detectionResults;
    }

    async analyzeCollectionsDiscrepancies(date, branchFilter) {
        console.log(`📊 Analyzing collections discrepancies for ${date}`);
        
        const analysis = {
            dataType: 'collections',
            date,
            branchesAnalyzed: 0,
            totalDiscrepancy: 0,
            branchResults: {},
            anomalies: []
        };
        
        try {
            // Fetch internal collections data
            const internalUrl = `${this.baseUrl}/api/cemes/collections-today?date=${date}${branchFilter ? `&branch=${branchFilter}` : ''}`;
            const internalResponse = await this.makeRequest(internalUrl);
            
            // Fetch external collections data (from actual CEMES API)
            const externalUrl = `${this.cemesApiUrl}/collections-today?date=${date}${branchFilter ? `&entityUnit=${branchFilter}` : ''}`;
            const externalResponse = await this.makeRequest(externalUrl);
            
            if (!internalResponse.success) {
                analysis.error = `Failed to fetch internal data: ${internalResponse.error}`;
                return analysis;
            }
            
            if (!externalResponse.success) {
                console.warn(`⚠️  External API not available: ${externalResponse.error}`);
                // Continue with internal data only analysis
                analysis.warning = 'External API not available - using internal comparison only';
            }
            
            const internalData = internalResponse.data || [];
            const externalData = externalResponse.success ? (externalResponse.data || []) : [];
            
            // Group by branch/entity unit
            const internalByBranch = this.groupByBranch(internalData);
            const externalByBranch = this.groupByBranch(externalData);
            
            const allBranches = new Set([...Object.keys(internalByBranch), ...Object.keys(externalByBranch)]);
            
            for (const branch of allBranches) {
                const branchInternal = internalByBranch[branch] || [];
                const branchExternal = externalByBranch[branch] || [];
                
                const branchAnalysis = await this.analyzeBranchDiscrepancy(
                    branch, 
                    branchInternal, 
                    branchExternal, 
                    'collections',
                    date
                );
                
                analysis.branchResults[branch] = branchAnalysis;
                analysis.branchesAnalyzed++;
                
                if (branchAnalysis.anomalies && branchAnalysis.anomalies.length > 0) {
                    analysis.anomalies.push(...branchAnalysis.anomalies);
                }
                
                analysis.totalDiscrepancy += Math.abs(branchAnalysis.discrepancyAmount || 0);
            }
            
        } catch (error) {
            analysis.error = `Analysis failed: ${error.message}`;
            console.error(`❌ Collections analysis error: ${error.message}`);
        }
        
        return analysis;
    }

    async analyzeDisbursementsDiscrepancies(date, branchFilter) {
        console.log(`💰 Analyzing disbursements discrepancies for ${date}`);
        
        const analysis = {
            dataType: 'disbursements',
            date,
            branchesAnalyzed: 0,
            totalDiscrepancy: 0,
            branchResults: {},
            anomalies: []
        };
        
        try {
            // Fetch internal disbursements data
            const internalUrl = `${this.baseUrl}/api/cemes/disbursements-today?date=${date}${branchFilter ? `&branch=${branchFilter}` : ''}`;
            const internalResponse = await this.makeRequest(internalUrl);
            
            // Fetch external disbursements data
            const externalUrl = `${this.cemesApiUrl}/disbursements-today?date=${date}${branchFilter ? `&entityUnit=${branchFilter}` : ''}`;
            const externalResponse = await this.makeRequest(externalUrl);
            
            if (!internalResponse.success) {
                analysis.error = `Failed to fetch internal data: ${internalResponse.error}`;
                return analysis;
            }
            
            const internalData = internalResponse.data || [];
            const externalData = externalResponse.success ? (externalResponse.data || []) : [];
            
            // Group by branch/entity unit
            const internalByBranch = this.groupByBranch(internalData, 'entityUnit');
            const externalByBranch = this.groupByBranch(externalData, 'entityUnit');
            
            const allBranches = new Set([...Object.keys(internalByBranch), ...Object.keys(externalByBranch)]);
            
            for (const branch of allBranches) {
                const branchInternal = internalByBranch[branch] || [];
                const branchExternal = externalByBranch[branch] || [];
                
                const branchAnalysis = await this.analyzeBranchDiscrepancy(
                    branch, 
                    branchInternal, 
                    branchExternal, 
                    'disbursements',
                    date
                );
                
                analysis.branchResults[branch] = branchAnalysis;
                analysis.branchesAnalyzed++;
                
                if (branchAnalysis.anomalies && branchAnalysis.anomalies.length > 0) {
                    analysis.anomalies.push(...branchAnalysis.anomalies);
                }
                
                analysis.totalDiscrepancy += Math.abs(branchAnalysis.discrepancyAmount || 0);
            }
            
        } catch (error) {
            analysis.error = `Analysis failed: ${error.message}`;
            console.error(`❌ Disbursements analysis error: ${error.message}`);
        }
        
        return analysis;
    }

    groupByBranch(transactions, branchField = 'entityUnit') {
        const grouped = {};
        
        if (!Array.isArray(transactions)) return grouped;
        
        for (const transaction of transactions) {
            const branchId = transaction[branchField] || 'UNKNOWN';
            if (!grouped[branchId]) {
                grouped[branchId] = [];
            }
            grouped[branchId].push(transaction);
        }
        
        return grouped;
    }

    async analyzeBranchDiscrepancy(branch, internalData, externalData, dataType, date) {
        const analysis = {
            branch,
            dataType,
            date,
            internalCount: internalData.length,
            externalCount: externalData.length,
            internalTotal: 0,
            externalTotal: 0,
            discrepancyAmount: 0,
            discrepancyPercent: 0,
            severity: 'LOW',
            anomalies: [],
            statisticalMetrics: {},
            confidenceScore: 0
        };
        
        try {
            // Calculate totals
            const amountField = dataType === 'collections' ? 'transAmount' : 'disbursedAmount';
            
            analysis.internalTotal = internalData.reduce((sum, item) => 
                sum + (parseFloat(item[amountField]) || 0), 0
            );
            
            analysis.externalTotal = externalData.reduce((sum, item) => 
                sum + (parseFloat(item[amountField]) || 0), 0
            );
            
            // Calculate discrepancy
            analysis.discrepancyAmount = analysis.internalTotal - analysis.externalTotal;
            
            if (analysis.externalTotal > 0) {
                analysis.discrepancyPercent = Math.abs(analysis.discrepancyAmount) / analysis.externalTotal;
            } else if (analysis.internalTotal > 0) {
                analysis.discrepancyPercent = 1; // 100% discrepancy if external is 0 but internal has data
            }
            
            // Determine severity
            analysis.severity = this.calculateSeverity(analysis.discrepancyPercent);
            
            // Detect anomalies using pattern matching
            analysis.anomalies = this.detectAnomaliesInBranchData(internalData, externalData, branch, dataType, date);
            
            // Calculate statistical metrics
            analysis.statisticalMetrics = this.calculateStatisticalMetrics(internalData, externalData, amountField);
            
            // Calculate confidence score
            analysis.confidenceScore = this.calculateConfidenceScore(analysis);
            
        } catch (error) {
            analysis.error = `Branch analysis failed: ${error.message}`;
        }
        
        return analysis;
    }

    calculateSeverity(discrepancyPercent) {
        if (discrepancyPercent >= this.config.criticalThreshold) return 'CRITICAL';
        if (discrepancyPercent >= this.config.warningThreshold) return 'HIGH';
        if (discrepancyPercent >= this.config.toleranceThreshold) return 'MEDIUM';
        return 'LOW';
    }

    detectAnomaliesInBranchData(internalData, externalData, branch, dataType, date) {
        const anomalies = [];
        
        // Check each anomaly pattern
        for (const [patternName, pattern] of Object.entries(this.anomalyPatterns)) {
            try {
                if (pattern.pattern(internalData, externalData)) {
                    anomalies.push({
                        type: patternName,
                        severity: pattern.severity,
                        description: pattern.description,
                        branch,
                        dataType,
                        date,
                        evidence: {
                            internalCount: internalData.length,
                            externalCount: externalData.length,
                            internalSample: internalData.slice(0, 3), // First 3 for evidence
                            externalSample: externalData.slice(0, 3)
                        },
                        detectedAt: new Date().toISOString()
                    });
                }
            } catch (error) {
                console.warn(`⚠️  Error checking pattern ${patternName}: ${error.message}`);
            }
        }
        
        return anomalies;
    }

    calculateStatisticalMetrics(internalData, externalData, amountField) {
        const metrics = {
            internal: this.calculateDatasetMetrics(internalData, amountField),
            external: this.calculateDatasetMetrics(externalData, amountField),
            comparison: {}
        };
        
        // Add comparison metrics
        if (metrics.internal.mean > 0 && metrics.external.mean > 0) {
            metrics.comparison.meanRatio = metrics.internal.mean / metrics.external.mean;
        }
        
        if (metrics.internal.stdDev > 0 && metrics.external.stdDev > 0) {
            metrics.comparison.variabilityRatio = metrics.internal.stdDev / metrics.external.stdDev;
        }
        
        return metrics;
    }

    calculateDatasetMetrics(dataset, amountField) {
        if (!Array.isArray(dataset) || dataset.length === 0) {
            return { count: 0, sum: 0, mean: 0, median: 0, stdDev: 0, min: 0, max: 0 };
        }
        
        const amounts = dataset.map(item => parseFloat(item[amountField]) || 0).filter(amt => amt > 0);
        
        if (amounts.length === 0) {
            return { count: 0, sum: 0, mean: 0, median: 0, stdDev: 0, min: 0, max: 0 };
        }
        
        const sum = amounts.reduce((a, b) => a + b, 0);
        const mean = sum / amounts.length;
        
        amounts.sort((a, b) => a - b);
        const median = amounts.length % 2 === 0 
            ? (amounts[amounts.length / 2 - 1] + amounts[amounts.length / 2]) / 2
            : amounts[Math.floor(amounts.length / 2)];
        
        const variance = amounts.reduce((sum, amt) => sum + Math.pow(amt - mean, 2), 0) / amounts.length;
        const stdDev = Math.sqrt(variance);
        
        return {
            count: amounts.length,
            sum,
            mean,
            median,
            stdDev,
            min: amounts[0],
            max: amounts[amounts.length - 1]
        };
    }

    calculateConfidenceScore(analysis) {
        let score = 0;
        
        // Base confidence from sample size
        const totalSampleSize = analysis.internalCount + analysis.externalCount;
        if (totalSampleSize >= 100) score += 0.4;
        else if (totalSampleSize >= 50) score += 0.3;
        else if (totalSampleSize >= 10) score += 0.2;
        else score += 0.1;
        
        // Confidence from consistency
        if (analysis.severity === 'LOW') score += 0.3;
        else if (analysis.severity === 'MEDIUM') score += 0.2;
        else if (analysis.severity === 'HIGH') score += 0.1;
        
        // Penalty for anomalies
        if (analysis.anomalies && analysis.anomalies.length > 0) {
            score -= analysis.anomalies.length * 0.1;
        }
        
        // Confidence from statistical consistency
        if (analysis.statisticalMetrics && analysis.statisticalMetrics.comparison) {
            const comparison = analysis.statisticalMetrics.comparison;
            if (comparison.meanRatio && comparison.meanRatio >= 0.8 && comparison.meanRatio <= 1.2) {
                score += 0.2;
            }
        }
        
        return Math.max(0, Math.min(1, score));
    }

    detectCrossCuttingAnomalies(collectionsAnalysis, disbursementsAnalysis) {
        const anomalies = [];
        
        // Check for system-wide issues
        const totalCollectionBranches = Object.keys(collectionsAnalysis.branchResults || {}).length;
        const totalDisbursementBranches = Object.keys(disbursementsAnalysis.branchResults || {}).length;
        
        const criticalCollectionBranches = Object.values(collectionsAnalysis.branchResults || {})
            .filter(result => result.severity === 'CRITICAL').length;
        
        const criticalDisbursementBranches = Object.values(disbursementsAnalysis.branchResults || {})
            .filter(result => result.severity === 'CRITICAL').length;
        
        // Systematic failure detection
        if (criticalCollectionBranches > totalCollectionBranches * 0.3 && 
            criticalDisbursementBranches > totalDisbursementBranches * 0.3) {
            anomalies.push({
                type: 'SYSTEMATIC_DATA_FAILURE',
                severity: 'CRITICAL',
                description: 'More than 30% of branches have critical issues in both collections and disbursements',
                evidence: {
                    criticalCollectionBranches,
                    totalCollectionBranches,
                    criticalDisbursementBranches, 
                    totalDisbursementBranches
                },
                detectedAt: new Date().toISOString()
            });
        }
        
        return anomalies;
    }

    async generateDiscrepancyReport(detectionResults) {
        const timestamp = new Date().toISOString();
        const filename = `discrepancy-report-${detectionResults.date}.html`;
        
        const html = `
<!DOCTYPE html>
<html>
<head>
    <meta charset="utf-8">
    <title>Data Discrepancy Detection Report</title>
    <style>
        body { font-family: system-ui, sans-serif; margin: 20px; background: #f5f5f5; }
        .container { max-width: 1200px; margin: 0 auto; }
        .header { background: linear-gradient(135deg, #dc3545, #c82333); color: white; padding: 20px; border-radius: 8px; margin-bottom: 20px; }
        .alert { padding: 15px; margin: 15px 0; border-radius: 8px; }
        .alert-critical { background: #f8d7da; border: 2px solid #dc3545; color: #721c24; }
        .alert-high { background: #fff3e0; border: 2px solid #ff9800; color: #8b4513; }
        .alert-medium { background: #e1f5fe; border: 2px solid #2196f3; color: #0d47a1; }
        .metrics-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 15px; margin: 20px 0; }
        .metric-card { background: white; padding: 15px; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.1); }
        .metric-value { font-size: 1.8em; font-weight: bold; }
        .metric-label { color: #666; font-size: 0.9em; margin-top: 5px; }
        .severity-critical { color: #dc3545; }
        .severity-high { color: #ff9800; }
        .severity-medium { color: #2196f3; }
        .severity-low { color: #4caf50; }
        table { width: 100%; border-collapse: collapse; margin: 20px 0; background: white; }
        th, td { padding: 12px; text-align: left; border-bottom: 1px solid #eee; }
        th { background: #f8f9fa; font-weight: 600; }
        .anomaly-item { background: white; margin: 10px 0; padding: 15px; border-radius: 8px; border-left: 4px solid #dc3545; }
        .confidence-bar { width: 100%; background: #eee; height: 8px; border-radius: 4px; overflow: hidden; }
        .confidence-fill { height: 100%; transition: width 0.3s ease; }
        .confidence-high { background: #4caf50; }
        .confidence-medium { background: #ff9800; }
        .confidence-low { background: #dc3545; }
    </style>
</head>
<body>
    <div class="container">
        <div class="header">
            <h1>🔍 Data Discrepancy Detection Report</h1>
            <p><strong>Date Analyzed:</strong> ${detectionResults.date}</p>
            <p><strong>Generated:</strong> ${timestamp}</p>
            <p><strong>Branches Analyzed:</strong> ${detectionResults.summary.totalBranchesAnalyzed}</p>
        </div>

        <div class="alert alert-${detectionResults.summary.criticalAnomalies > 0 ? 'critical' : detectionResults.summary.anomaliesDetected > 0 ? 'high' : 'medium'}">
            <h2>🚨 Detection Summary</h2>
            <p><strong>Total Anomalies Detected:</strong> ${detectionResults.summary.anomaliesDetected}</p>
            <p><strong>Critical Anomalies:</strong> ${detectionResults.summary.criticalAnomalies}</p>
            <p><strong>Average Discrepancy:</strong> ${(detectionResults.summary.avgDiscrepancyPercent * 100).toFixed(2)}%</p>
        </div>

        <div class="metrics-grid">
            <div class="metric-card">
                <div class="metric-value severity-critical">${detectionResults.summary.criticalAnomalies}</div>
                <div class="metric-label">Critical Issues</div>
            </div>
            <div class="metric-card">
                <div class="metric-value">${detectionResults.collections?.branchesAnalyzed || 0}</div>
                <div class="metric-label">Branches (Collections)</div>
            </div>
            <div class="metric-card">
                <div class="metric-value">${detectionResults.disbursements?.branchesAnalyzed || 0}</div>
                <div class="metric-label">Branches (Disbursements)</div>
            </div>
            <div class="metric-card">
                <div class="metric-value">${((detectionResults.collections?.totalDiscrepancy || 0) + (detectionResults.disbursements?.totalDiscrepancy || 0)).toLocaleString()}</div>
                <div class="metric-label">Total Discrepancy (KES)</div>
            </div>
        </div>

        <h2>🔥 Detected Anomalies</h2>
        ${detectionResults.detectedAnomalies.map(anomaly => `
            <div class="anomaly-item">
                <h3 class="severity-${anomaly.severity.toLowerCase()}">${anomaly.type.replace(/_/g, ' ')}</h3>
                <p><strong>Severity:</strong> ${anomaly.severity}</p>
                <p><strong>Description:</strong> ${anomaly.description}</p>
                <p><strong>Branch:</strong> ${anomaly.branch}</p>
                <p><strong>Data Type:</strong> ${anomaly.dataType}</p>
                ${anomaly.evidence ? `
                    <details>
                        <summary>Evidence</summary>
                        <pre>${JSON.stringify(anomaly.evidence, null, 2)}</pre>
                    </details>
                ` : ''}
            </div>
        `).join('')}

        <h2>📊 Collections Analysis</h2>
        ${this.generateBranchResultsTable(detectionResults.collections?.branchResults || {}, 'Collections')}

        <h2>💰 Disbursements Analysis</h2>
        ${this.generateBranchResultsTable(detectionResults.disbursements?.branchResults || {}, 'Disbursements')}

        <div style="margin-top: 40px; padding: 20px; background: white; border-radius: 8px;">
            <h2>📈 Statistical Summary</h2>
            <p>This report used advanced anomaly detection patterns to identify data integrity issues.</p>
            <p><strong>Confidence Level:</strong> ${(this.config.confidenceLevel * 100).toFixed(0)}%</p>
            <p><strong>Analysis Timestamp:</strong> ${timestamp}</p>
        </div>
    </div>
</body>
</html>`;

        fs.writeFileSync(filename, html);
        console.log(`📄 Discrepancy report saved: ${filename}`);
        return filename;
    }

    generateBranchResultsTable(branchResults, dataType) {
        const branches = Object.keys(branchResults);
        if (branches.length === 0) {
            return `<p>No ${dataType.toLowerCase()} data available for analysis.</p>`;
        }

        return `
        <table>
            <thead>
                <tr>
                    <th>Branch</th>
                    <th>Internal Count</th>
                    <th>External Count</th>
                    <th>Internal Total (KES)</th>
                    <th>External Total (KES)</th>
                    <th>Discrepancy %</th>
                    <th>Severity</th>
                    <th>Confidence</th>
                    <th>Anomalies</th>
                </tr>
            </thead>
            <tbody>
                ${branches.map(branch => {
                    const result = branchResults[branch];
                    const confidenceClass = result.confidenceScore > 0.7 ? 'high' : result.confidenceScore > 0.4 ? 'medium' : 'low';
                    return `
                    <tr>
                        <td>${branch}</td>
                        <td>${result.internalCount}</td>
                        <td>${result.externalCount}</td>
                        <td>${result.internalTotal.toLocaleString()}</td>
                        <td>${result.externalTotal.toLocaleString()}</td>
                        <td>${(result.discrepancyPercent * 100).toFixed(2)}%</td>
                        <td class="severity-${result.severity.toLowerCase()}">${result.severity}</td>
                        <td>
                            <div class="confidence-bar">
                                <div class="confidence-fill confidence-${confidenceClass}" style="width: ${result.confidenceScore * 100}%"></div>
                            </div>
                            ${(result.confidenceScore * 100).toFixed(0)}%
                        </td>
                        <td>${result.anomalies ? result.anomalies.length : 0}</td>
                    </tr>
                    `;
                }).join('')}
            </tbody>
        </table>
        `;
    }

    async run(date, branchFilter = null) {
        try {
            console.log('🔍 Starting Advanced Discrepancy Detection...');
            console.log('=' .repeat(60));
            
            const results = await this.detectDiscrepancies(date, branchFilter);
            
            // Generate report
            const reportFile = await this.generateDiscrepancyReport(results);
            
            console.log('\n' + '=' .repeat(60));
            console.log('✅ Discrepancy Detection Complete!');
            console.log(`📊 Anomalies Detected: ${results.summary.anomaliesDetected}`);
            console.log(`🚨 Critical Issues: ${results.summary.criticalAnomalies}`);
            console.log(`📄 Report saved: ${reportFile}`);
            console.log('=' .repeat(60));
            
            return results;
            
        } catch (error) {
            console.error('❌ Discrepancy detection failed:', error);
            throw error;
        }
    }
}

// CLI execution
if (require.main === module) {
    const date = process.argv[2] || new Date().toISOString().split('T')[0];
    const branch = process.argv[3] || null;
    
    const detector = new DiscrepancyDetector({
        baseUrl: process.env.DASHBOARD_URL || 'https://cemes-dashboard.pages.dev'
    });
    
    detector.run(date, branch).catch(console.error);
}

module.exports = DiscrepancyDetector;
