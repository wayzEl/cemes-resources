#!/usr/bin/env node

/**
 * ADVANCED DATA INTEGRITY ANALYZER v2.0
 * 
 * Entirely new approach to analyze discrepancies between internal and external data sources
 * with comprehensive root cause analysis and pattern detection.
 */

const https = require('https');
const http = require('http');
const fs = require('fs');

class AdvancedDataIntegrityAnalyzer {
    constructor(config = {}) {
        this.baseUrl = config.baseUrl || 'https://cemes-dashboard.pages.dev';
        this.cemesApiUrl = config.cemesApiUrl || 'https://api.cemesportal.co';
        
        // Analysis configuration
        this.analysisConfig = {
            dateRange: {
                startDate: config.startDate || '2025-07-27',
                endDate: config.endDate || '2025-08-13'
            },
            branches: [], // Will be populated from API
            toleranceThreshold: 0.01, // 1% tolerance
            criticalThreshold: 0.10, // 10% critical threshold
            zeroDataThreshold: 0.90 // 90% zero data threshold
        };
        
        // Results storage
        this.results = {
            summary: {
                totalBranches: 0,
                totalDaysAnalyzed: 0,
                criticalDiscrepancies: 0,
                zeroDataInstances: 0,
                systematicIssues: 0
            },
            discrepancies: [],
            patterns: {
                timeBasedPatterns: {},
                branchBasedPatterns: {},
                dataTypePatterns: {}
            },
            rootCauses: [],
            recommendations: []
        };
        
        // CEMES login credentials (from environment)
        this.cemesAuth = {
            username: process.env.CEMES_USERNAME || '',
            password: process.env.CEMES_PASSWORD || ''
        };
        
        this.sessionCookie = null;
    }

    async makeRequest(url, options = {}) {
        return new Promise((resolve, reject) => {
            const protocol = url.startsWith('https') ? https : http;
            
            const reqOptions = {
                headers: {
                    'User-Agent': 'DataIntegrityAnalyzer/2.0',
                    'Accept': 'application/json',
                    ...options.headers
                },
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
                        if (data.trim()) {
                            resolve(JSON.parse(data));
                        } else {
                            resolve({});
                        }
                    } catch (e) {
                        resolve({ error: 'Invalid JSON response', raw: data });
                    }
                });
            });
            
            req.on('error', reject);
            req.setTimeout(30000, () => reject(new Error('Request timeout')));
        });
    }

    async loginToCemes() {
        console.log('🔐 Authenticating with CEMES API...');
        
        const loginData = new URLSearchParams({
            username: this.cemesAuth.username,
            password: this.cemesAuth.password
        });

        return new Promise((resolve, reject) => {
            const req = https.request('https://api.cemesportal.co/login', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/x-www-form-urlencoded',
                    'Content-Length': loginData.toString().length
                }
            }, (res) => {
                const cookies = res.headers['set-cookie'];
                if (cookies) {
                    this.sessionCookie = cookies.map(cookie => cookie.split(';')[0]).join('; ');
                    console.log('✅ CEMES authentication successful');
                    resolve(true);
                } else {
                    reject(new Error('No session cookie received'));
                }
            });

            req.on('error', reject);
            req.write(loginData.toString());
            req.end();
        });
    }

    async fetchInternalData(endpoint) {
        console.log(`📊 Fetching internal data from ${endpoint}`);
        try {
            const data = await this.makeRequest(`${this.baseUrl}${endpoint}`);
            return { success: true, data };
        } catch (error) {
            console.error(`❌ Error fetching internal data: ${error.message}`);
            return { success: false, error: error.message };
        }
    }

    async fetchExternalData(endpoint) {
        console.log(`🌐 Fetching external data from CEMES: ${endpoint}`);
        try {
            const data = await this.makeRequest(`${this.cemesApiUrl}${endpoint}`);
            return { success: true, data };
        } catch (error) {
            console.error(`❌ Error fetching external data: ${error.message}`);
            return { success: false, error: error.message };
        }
    }

    async getBranchList() {
        console.log('🏢 Fetching branch list...');
        const response = await this.fetchInternalData('/api/branches/cemes-branches');
        
        if (response.success && Array.isArray(response.data)) {
            this.analysisConfig.branches = response.data;
            console.log(`✅ Found ${response.data.length} branches`);
            return response.data;
        }
        
        // Fallback: Common branch entity units
        const fallbackBranches = [
            { entityUnit: 52, name: 'NAIROBI' },
            { entityUnit: 119, name: 'MOMBASA' },
            { entityUnit: 154, name: 'KISUMU' },
            { entityUnit: 168, name: 'NAKURU' }
        ];
        
        console.log('⚠️  Using fallback branch list');
        this.analysisConfig.branches = fallbackBranches;
        return fallbackBranches;
    }

    async analyzeCollectionsDiscrepancy(date) {
        console.log(`🔍 Analyzing collections for ${date}`);
        
        const results = {
            date,
            branches: {},
            summary: {
                totalDiscrepancies: 0,
                avgDiscrepancyPercent: 0,
                criticalBranches: []
            }
        };

        // Fetch internal collections data
        const internalResponse = await this.fetchInternalData(`/api/cemes/collections-today?date=${date}`);
        
        // Fetch external collections data  
        const externalResponse = await this.fetchExternalData(`/collections-today?date=${date}`);
        
        if (!internalResponse.success || !externalResponse.success) {
            results.error = 'Failed to fetch data from one or both sources';
            return results;
        }

        // Process by branch
        for (const branch of this.analysisConfig.branches) {
            const branchResults = await this.analyzeBranchCollections(
                branch, 
                internalResponse.data, 
                externalResponse.data,
                date
            );
            
            results.branches[branch.name || branch.entityUnit] = branchResults;
            
            if (branchResults.discrepancyPercent > this.analysisConfig.criticalThreshold) {
                results.summary.criticalBranches.push({
                    branch: branch.name || branch.entityUnit,
                    discrepancy: branchResults.discrepancyPercent
                });
            }
            
            results.summary.totalDiscrepancies += Math.abs(branchResults.discrepancyAmount || 0);
        }

        return results;
    }

    async analyzeBranchCollections(branch, internalData, externalData, date) {
        const branchEntityUnit = branch.entityUnit;
        
        // Filter data for this branch
        const internalBranchData = (internalData || []).filter(item => 
            item.entityUnit === branchEntityUnit
        );
        
        const externalBranchData = (externalData || []).filter(item => 
            item.entityUnit === branchEntityUnit
        );
        
        // Calculate totals
        const internalTotal = internalBranchData.reduce((sum, item) => 
            sum + (parseFloat(item.transAmount) || 0), 0
        );
        
        const externalTotal = externalBranchData.reduce((sum, item) => 
            sum + (parseFloat(item.transAmount) || 0), 0
        );
        
        // Calculate discrepancy
        const discrepancyAmount = internalTotal - externalTotal;
        const discrepancyPercent = externalTotal > 0 ? 
            Math.abs(discrepancyAmount) / externalTotal : 
            (internalTotal > 0 ? 1 : 0);
        
        // Detect patterns
        const patterns = this.detectPatterns({
            internal: internalBranchData,
            external: externalBranchData,
            branch: branch.name || branch.entityUnit,
            date
        });
        
        return {
            internalTotal,
            externalTotal,
            discrepancyAmount,
            discrepancyPercent,
            internalCount: internalBranchData.length,
            externalCount: externalBranchData.length,
            patterns,
            severity: this.calculateSeverity(discrepancyPercent),
            rootCauseIndicators: this.identifyRootCauseIndicators({
                internalBranchData,
                externalBranchData,
                discrepancyPercent
            })
        };
    }

    detectPatterns(data) {
        const patterns = {
            completeDataLoss: false,
            partialDataLoss: false,
            duplicateData: false,
            timestampMismatch: false,
            amountFormatIssue: false
        };

        // Complete data loss detection
        if (data.internal.length === 0 && data.external.length > 0) {
            patterns.completeDataLoss = true;
        }

        // Partial data loss detection  
        if (data.internal.length > 0 && data.external.length > 0 && 
            data.internal.length < (data.external.length * 0.5)) {
            patterns.partialDataLoss = true;
        }

        // Duplicate data detection
        const internalIds = data.internal.map(item => `${item.entityUnit}_${item.transAmount}_${item.transTime}`);
        const uniqueInternalIds = new Set(internalIds);
        if (internalIds.length !== uniqueInternalIds.size) {
            patterns.duplicateData = true;
        }

        // Timestamp format issues
        const timestampFormats = new Set();
        data.internal.forEach(item => {
            if (item.transTime) {
                timestampFormats.add(item.transTime.substring(0, 10)); // Date part
            }
        });
        
        if (timestampFormats.size > 1) {
            patterns.timestampMismatch = true;
        }

        return patterns;
    }

    calculateSeverity(discrepancyPercent) {
        if (discrepancyPercent > 0.5) return 'CRITICAL';
        if (discrepancyPercent > this.analysisConfig.criticalThreshold) return 'HIGH';
        if (discrepancyPercent > this.analysisConfig.toleranceThreshold) return 'MEDIUM';
        return 'LOW';
    }

    identifyRootCauseIndicators(data) {
        const indicators = [];

        if (data.internalBranchData.length === 0 && data.externalBranchData.length > 0) {
            indicators.push({
                type: 'API_SYNC_FAILURE',
                description: 'Internal system has no data while external source has transactions',
                likelihood: 0.9
            });
        }

        if (data.discrepancyPercent > 0.8) {
            indicators.push({
                type: 'SYSTEMATIC_DATA_LOSS',
                description: 'Extremely high discrepancy suggests systematic data collection failure',
                likelihood: 0.8
            });
        }

        // Add more root cause indicators...
        
        return indicators;
    }

    async performTimeSeriesAnalysis() {
        console.log('📈 Performing time series analysis...');
        
        const timePatterns = {};
        const startDate = new Date(this.analysisConfig.dateRange.startDate);
        const endDate = new Date(this.analysisConfig.dateRange.endDate);
        
        for (let d = new Date(startDate); d <= endDate; d.setDate(d.getDate() + 1)) {
            const dateStr = d.toISOString().split('T')[0];
            console.log(`📅 Analyzing ${dateStr}`);
            
            const dayAnalysis = await this.analyzeCollectionsDiscrepancy(dateStr);
            timePatterns[dateStr] = dayAnalysis;
            
            // Update summary
            this.results.summary.totalDaysAnalyzed++;
            if (dayAnalysis.summary && dayAnalysis.summary.criticalBranches) {
                this.results.summary.criticalDiscrepancies += dayAnalysis.summary.criticalBranches.length;
            }
        }
        
        this.results.patterns.timeBasedPatterns = timePatterns;
        
        // Analyze trends
        this.analyzeTrends(timePatterns);
    }

    analyzeTrends(timePatterns) {
        console.log('📊 Analyzing data trends...');
        
        const trendAnalysis = {
            deterioratingBranches: [],
            improvingBranches: [],
            consistentIssues: [],
            newIssues: []
        };

        // Analyze each branch across time
        for (const branch of this.analysisConfig.branches) {
            const branchName = branch.name || branch.entityUnit;
            const branchTrend = [];
            
            Object.keys(timePatterns).sort().forEach(date => {
                const dayData = timePatterns[date];
                if (dayData.branches && dayData.branches[branchName]) {
                    branchTrend.push({
                        date,
                        discrepancy: dayData.branches[branchName].discrepancyPercent || 0
                    });
                }
            });
            
            if (branchTrend.length >= 3) {
                const trend = this.calculateTrend(branchTrend);
                if (trend.slope > 0.05) {
                    trendAnalysis.deterioratingBranches.push({ branch: branchName, trend });
                } else if (trend.slope < -0.05) {
                    trendAnalysis.improvingBranches.push({ branch: branchName, trend });
                }
                
                // Check for consistent issues
                const avgDiscrepancy = branchTrend.reduce((sum, point) => sum + point.discrepancy, 0) / branchTrend.length;
                if (avgDiscrepancy > this.analysisConfig.criticalThreshold) {
                    trendAnalysis.consistentIssues.push({ branch: branchName, avgDiscrepancy });
                }
            }
        }
        
        this.results.trendAnalysis = trendAnalysis;
    }

    calculateTrend(dataPoints) {
        const n = dataPoints.length;
        const xSum = dataPoints.reduce((sum, _, index) => sum + index, 0);
        const ySum = dataPoints.reduce((sum, point) => sum + point.discrepancy, 0);
        const xySum = dataPoints.reduce((sum, point, index) => sum + (index * point.discrepancy), 0);
        const x2Sum = dataPoints.reduce((sum, _, index) => sum + (index * index), 0);
        
        const slope = (n * xySum - xSum * ySum) / (n * x2Sum - xSum * xSum);
        const intercept = (ySum - slope * xSum) / n;
        
        return { slope, intercept };
    }

    generateRootCauseAnalysis() {
        console.log('🔍 Generating root cause analysis...');
        
        const rootCauses = [];
        
        // Analyze patterns to identify root causes
        if (this.results.summary.criticalDiscrepancies > this.results.summary.totalBranches * 0.3) {
            rootCauses.push({
                cause: 'SYSTEMATIC_API_SYNC_FAILURE',
                description: 'More than 30% of branches have critical discrepancies, suggesting systematic API synchronization failure',
                severity: 'CRITICAL',
                evidence: `${this.results.summary.criticalDiscrepancies} out of ${this.results.summary.totalBranches} branches affected`,
                recommendations: [
                    'Immediately investigate API synchronization processes',
                    'Check for network connectivity issues between systems',
                    'Verify database write operations are completing successfully'
                ]
            });
        }
        
        // Add more root cause analysis logic...
        
        this.results.rootCauses = rootCauses;
    }

    async generateComprehensiveReport() {
        const timestamp = new Date().toISOString();
        const reportData = {
            meta: {
                title: 'Advanced Data Integrity Analysis Report',
                timestamp,
                version: '2.0',
                analysisConfig: this.analysisConfig
            },
            executiveSummary: {
                totalBranches: this.results.summary.totalBranches,
                analysisPercentage: (this.results.summary.criticalDiscrepancies / this.results.summary.totalBranches * 100).toFixed(2),
                criticalIssues: this.results.summary.criticalDiscrepancies,
                overallHealthScore: this.calculateOverallHealthScore()
            },
            detailedFindings: this.results,
            actionPlan: this.generateActionPlan()
        };
        
        // Save detailed JSON report
        const jsonReport = JSON.stringify(reportData, null, 2);
        fs.writeFileSync(`data-integrity-analysis-${timestamp.split('T')[0]}.json`, jsonReport);
        
        // Generate HTML report
        await this.generateHTMLReport(reportData);
        
        console.log('📄 Reports generated successfully!');
        return reportData;
    }

    calculateOverallHealthScore() {
        if (this.results.summary.totalBranches === 0) return 0;
        
        const healthyBranches = this.results.summary.totalBranches - this.results.summary.criticalDiscrepancies;
        return Math.round((healthyBranches / this.results.summary.totalBranches) * 100);
    }

    generateActionPlan() {
        const actions = [
            {
                priority: 'IMMEDIATE',
                action: 'Investigate branches with 100% data loss',
                timeline: 'Within 2 hours',
                owner: 'Technical Team'
            },
            {
                priority: 'HIGH', 
                action: 'Audit API synchronization processes',
                timeline: 'Within 24 hours',
                owner: 'DevOps Team'
            },
            {
                priority: 'MEDIUM',
                action: 'Implement real-time monitoring for data discrepancies',
                timeline: 'Within 1 week',
                owner: 'Development Team'
            }
        ];
        
        return actions;
    }

    async generateHTMLReport(reportData) {
        const html = `
<!DOCTYPE html>
<html>
<head>
    <meta charset="utf-8">
    <title>Advanced Data Integrity Analysis</title>
    <style>
        body { font-family: system-ui, sans-serif; margin: 20px; }
        .header { background: #dc3545; color: white; padding: 20px; border-radius: 8px; }
        .critical { background: #ffe6e6; border: 2px solid #dc3545; padding: 15px; margin: 20px 0; border-radius: 8px; }
        .summary-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 15px; margin: 20px 0; }
        .metric-card { background: #f8f9fa; padding: 15px; border-radius: 8px; text-align: center; }
        .metric-value { font-size: 2em; font-weight: bold; color: #dc3545; }
        table { border-collapse: collapse; width: 100%; margin: 20px 0; }
        th, td { border: 1px solid #ddd; padding: 8px; text-align: left; }
        th { background: #f8f9fa; }
        .severity-critical { background: #ffe6e6; }
        .severity-high { background: #fff3e0; }
        .trend-up::after { content: " ↗️"; }
        .trend-down::after { content: " ↘️"; }
    </style>
</head>
<body>
    <div class="header">
        <h1>🚨 Advanced Data Integrity Analysis Report</h1>
        <p>Generated: ${reportData.meta.timestamp}</p>
        <p>Analysis Period: ${this.analysisConfig.dateRange.startDate} to ${this.analysisConfig.dateRange.endDate}</p>
    </div>

    <div class="critical">
        <h2>🔥 Critical Alert</h2>
        <p><strong>Overall Health Score: ${reportData.executiveSummary.overallHealthScore}%</strong></p>
        <p>${reportData.executiveSummary.criticalIssues} out of ${reportData.executiveSummary.totalBranches} branches have critical data integrity issues requiring immediate attention.</p>
    </div>

    <div class="summary-grid">
        <div class="metric-card">
            <div class="metric-value">${reportData.executiveSummary.totalBranches}</div>
            <div>Branches Analyzed</div>
        </div>
        <div class="metric-card">
            <div class="metric-value">${this.results.summary.totalDaysAnalyzed}</div>
            <div>Days Analyzed</div>
        </div>
        <div class="metric-card">
            <div class="metric-value">${reportData.executiveSummary.criticalIssues}</div>
            <div>Critical Issues</div>
        </div>
        <div class="metric-card">
            <div class="metric-value">${reportData.executiveSummary.analysisPercentage}%</div>
            <div>Affected Branches</div>
        </div>
    </div>

    <h2>🎯 Immediate Action Items</h2>
    <table>
        <thead>
            <tr><th>Priority</th><th>Action</th><th>Timeline</th><th>Owner</th></tr>
        </thead>
        <tbody>
            ${reportData.actionPlan.map(action => `
                <tr class="severity-${action.priority.toLowerCase()}">
                    <td><strong>${action.priority}</strong></td>
                    <td>${action.action}</td>
                    <td>${action.timeline}</td>
                    <td>${action.owner}</td>
                </tr>
            `).join('')}
        </tbody>
    </table>

    <h2>🔍 Root Cause Analysis</h2>
    ${this.results.rootCauses.map(cause => `
        <div class="critical">
            <h3>${cause.cause.replace(/_/g, ' ')}</h3>
            <p><strong>Severity:</strong> ${cause.severity}</p>
            <p><strong>Description:</strong> ${cause.description}</p>
            <p><strong>Evidence:</strong> ${cause.evidence}</p>
            <h4>Recommendations:</h4>
            <ul>
                ${cause.recommendations.map(rec => `<li>${rec}</li>`).join('')}
            </ul>
        </div>
    `).join('')}

    <h2>📈 Trend Analysis</h2>
    ${this.results.trendAnalysis ? `
        <h3>🔻 Deteriorating Branches</h3>
        <ul>
            ${this.results.trendAnalysis.deterioratingBranches.map(item => 
                `<li class="trend-up">${item.branch} (trend: ${(item.trend.slope * 100).toFixed(2)}%/day)</li>`
            ).join('')}
        </ul>
        
        <h3>✅ Improving Branches</h3>
        <ul>
            ${this.results.trendAnalysis.improvingBranches.map(item => 
                `<li class="trend-down">${item.branch} (trend: ${(item.trend.slope * 100).toFixed(2)}%/day)</li>`
            ).join('')}
        </ul>
    ` : '<p>Trend analysis not available</p>'}

    <footer style="margin-top: 40px; padding: 20px; background: #f8f9fa; border-radius: 8px;">
        <p><small>This report was generated by the Advanced Data Integrity Analyzer v2.0</small></p>
        <p><small>For technical questions, contact the development team immediately.</small></p>
    </footer>
</body>
</html>`;

        const filename = `advanced-data-integrity-report-${reportData.meta.timestamp.split('T')[0]}.html`;
        fs.writeFileSync(filename, html);
        console.log(`📄 HTML report saved: ${filename}`);
    }

    async run() {
        try {
            console.log('🚀 Starting Advanced Data Integrity Analysis...');
            console.log('=' .repeat(60));
            
            // Login to CEMES if credentials available
            if (this.cemesAuth.username && this.cemesAuth.password) {
                await this.loginToCemes();
            }
            
            // Get branch list
            const branches = await this.getBranchList();
            this.results.summary.totalBranches = branches.length;
            
            // Perform time series analysis
            await this.performTimeSeriesAnalysis();
            
            // Generate root cause analysis
            this.generateRootCauseAnalysis();
            
            // Generate comprehensive report
            const report = await this.generateComprehensiveReport();
            
            console.log('\n' + '=' .repeat(60));
            console.log('✅ Analysis Complete!');
            console.log(`📊 Health Score: ${report.executiveSummary.overallHealthScore}%`);
            console.log(`🚨 Critical Issues: ${report.executiveSummary.criticalIssues}`);
            console.log('=' .repeat(60));
            
            return report;
            
        } catch (error) {
            console.error('❌ Analysis failed:', error);
            throw error;
        }
    }
}

// CLI execution
if (require.main === module) {
    const analyzer = new AdvancedDataIntegrityAnalyzer({
        baseUrl: process.env.DASHBOARD_URL || 'https://cemes-dashboard.pages.dev',
        startDate: process.argv[2] || '2025-07-27',
        endDate: process.argv[3] || '2025-08-13'
    });
    
    analyzer.run().catch(console.error);
}

module.exports = AdvancedDataIntegrityAnalyzer;
