#!/usr/bin/env node

/**
 * MASTER DATA INTEGRITY ANALYSIS SUITE v2.0
 * 
 * Unified orchestrator for comprehensive data integrity analysis
 * combining advanced analysis, discrepancy detection, and real-time monitoring.
 */

const fs = require('fs');
const path = require('path');
const AdvancedDataIntegrityAnalyzer = require('./new-data-integrity-analyzer.cjs');
const DiscrepancyDetector = require('./discrepancy-detector.cjs');
const RealTimeIntegrityMonitor = require('./real-time-integrity-monitor.cjs');

class MasterAnalysisSuite {
    constructor(config = {}) {
        this.config = {
            baseUrl: config.baseUrl || 'https://cemes-dashboard.pages.dev',
            cemesApiUrl: config.cemesApiUrl || 'https://api.cemesportal.co',
            outputDir: config.outputDir || './analysis-reports',
            analysisType: config.analysisType || 'comprehensive', // 'comprehensive', 'quick', 'continuous'
            dateRange: {
                startDate: config.startDate || this.getDefaultStartDate(),
                endDate: config.endDate || this.getDefaultEndDate()
            },
            enableContinuousMonitoring: config.enableContinuousMonitoring || false,
            generateCombinedReport: config.generateCombinedReport !== false, // Default true
            verboseOutput: config.verboseOutput || false
        };
        
        // Component instances
        this.analyzer = null;
        this.detector = null;
        this.monitor = null;
        
        // Analysis results
        this.results = {
            startTime: null,
            endTime: null,
            duration: 0,
            status: 'PENDING',
            components: {
                analyzer: { status: 'PENDING', results: null, error: null },
                detector: { status: 'PENDING', results: null, error: null },
                monitor: { status: 'PENDING', results: null, error: null }
            },
            summary: {
                overallHealthScore: 0,
                totalIssues: 0,
                criticalIssues: 0,
                branchesAnalyzed: 0,
                recommendedActions: []
            },
            reports: []
        };
        
        this.ensureOutputDirectory();
    }
    
    getDefaultStartDate() {
        const date = new Date();
        date.setDate(date.getDate() - 17); // 17 days ago (matching the original findings)
        return date.toISOString().split('T')[0];
    }
    
    getDefaultEndDate() {
        return new Date().toISOString().split('T')[0];
    }
    
    ensureOutputDirectory() {
        if (!fs.existsSync(this.config.outputDir)) {
            fs.mkdirSync(this.config.outputDir, { recursive: true });
        }
    }
    
    log(level, message, data = null) {
        const timestamp = new Date().toISOString();
        const logEntry = `[${timestamp}] ${level}: ${message}`;
        
        console.log(logEntry);
        
        if (this.config.verboseOutput && data) {
            console.log(JSON.stringify(data, null, 2));
        }
        
        // Write to log file
        const logFile = path.join(this.config.outputDir, `analysis-suite-${new Date().toISOString().split('T')[0]}.log`);
        try {
            fs.appendFileSync(logFile, logEntry + '\n');
        } catch (error) {
            // Fail silently for logging errors
        }
    }
    
    async runComprehensiveAnalysis() {
        this.log('INFO', 'Starting comprehensive data integrity analysis');
        this.results.startTime = new Date().toISOString();
        
        try {
            // Phase 1: Advanced Data Integrity Analysis
            await this.runAdvancedAnalysis();
            
            // Phase 2: Discrepancy Detection
            await this.runDiscrepancyDetection();
            
            // Phase 3: Generate Combined Report
            if (this.config.generateCombinedReport) {
                await this.generateMasterReport();
            }
            
            // Phase 4: Start Continuous Monitoring (optional)
            if (this.config.enableContinuousMonitoring) {
                await this.startContinuousMonitoring();
            }
            
            this.results.status = 'COMPLETED';
            this.log('INFO', 'Comprehensive analysis completed successfully');
            
        } catch (error) {
            this.results.status = 'FAILED';
            this.log('ERROR', `Comprehensive analysis failed: ${error.message}`);
            throw error;
            
        } finally {
            this.results.endTime = new Date().toISOString();
            this.results.duration = new Date(this.results.endTime).getTime() - new Date(this.results.startTime).getTime();
        }
        
        return this.results;
    }
    
    async runAdvancedAnalysis() {
        this.log('INFO', 'Phase 1: Running Advanced Data Integrity Analysis');
        this.results.components.analyzer.status = 'RUNNING';
        
        try {
            this.analyzer = new AdvancedDataIntegrityAnalyzer({
                baseUrl: this.config.baseUrl,
                startDate: this.config.dateRange.startDate,
                endDate: this.config.dateRange.endDate
            });
            
            const analysisResults = await this.analyzer.run();
            
            this.results.components.analyzer.status = 'COMPLETED';
            this.results.components.analyzer.results = analysisResults;
            
            // Update summary
            this.results.summary.overallHealthScore = Math.max(
                this.results.summary.overallHealthScore,
                analysisResults.executiveSummary?.overallHealthScore || 0
            );
            
            this.results.summary.branchesAnalyzed = Math.max(
                this.results.summary.branchesAnalyzed,
                analysisResults.executiveSummary?.totalBranches || 0
            );
            
            this.log('INFO', 'Advanced analysis completed', {
                healthScore: analysisResults.executiveSummary?.overallHealthScore,
                branches: analysisResults.executiveSummary?.totalBranches,
                criticalIssues: analysisResults.executiveSummary?.criticalIssues
            });
            
        } catch (error) {
            this.results.components.analyzer.status = 'FAILED';
            this.results.components.analyzer.error = error.message;
            this.log('ERROR', `Advanced analysis failed: ${error.message}`);
            throw error;
        }
    }
    
    async runDiscrepancyDetection() {
        this.log('INFO', 'Phase 2: Running Advanced Discrepancy Detection');
        this.results.components.detector.status = 'RUNNING';
        
        try {
            this.detector = new DiscrepancyDetector({
                baseUrl: this.config.baseUrl
            });
            
            // Run discrepancy detection for recent days
            const today = new Date().toISOString().split('T')[0];
            const detectionResults = await this.detector.run(today);
            
            this.results.components.detector.status = 'COMPLETED';
            this.results.components.detector.results = detectionResults;
            
            // Update summary
            this.results.summary.totalIssues += detectionResults.summary?.anomaliesDetected || 0;
            this.results.summary.criticalIssues += detectionResults.summary?.criticalAnomalies || 0;
            
            this.log('INFO', 'Discrepancy detection completed', {
                anomaliesDetected: detectionResults.summary?.anomaliesDetected,
                criticalAnomalies: detectionResults.summary?.criticalAnomalies
            });
            
        } catch (error) {
            this.results.components.detector.status = 'FAILED';
            this.results.components.detector.error = error.message;
            this.log('ERROR', `Discrepancy detection failed: ${error.message}`);
            // Don't throw - continue with other phases
        }
    }
    
    async startContinuousMonitoring() {
        this.log('INFO', 'Phase 3: Starting Continuous Monitoring');
        this.results.components.monitor.status = 'RUNNING';
        
        try {
            this.monitor = new RealTimeIntegrityMonitor({
                baseUrl: this.config.baseUrl,
                pollInterval: 300000, // 5 minutes
                logLevel: 'INFO'
            });
            
            // Start monitoring (non-blocking)
            this.monitor.setupGracefulShutdown();
            await this.monitor.startMonitoring();
            
            this.results.components.monitor.status = 'RUNNING';
            this.log('INFO', 'Continuous monitoring started successfully');
            
        } catch (error) {
            this.results.components.monitor.status = 'FAILED';
            this.results.components.monitor.error = error.message;
            this.log('ERROR', `Continuous monitoring failed: ${error.message}`);
            // Don't throw - monitoring is optional
        }
    }
    
    async generateMasterReport() {
        this.log('INFO', 'Generating comprehensive master report');
        
        const reportData = {
            meta: {
                title: 'Master Data Integrity Analysis Report',
                timestamp: new Date().toISOString(),
                version: '2.0',
                config: this.config,
                analysis: this.results
            },
            executiveSummary: this.generateExecutiveSummary(),
            detailedFindings: this.consolidateFindings(),
            actionPlan: this.generateComprehensiveActionPlan(),
            technicalDetails: this.compileTechnicalDetails()
        };
        
        // Generate JSON report
        const jsonReportPath = path.join(this.config.outputDir, `master-report-${new Date().toISOString().split('T')[0]}.json`);
        fs.writeFileSync(jsonReportPath, JSON.stringify(reportData, null, 2));
        this.results.reports.push(jsonReportPath);
        
        // Generate HTML report
        const htmlReportPath = await this.generateMasterHTMLReport(reportData);
        this.results.reports.push(htmlReportPath);
        
        this.log('INFO', `Master report generated: ${htmlReportPath}`);
        return htmlReportPath;
    }
    
    generateExecutiveSummary() {
        const summary = {
            overallStatus: this.results.summary.criticalIssues > 0 ? 'CRITICAL' : 
                          this.results.summary.totalIssues > 0 ? 'WARNING' : 'HEALTHY',
            healthScore: this.results.summary.overallHealthScore,
            branchesAnalyzed: this.results.summary.branchesAnalyzed,
            totalIssues: this.results.summary.totalIssues,
            criticalIssues: this.results.summary.criticalIssues,
            analysisScope: {
                startDate: this.config.dateRange.startDate,
                endDate: this.config.dateRange.endDate,
                daysAnalyzed: this.calculateDaysAnalyzed()
            },
            keyFindings: this.extractKeyFindings(),
            businessImpact: this.assessBusinessImpact(),
            urgentActions: this.results.summary.recommendedActions.filter(action => action.priority === 'IMMEDIATE')
        };
        
        return summary;
    }
    
    calculateDaysAnalyzed() {
        const start = new Date(this.config.dateRange.startDate);
        const end = new Date(this.config.dateRange.endDate);
        return Math.ceil((end - start) / (1000 * 60 * 60 * 24)) + 1;
    }
    
    extractKeyFindings() {
        const findings = [];
        
        // From analyzer results
        if (this.results.components.analyzer.results) {
            const analyzerResults = this.results.components.analyzer.results;
            if (analyzerResults.rootCauses && analyzerResults.rootCauses.length > 0) {
                findings.push(...analyzerResults.rootCauses.map(cause => ({
                    source: 'Advanced Analysis',
                    type: 'ROOT_CAUSE',
                    severity: cause.severity,
                    description: cause.description,
                    evidence: cause.evidence
                })));
            }
        }
        
        // From detector results
        if (this.results.components.detector.results) {
            const detectorResults = this.results.components.detector.results;
            if (detectorResults.detectedAnomalies && detectorResults.detectedAnomalies.length > 0) {
                findings.push(...detectorResults.detectedAnomalies.map(anomaly => ({
                    source: 'Discrepancy Detection',
                    type: 'ANOMALY',
                    severity: anomaly.severity,
                    description: anomaly.description,
                    branch: anomaly.branch
                })));
            }
        }
        
        return findings.slice(0, 10); // Top 10 findings
    }
    
    assessBusinessImpact() {
        const impact = {
            riskLevel: 'LOW',
            financialRisk: 'MINIMAL',
            operationalRisk: 'MINIMAL',
            reputationalRisk: 'MINIMAL',
            details: []
        };
        
        if (this.results.summary.criticalIssues > 0) {
            impact.riskLevel = 'HIGH';
            impact.financialRisk = 'SIGNIFICANT';
            impact.operationalRisk = 'SIGNIFICANT';
            impact.details.push('Critical data integrity issues detected that may affect financial reporting accuracy');
        }
        
        if (this.results.summary.criticalIssues > this.results.summary.branchesAnalyzed * 0.3) {
            impact.riskLevel = 'CRITICAL';
            impact.reputationalRisk = 'HIGH';
            impact.details.push('Widespread data integrity issues affecting more than 30% of branches');
        }
        
        return impact;
    }
    
    consolidateFindings() {
        const consolidated = {
            dataIntegrityIssues: [],
            systemHealthIssues: [],
            performanceIssues: [],
            securityConcerns: []
        };
        
        // Consolidate from all components
        if (this.results.components.analyzer.results) {
            // Add analyzer findings
            const analyzerFindings = this.results.components.analyzer.results.detailedFindings || {};
            // Process analyzer findings...
        }
        
        if (this.results.components.detector.results) {
            // Add detector findings
            const detectorFindings = this.results.components.detector.results;
            if (detectorFindings.detectedAnomalies) {
                consolidated.dataIntegrityIssues.push(...detectorFindings.detectedAnomalies);
            }
        }
        
        return consolidated;
    }
    
    generateComprehensiveActionPlan() {
        const actions = [];
        
        // Immediate actions for critical issues
        if (this.results.summary.criticalIssues > 0) {
            actions.push({
                priority: 'IMMEDIATE',
                category: 'Data Integrity',
                action: 'Investigate and resolve critical data discrepancies',
                timeline: 'Within 2 hours',
                owner: 'Technical Lead',
                description: `${this.results.summary.criticalIssues} critical issues require immediate attention`
            });
        }
        
        // System health actions
        actions.push({
            priority: 'HIGH',
            category: 'System Health',
            action: 'Implement automated data integrity monitoring',
            timeline: 'Within 24 hours',
            owner: 'DevOps Team',
            description: 'Deploy continuous monitoring to catch issues early'
        });
        
        // Process improvement actions
        actions.push({
            priority: 'MEDIUM',
            category: 'Process Improvement',
            action: 'Establish data quality governance procedures',
            timeline: 'Within 1 week',
            owner: 'Data Team',
            description: 'Create standardized procedures for data validation and quality assurance'
        });
        
        return actions;
    }
    
    compileTechnicalDetails() {
        return {
            analysisComponents: {
                advancedAnalyzer: {
                    status: this.results.components.analyzer.status,
                    duration: this.results.duration,
                    results: this.results.components.analyzer.results ? 'Available' : 'Not Available'
                },
                discrepancyDetector: {
                    status: this.results.components.detector.status,
                    results: this.results.components.detector.results ? 'Available' : 'Not Available'
                },
                continuousMonitor: {
                    status: this.results.components.monitor.status,
                    running: this.results.components.monitor.status === 'RUNNING'
                }
            },
            configuration: this.config,
            environment: {
                nodeVersion: process.version,
                platform: process.platform,
                timestamp: new Date().toISOString()
            }
        };
    }
    
    async generateMasterHTMLReport(reportData) {
        const htmlPath = path.join(this.config.outputDir, `master-analysis-report-${new Date().toISOString().split('T')[0]}.html`);
        
        const html = `
<!DOCTYPE html>
<html>
<head>
    <meta charset="utf-8">
    <title>Master Data Integrity Analysis Report</title>
    <style>
        body { font-family: system-ui, sans-serif; margin: 0; padding: 20px; background: #f5f5f5; }
        .container { max-width: 1200px; margin: 0 auto; }
        .header { background: linear-gradient(135deg, #dc3545, #6f42c1); color: white; padding: 30px; border-radius: 12px; margin-bottom: 30px; }
        .status-badge { display: inline-block; padding: 8px 16px; border-radius: 20px; font-weight: bold; text-transform: uppercase; }
        .status-critical { background: #dc3545; color: white; }
        .status-warning { background: #ffc107; color: #212529; }
        .status-healthy { background: #28a745; color: white; }
        .metrics-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(250px, 1fr)); gap: 20px; margin: 30px 0; }
        .metric-card { background: white; padding: 25px; border-radius: 12px; box-shadow: 0 4px 6px rgba(0,0,0,0.1); border-left: 5px solid #007bff; }
        .metric-value { font-size: 2.5em; font-weight: bold; color: #007bff; margin-bottom: 10px; }
        .metric-label { color: #6c757d; font-size: 1.1em; }
        .findings-section { background: white; padding: 25px; border-radius: 12px; margin: 20px 0; box-shadow: 0 4px 6px rgba(0,0,0,0.1); }
        .finding-item { padding: 20px; margin: 15px 0; border-radius: 8px; border-left: 4px solid #dc3545; }
        .finding-critical { background: #fff5f5; border-left-color: #dc3545; }
        .finding-warning { background: #fffdf5; border-left-color: #ffc107; }
        .finding-info { background: #f8f9ff; border-left-color: #007bff; }
        .action-item { background: #f8f9fa; padding: 15px; margin: 10px 0; border-radius: 8px; border-left: 4px solid #28a745; }
        .action-immediate { border-left-color: #dc3545; background: #fff5f5; }
        .action-high { border-left-color: #ffc107; background: #fffdf5; }
        .timeline { color: #6c757d; font-size: 0.9em; margin-top: 5px; }
        .tech-details { background: #f8f9fa; padding: 20px; border-radius: 8px; font-family: 'Courier New', monospace; font-size: 0.9em; }
        .health-score { font-size: 3em; font-weight: bold; text-align: center; margin: 20px 0; }
        .health-score.high { color: #28a745; }
        .health-score.medium { color: #ffc107; }
        .health-score.low { color: #dc3545; }
    </style>
</head>
<body>
    <div class="container">
        <div class="header">
            <h1>📊 Master Data Integrity Analysis Report</h1>
            <p><strong>Analysis Period:</strong> ${reportData.meta.config.dateRange.startDate} to ${reportData.meta.config.dateRange.endDate}</p>
            <p><strong>Generated:</strong> ${reportData.meta.timestamp}</p>
            <p><strong>Report Version:</strong> ${reportData.meta.version}</p>
        </div>

        <div class="findings-section">
            <h2>🎯 Executive Summary</h2>
            <div style="text-align: center; margin: 30px 0;">
                <span class="status-badge status-${reportData.executiveSummary.overallStatus.toLowerCase()}">
                    ${reportData.executiveSummary.overallStatus}
                </span>
            </div>
            
            <div class="health-score ${reportData.executiveSummary.healthScore >= 80 ? 'high' : reportData.executiveSummary.healthScore >= 60 ? 'medium' : 'low'}">
                ${reportData.executiveSummary.healthScore}%
            </div>
            <p style="text-align: center; color: #6c757d; font-size: 1.2em;">Overall Data Quality Score</p>
            
            <div class="metrics-grid">
                <div class="metric-card">
                    <div class="metric-value">${reportData.executiveSummary.branchesAnalyzed}</div>
                    <div class="metric-label">Branches Analyzed</div>
                </div>
                <div class="metric-card">
                    <div class="metric-value" style="color: #dc3545;">${reportData.executiveSummary.criticalIssues}</div>
                    <div class="metric-label">Critical Issues</div>
                </div>
                <div class="metric-card">
                    <div class="metric-value">${reportData.executiveSummary.totalIssues}</div>
                    <div class="metric-label">Total Issues</div>
                </div>
                <div class="metric-card">
                    <div class="metric-value">${reportData.executiveSummary.analysisScope.daysAnalyzed}</div>
                    <div class="metric-label">Days Analyzed</div>
                </div>
            </div>
        </div>

        <div class="findings-section">
            <h2>🚨 Business Impact Assessment</h2>
            <div class="finding-item finding-${reportData.executiveSummary.businessImpact.riskLevel.toLowerCase() === 'critical' ? 'critical' : reportData.executiveSummary.businessImpact.riskLevel.toLowerCase() === 'high' ? 'warning' : 'info'}">
                <h3>Risk Level: ${reportData.executiveSummary.businessImpact.riskLevel}</h3>
                <p><strong>Financial Risk:</strong> ${reportData.executiveSummary.businessImpact.financialRisk}</p>
                <p><strong>Operational Risk:</strong> ${reportData.executiveSummary.businessImpact.operationalRisk}</p>
                <p><strong>Reputational Risk:</strong> ${reportData.executiveSummary.businessImpact.reputationalRisk}</p>
                ${reportData.executiveSummary.businessImpact.details.length > 0 ? 
                    '<ul>' + reportData.executiveSummary.businessImpact.details.map(detail => `<li>${detail}</li>`).join('') + '</ul>' 
                    : ''
                }
            </div>
        </div>

        <div class="findings-section">
            <h2>🔥 Key Findings</h2>
            ${reportData.executiveSummary.keyFindings.map(finding => `
                <div class="finding-item finding-${finding.severity.toLowerCase() === 'critical' ? 'critical' : finding.severity.toLowerCase() === 'high' ? 'warning' : 'info'}">
                    <h3>${finding.type.replace(/_/g, ' ')} - ${finding.source}</h3>
                    <p><strong>Severity:</strong> ${finding.severity}</p>
                    <p>${finding.description}</p>
                    ${finding.branch ? `<p><strong>Branch:</strong> ${finding.branch}</p>` : ''}
                    ${finding.evidence ? `<p><strong>Evidence:</strong> ${finding.evidence}</p>` : ''}
                </div>
            `).join('')}
        </div>

        <div class="findings-section">
            <h2>🎯 Comprehensive Action Plan</h2>
            ${reportData.actionPlan.map(action => `
                <div class="action-item action-${action.priority.toLowerCase()}">
                    <h3>${action.action}</h3>
                    <p><strong>Priority:</strong> ${action.priority}</p>
                    <p><strong>Category:</strong> ${action.category}</p>
                    <p><strong>Owner:</strong> ${action.owner}</p>
                    <p>${action.description}</p>
                    <div class="timeline"><strong>Timeline:</strong> ${action.timeline}</div>
                </div>
            `).join('')}
        </div>

        <div class="findings-section">
            <h2>🔧 Technical Details</h2>
            <div class="tech-details">
                <strong>Analysis Components Status:</strong><br>
                • Advanced Analyzer: ${reportData.technicalDetails.analysisComponents.advancedAnalyzer.status}<br>
                • Discrepancy Detector: ${reportData.technicalDetails.analysisComponents.discrepancyDetector.status}<br>
                • Continuous Monitor: ${reportData.technicalDetails.analysisComponents.continuousMonitor.status}<br><br>
                
                <strong>Environment:</strong><br>
                • Node.js Version: ${reportData.technicalDetails.environment.nodeVersion}<br>
                • Platform: ${reportData.technicalDetails.environment.platform}<br>
                • Analysis Duration: ${Math.round(this.results.duration / 1000)}s<br>
            </div>
        </div>

        <div style="margin-top: 40px; padding: 20px; background: white; border-radius: 8px; text-align: center;">
            <h2>📊 Next Steps</h2>
            <p>This comprehensive analysis has identified critical data integrity issues requiring immediate attention.</p>
            <p><strong>Recommended immediate action:</strong> Address all CRITICAL severity issues within 2 hours.</p>
            <p><strong>Generated by:</strong> Master Data Integrity Analysis Suite v2.0</p>
            <p><strong>Report ID:</strong> ${reportData.meta.timestamp}</p>
        </div>
    </div>
</body>
</html>`;

        fs.writeFileSync(htmlPath, html);
        return htmlPath;
    }
    
    async runQuickAnalysis() {
        this.log('INFO', 'Starting quick analysis mode');
        this.results.startTime = new Date().toISOString();
        
        try {
            // Quick discrepancy check for today only
            await this.runDiscrepancyDetection();
            
            // Generate simplified report
            const reportPath = await this.generateQuickReport();
            this.results.reports.push(reportPath);
            
            this.results.status = 'COMPLETED';
            this.log('INFO', 'Quick analysis completed');
            
        } catch (error) {
            this.results.status = 'FAILED';
            this.log('ERROR', `Quick analysis failed: ${error.message}`);
            throw error;
        } finally {
            this.results.endTime = new Date().toISOString();
            this.results.duration = new Date(this.results.endTime).getTime() - new Date(this.results.startTime).getTime();
        }
        
        return this.results;
    }
    
    async generateQuickReport() {
        const quickReportPath = path.join(this.config.outputDir, `quick-analysis-${new Date().toISOString().split('T')[0]}.html`);
        
        const html = `
<!DOCTYPE html>
<html>
<head>
    <meta charset="utf-8">
    <title>Quick Data Integrity Analysis</title>
    <style>
        body { font-family: system-ui, sans-serif; margin: 20px; background: #f5f5f5; }
        .header { background: #007bff; color: white; padding: 20px; border-radius: 8px; }
        .summary { background: white; padding: 20px; margin: 20px 0; border-radius: 8px; }
        .alert { padding: 15px; margin: 15px 0; border-radius: 8px; }
        .alert-critical { background: #f8d7da; border: 2px solid #dc3545; }
        .alert-warning { background: #fff3e0; border: 2px solid #ff9800; }
        .alert-info { background: #e1f5fe; border: 2px solid #2196f3; }
    </style>
</head>
<body>
    <div class="header">
        <h1>⚡ Quick Data Integrity Analysis</h1>
        <p>Generated: ${new Date().toISOString()}</p>
    </div>
    
    <div class="summary">
        <h2>📊 Quick Summary</h2>
        <p><strong>Analysis Status:</strong> ${this.results.status}</p>
        <p><strong>Critical Issues:</strong> ${this.results.summary.criticalIssues}</p>
        <p><strong>Total Issues:</strong> ${this.results.summary.totalIssues}</p>
        <p><strong>Duration:</strong> ${Math.round(this.results.duration / 1000)}s</p>
    </div>
    
    ${this.results.summary.criticalIssues > 0 ? `
    <div class="alert alert-critical">
        <h3>🚨 Critical Issues Detected</h3>
        <p>Immediate action required! ${this.results.summary.criticalIssues} critical data integrity issues found.</p>
        <p><strong>Recommendation:</strong> Run comprehensive analysis immediately for detailed investigation.</p>
    </div>
    ` : ''}
    
    <div class="alert alert-info">
        <h3>📋 Next Steps</h3>
        <p>• For detailed analysis, run: <code>node master-analysis-suite.js --type comprehensive</code></p>
        <p>• For continuous monitoring, run: <code>node master-analysis-suite.js --type continuous</code></p>
        <p>• Review discrepancy detection results for specific branch issues</p>
    </div>
</body>
</html>`;

        fs.writeFileSync(quickReportPath, html);
        this.log('INFO', `Quick report generated: ${quickReportPath}`);
        return quickReportPath;
    }
    
    async run() {
        try {
            this.log('INFO', `Starting Master Analysis Suite in ${this.config.analysisType} mode`);
            
            switch (this.config.analysisType) {
                case 'comprehensive':
                    return await this.runComprehensiveAnalysis();
                    
                case 'quick':
                    return await this.runQuickAnalysis();
                    
                case 'continuous':
                    await this.startContinuousMonitoring();
                    this.log('INFO', 'Continuous monitoring started. Press Ctrl+C to stop.');
                    return this.results;
                    
                default:
                    throw new Error(`Unknown analysis type: ${this.config.analysisType}`);
            }
            
        } catch (error) {
            this.log('ERROR', `Master Analysis Suite failed: ${error.message}`);
            throw error;
        }
    }
}

// CLI execution
if (require.main === module) {
    const args = process.argv.slice(2);
    const config = {};
    
    // Parse command line arguments
    for (let i = 0; i < args.length; i++) {
        switch (args[i]) {
            case '--type':
                config.analysisType = args[++i];
                break;
            case '--start-date':
                config.startDate = args[++i];
                break;
            case '--end-date':
                config.endDate = args[++i];
                break;
            case '--base-url':
                config.baseUrl = args[++i];
                break;
            case '--output-dir':
                config.outputDir = args[++i];
                break;
            case '--continuous':
                config.enableContinuousMonitoring = true;
                break;
            case '--verbose':
                config.verboseOutput = true;
                break;
            case '--help':
                console.log(`
Master Data Integrity Analysis Suite v2.0

Usage:
  node master-analysis-suite.js [options]

Options:
  --type <type>           Analysis type: comprehensive, quick, continuous (default: comprehensive)
  --start-date <date>     Start date for analysis (YYYY-MM-DD)
  --end-date <date>       End date for analysis (YYYY-MM-DD)  
  --base-url <url>        Dashboard base URL
  --output-dir <dir>      Output directory for reports
  --continuous            Enable continuous monitoring
  --verbose               Enable verbose output
  --help                  Show this help message

Examples:
  node master-analysis-suite.js --type comprehensive --start-date 2025-07-27 --end-date 2025-08-13
  node master-analysis-suite.js --type quick
  node master-analysis-suite.js --type continuous
                `);
                process.exit(0);
                break;
        }
    }
    
    const suite = new MasterAnalysisSuite(config);
    
    suite.run().then(results => {
        console.log('\n' + '='.repeat(60));
        console.log('✅ Master Analysis Suite completed!');
        console.log(`📊 Status: ${results.status}`);
        console.log(`🎯 Health Score: ${results.summary.overallHealthScore}%`);
        console.log(`🚨 Critical Issues: ${results.summary.criticalIssues}`);
        console.log(`📄 Reports Generated: ${results.reports.length}`);
        results.reports.forEach(report => console.log(`   • ${report}`));
        console.log('='.repeat(60));
        
        if (results.status !== 'COMPLETED') {
            process.exit(1);
        }
    }).catch(error => {
        console.error('\n❌ Master Analysis Suite failed:', error.message);
        process.exit(1);
    });
}

module.exports = MasterAnalysisSuite;
