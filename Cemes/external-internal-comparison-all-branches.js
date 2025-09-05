#!/usr/bin/env node

/**
 * COMPREHENSIVE EXTERNAL/INTERNAL COMPARISON FOR ALL BRANCHES
 * 
 * This script runs external vs internal data comparison for all branches,
 * analyzing both collections and disbursements data with detailed reporting.
 * 
 * Usage: node external-internal-comparison-all-branches.js [date] [specific-branch]
 * Example: node external-internal-comparison-all-branches.js 2025-08-21
 * Example: node external-internal-comparison-all-branches.js 2025-08-21 NAKURU
 */

import { neon } from '@neondatabase/serverless';
import dotenv from 'dotenv';
import fs from 'fs';
import https from 'https';
import http from 'http';

dotenv.config();

class ExternalInternalComparison {
    constructor() {
        const POSTGRES_URL = process.env.POSTGRES_URL || process.env.DATABASE_URL;
        if (!POSTGRES_URL) {
            throw new Error('POSTGRES_URL or DATABASE_URL environment variable is required');
        }
        this.sql = neon(POSTGRES_URL);
        
        // API endpoints
        this.dashboardUrl = process.env.DASHBOARD_URL || 'https://cemes-dashboard.pages.dev';
        this.cemesApiUrl = 'https://api.cemesportal.com';
        this.cemesApiBase = `${this.cemesApiUrl}/api`;
        this.cemesUserId = null;
        this.cemesAuthToken = null;
        
        // Comparison configuration
        this.config = {
            toleranceThreshold: 0.01,    // 1%
            warningThreshold: 0.05,      // 5%
            criticalThreshold: 0.10,     // 10%
            maxRetries: 3,
            requestTimeout: 30000
        };
        
        this.results = {
            summary: {
                totalBranches: 0,
                successfulComparisons: 0,
                failedComparisons: 0,
                criticalDiscrepancies: 0,
                totalDiscrepancyAmount: 0
            },
            branchResults: {},
            errors: [],
            timestamp: new Date().toISOString()
        };
    }

    // --- Helpers ---
    isToday(dateStr) {
        try {
            const d = new Date(dateStr);
            const now = new Date();
            return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
        } catch (_) { return false; }
    }

    toShortUsDate(dateStr) {
        // Convert YYYY-MM-DD to 'Mon D' (e.g., 'Aug 21') to match historical API formatting
        try {
            const [y, m, d] = dateStr.split('-').map(Number);
            const dt = new Date(y, (m - 1), d);
            return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
        } catch (_) { return dateStr; }
    }

    // --- CEMES API AUTH AND HELPERS ---
    async loginToCemes() {
        const username = process.env.CEMES_USERNAME || 'TestInvestor';
        const password = process.env.CEMES_PASSWORD || '@Cemes2030.';
        try {
            const resp = await fetch(`${this.cemesApiBase}/Franchise/User/Login`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
                body: JSON.stringify({ username, password })
            });
            const data = await resp.json();
            if (data && data.statusCode === 200 && data.userDataViewModel?.userId) {
                this.cemesUserId = data.userDataViewModel.userId;
                // Token handling is session-based in the legacy script; still send a placeholder bearer
                this.cemesAuthToken = 'session-based';
                console.log(`🔐 CEMES login ok (userId: ${this.cemesUserId})`);
                return true;
            }
            console.warn('⚠️  CEMES login failed:', data?.message || 'Unknown error');
            return false;
        } catch (e) {
            console.warn('⚠️  CEMES login error:', e.message);
            return false;
        }
    }

    async fetchFranchise(endpoint, date) {
        const formatDate = (d) => d;
        // date is already YYYY-MM-DD in script args
        const qs = new URLSearchParams({
            investorId: (this.cemesUserId || '').toString(),
            startDate: formatDate(date),
            endDate: formatDate(date)
        });
        const url = `${this.cemesApiBase}/Franchise/${endpoint}?${qs.toString()}`;
        try {
            const resp = await fetch(url, {
                method: 'POST',
                headers: {
                    'Accept': '*/*',
                    'Content-Type': 'application/json',
                    ...(this.cemesAuthToken ? { 'Authorization': `Bearer ${this.cemesAuthToken}` } : {})
                },
                body: ''
            });
            const text = await resp.text();
            try {
                const json = text ? JSON.parse(text) : [];
                return { success: resp.ok, data: Array.isArray(json) ? json : [], raw: json };
            } catch (e) {
                return { success: false, error: `Invalid JSON: ${text.slice(0, 200)}` };
            }
        } catch (e) {
            return { success: false, error: e.message };
        }
    }

    async makeRequest(url, options = {}) {
        return new Promise((resolve, reject) => {
            const protocol = url.startsWith('https') ? https : http;
            
            const reqOptions = {
                headers: {
                    'User-Agent': 'ExternalInternalComparison/1.0',
                    'Accept': 'application/json',
                    ...options.headers
                },
                timeout: this.config.requestTimeout,
                ...options
            };
            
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

    async getAllBranches() {
        console.log('🏢 Fetching all branches from CEMES API...');
        
        try {
            const response = await fetch('https://api.cemesportal.com/api/Franchise/GetBranchesWithEntity', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({})
            });

            if (!response.ok) {
                throw new Error(`Failed to fetch branches: ${response.status} ${response.statusText}`);
            }

            const branches = await response.json();
            console.log(`✅ Found ${branches.length} branches`);
            
            return branches.map(branch => ({
                name: branch.unitTitle,
                entityUnit: branch.unitId,
                id: branch.unitId
            }));
        } catch (error) {
            console.error(`❌ Error fetching branches: ${error.message}`);
            throw error;
        }
    }

    async compareCollections(date, branch) {
        console.log(`📊 Comparing collections for ${branch.name} on ${date}...`);
        
        const comparison = {
            branch: branch.name,
            entityUnit: branch.entityUnit,
            dataType: 'collections',
            date,
            internal: { count: 0, total: 0, data: [] },
            external: { count: 0, total: 0, data: [] },
            discrepancy: { amount: 0, percentage: 0, severity: 'LOW' },
            status: 'pending'
        };

        try {
            // Fetch internal collections data
            let internalTotal = 0;
            let internalCount = 0;
            let internalPayload = null;
            if (this.isToday(date)) {
                const internalUrl = `${this.dashboardUrl}/api/cashflow/live-kpis?branch=${encodeURIComponent(branch.name)}`;
                const internalResponse = await this.makeRequest(internalUrl);
                if (internalResponse.success) {
                    internalPayload = internalResponse.data || {};
                    internalCount = internalPayload.collectionsToday ? 1 : 0;
                    internalTotal = parseFloat(internalPayload.collectionsToday) || 0;
                    // Diagnostics
                    console.log(`   🟦 Internal live-kpis keys:`, Object.keys(internalPayload || {}));
                } else {
                    comparison.internal.error = internalResponse.error;
                }
            } else {
                // Use historical endpoint for non-today dates
                const histUrl = `${this.dashboardUrl}/api/cashflow/historical?branch=${encodeURIComponent(branch.name)}&period=daily`;
                const histResp = await this.makeRequest(histUrl);
                if (histResp.success) {
                    const dataArr = Array.isArray(histResp.data) ? histResp.data : (Array.isArray(histResp.data?.data) ? histResp.data.data : []);
                    const targetShort = this.toShortUsDate(date);
                    const match = dataArr.find(entry => entry?.date === targetShort);
                    internalPayload = match || {};
                    internalTotal = parseFloat(match?.collections || 0) || 0;
                    internalCount = internalTotal > 0 ? 1 : 0;
                    console.log(`   🟦 Internal historical matched '${targetShort}': collections=${internalTotal}`);
                } else {
                    comparison.internal.error = histResp.error;
                }
            }
            
            // Fetch external collections data (authenticated Franchise POST with investorId, startDate, endDate)
            const externalResponse = await this.fetchFranchise('CollectionsToday', date);
            
            comparison.internal.data = [internalPayload || {}];
            comparison.internal.count = internalCount;
            comparison.internal.total = internalTotal;
            
            if (externalResponse.success) {
                const externalData = Array.isArray(externalResponse.data) ? externalResponse.data : [];
                if (!Array.isArray(externalResponse.data)) {
                    console.warn(`CollectionsToday payload is not an array for ${branch.name}. Keys:`, Object.keys(externalResponse.raw || {}));
                }
                // Filter external data by entityUnit first, then fallback to name
                const branchExternalData = externalData.filter(item => {
                    const unit = Number(item.unitId || item.entityUnit);
                    return (unit && unit === Number(branch.entityUnit)) || (item.branchName === branch.name || item.unitTitle === branch.name);
                });
                comparison.external.data = branchExternalData;
                comparison.external.count = branchExternalData.length;
                comparison.external.total = branchExternalData.reduce((sum, item) => 
                    sum + (parseFloat(item.transAmount || item.amount) || 0), 0
                );
                // Diagnostics: sample one row keys
                if (branchExternalData.length > 0) {
                    console.log(`   🟩 External sample keys:`, Object.keys(branchExternalData[0]));
                } else if (externalData.length > 0) {
                    console.log(`   🟨 External had ${externalData.length} rows but none matched entityUnit/name for ${branch.name}`);
                }
            } else {
                comparison.external.error = externalResponse.error;
                console.warn(`⚠️  External collections API error for ${branch.name}: ${externalResponse.error}`);
            }
            
            // Calculate discrepancy
            comparison.discrepancy.amount = comparison.internal.total - comparison.external.total;
            
            if (comparison.external.total > 0) {
                comparison.discrepancy.percentage = Math.abs(comparison.discrepancy.amount) / comparison.external.total;
            } else if (comparison.internal.total > 0) {
                comparison.discrepancy.percentage = 1; // 100% discrepancy
            }
            
            // Determine severity
            if (comparison.discrepancy.percentage >= this.config.criticalThreshold) {
                comparison.discrepancy.severity = 'CRITICAL';
            } else if (comparison.discrepancy.percentage >= this.config.warningThreshold) {
                comparison.discrepancy.severity = 'HIGH';
            } else if (comparison.discrepancy.percentage >= this.config.toleranceThreshold) {
                comparison.discrepancy.severity = 'MEDIUM';
            } else {
                comparison.discrepancy.severity = 'LOW';
            }
            
            comparison.status = 'completed';
            
        } catch (error) {
            comparison.error = error.message;
            comparison.status = 'failed';
            console.error(`❌ Collections comparison failed for ${branch.name}: ${error.message}`);
        }
        
        return comparison;
    }

    async compareDisbursements(date, branch) {
        console.log(`💰 Comparing disbursements for ${branch.name} on ${date}...`);
        
        const comparison = {
            branch: branch.name,
            entityUnit: branch.entityUnit,
            dataType: 'disbursements',
            date,
            internal: { count: 0, total: 0, data: [] },
            external: { count: 0, total: 0, data: [] },
            discrepancy: { amount: 0, percentage: 0, severity: 'LOW' },
            status: 'pending'
        };

        try {
            // Fetch internal disbursements data
            let internalTotal = 0;
            let internalCount = 0;
            let internalPayload = null;
            if (this.isToday(date)) {
                const internalUrl = `${this.dashboardUrl}/api/cashflow/live-kpis?branch=${encodeURIComponent(branch.name)}`;
                const internalResponse = await this.makeRequest(internalUrl);
                if (internalResponse.success) {
                    internalPayload = internalResponse.data || {};
                    internalCount = internalPayload.disbursementsToday ? 1 : 0;
                    internalTotal = parseFloat(internalPayload.disbursementsToday) || 0;
                    console.log(`   🟦 Internal live-kpis keys:`, Object.keys(internalPayload || {}));
                } else {
                    comparison.internal.error = internalResponse.error;
                }
            } else {
                const histUrl = `${this.dashboardUrl}/api/cashflow/historical?branch=${encodeURIComponent(branch.name)}&period=daily`;
                const histResp = await this.makeRequest(histUrl);
                if (histResp.success) {
                    const dataArr = Array.isArray(histResp.data) ? histResp.data : (Array.isArray(histResp.data?.data) ? histResp.data.data : []);
                    const targetShort = this.toShortUsDate(date);
                    const match = dataArr.find(entry => entry?.date === targetShort);
                    internalPayload = match || {};
                    internalTotal = parseFloat(match?.disbursements || 0) || 0;
                    internalCount = internalTotal > 0 ? 1 : 0;
                    console.log(`   🟦 Internal historical matched '${targetShort}': disbursements=${internalTotal}`);
                } else {
                    comparison.internal.error = histResp.error;
                }
            }
            
            // Fetch external disbursements data (authenticated Franchise POST with investorId, startDate, endDate)
            const externalResponse = await this.fetchFranchise('DisbursementsToday', date);
            
            comparison.internal.data = [internalPayload || {}];
            comparison.internal.count = internalCount;
            comparison.internal.total = internalTotal;
            
            if (externalResponse.success) {
                const externalData = Array.isArray(externalResponse.data) ? externalResponse.data : [];
                if (!Array.isArray(externalResponse.data)) {
                    console.warn(`DisbursementsToday payload is not an array for ${branch.name}. Keys:`, Object.keys(externalResponse.raw || {}));
                }
                // Filter external data by entityUnit first, then fallback to name
                const branchExternalData = externalData.filter(item => {
                    const unit = Number(item.unitId || item.entityUnit);
                    return (unit && unit === Number(branch.entityUnit)) || (item.branchName === branch.name || item.unitTitle === branch.name);
                });
                comparison.external.data = branchExternalData;
                comparison.external.count = branchExternalData.length;
                comparison.external.total = branchExternalData.reduce((sum, item) => 
                    sum + (parseFloat(item.disbursedAmount || item.transAmount || item.amount) || 0), 0
                );
                if (branchExternalData.length > 0) {
                    console.log(`   🟩 External sample keys:`, Object.keys(branchExternalData[0]));
                } else if (externalData.length > 0) {
                    console.log(`   🟨 External had ${externalData.length} rows but none matched entityUnit/name for ${branch.name}`);
                }
            } else {
                comparison.external.error = externalResponse.error;
                console.warn(`⚠️  External disbursements API error for ${branch.name}: ${externalResponse.error}`);
            }
            
            // Calculate discrepancy
            comparison.discrepancy.amount = comparison.internal.total - comparison.external.total;
            
            if (comparison.external.total > 0) {
                comparison.discrepancy.percentage = Math.abs(comparison.discrepancy.amount) / comparison.external.total;
            } else if (comparison.internal.total > 0) {
                comparison.discrepancy.percentage = 1; // 100% discrepancy
            }
            
            // Determine severity
            if (comparison.discrepancy.percentage >= this.config.criticalThreshold) {
                comparison.discrepancy.severity = 'CRITICAL';
            } else if (comparison.discrepancy.percentage >= this.config.warningThreshold) {
                comparison.discrepancy.severity = 'HIGH';
            } else if (comparison.discrepancy.percentage >= this.config.toleranceThreshold) {
                comparison.discrepancy.severity = 'MEDIUM';
            } else {
                comparison.discrepancy.severity = 'LOW';
            }
            
            comparison.status = 'completed';
            
        } catch (error) {
            comparison.error = error.message;
            comparison.status = 'failed';
            console.error(`❌ Disbursements comparison failed for ${branch.name}: ${error.message}`);
        }
        
        return comparison;
    }

    async compareBranch(date, branch) {
        console.log(`\n🔍 Processing ${branch.name} (${branch.entityUnit})...`);
        
        const branchResult = {
            branch: branch.name,
            entityUnit: branch.entityUnit,
            date,
            collections: null,
            disbursements: null,
            summary: {
                totalDiscrepancy: 0,
                maxSeverity: 'LOW',
                status: 'pending'
            }
        };

        try {
            // Run both comparisons in parallel
            const [collectionsResult, disbursementsResult] = await Promise.all([
                this.compareCollections(date, branch),
                this.compareDisbursements(date, branch)
            ]);
            
            branchResult.collections = collectionsResult;
            branchResult.disbursements = disbursementsResult;
            
            // Calculate summary
            branchResult.summary.totalDiscrepancy = 
                Math.abs(collectionsResult.discrepancy.amount) + 
                Math.abs(disbursementsResult.discrepancy.amount);
            
            // Determine max severity
            const severities = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];
            const collectionsIndex = severities.indexOf(collectionsResult.discrepancy.severity);
            const disbursementsIndex = severities.indexOf(disbursementsResult.discrepancy.severity);
            branchResult.summary.maxSeverity = severities[Math.max(collectionsIndex, disbursementsIndex)];
            
            branchResult.summary.status = 'completed';
            
            // Log summary
            console.log(`  📊 Collections: ${collectionsResult.internal.count} internal vs ${collectionsResult.external.count} external (${collectionsResult.discrepancy.severity})`);
            console.log(`  💰 Disbursements: ${disbursementsResult.internal.count} internal vs ${disbursementsResult.external.count} external (${disbursementsResult.discrepancy.severity})`);
            console.log(`  🎯 Total Discrepancy: KES ${branchResult.summary.totalDiscrepancy.toLocaleString()}`);
            
        } catch (error) {
            branchResult.summary.error = error.message;
            branchResult.summary.status = 'failed';
            console.error(`❌ Branch comparison failed for ${branch.name}: ${error.message}`);
        }
        
        return branchResult;
    }

    async generateComparisonReport() {
        const timestamp = new Date().toISOString();
        const filename = `external-internal-comparison-${this.results.summary.date || 'unknown'}-${timestamp.split('T')[0]}.html`;
        
        const criticalBranches = Object.values(this.results.branchResults)
            .filter(result => result.summary.maxSeverity === 'CRITICAL');
        
        const highSeverityBranches = Object.values(this.results.branchResults)
            .filter(result => result.summary.maxSeverity === 'HIGH');
        
        const html = `
<!DOCTYPE html>
<html>
<head>
    <meta charset="utf-8">
    <title>External/Internal Data Comparison Report</title>
    <style>
        body { font-family: system-ui, sans-serif; margin: 20px; background: #f5f5f5; }
        .container { max-width: 1400px; margin: 0 auto; }
        .header { background: linear-gradient(135deg, #2196f3, #1976d2); color: white; padding: 20px; border-radius: 8px; margin-bottom: 20px; }
        .alert { padding: 15px; margin: 15px 0; border-radius: 8px; }
        .alert-critical { background: #f8d7da; border: 2px solid #dc3545; color: #721c24; }
        .alert-high { background: #fff3e0; border: 2px solid #ff9800; color: #8b4513; }
        .alert-success { background: #d4edda; border: 2px solid #28a745; color: #155724; }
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
        .branch-section { background: white; margin: 20px 0; padding: 20px; border-radius: 8px; }
        .comparison-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; margin: 15px 0; }
        .data-card { background: #f8f9fa; padding: 15px; border-radius: 6px; }
        .discrepancy-highlight { background: #fff3e0; padding: 10px; border-left: 4px solid #ff9800; margin: 10px 0; }
    </style>
</head>
<body>
    <div class="container">
        <div class="header">
            <h1>🔄 External/Internal Data Comparison Report</h1>
            <p><strong>Date Analyzed:</strong> ${this.results.summary.date || 'N/A'}</p>
            <p><strong>Generated:</strong> ${timestamp}</p>
            <p><strong>Total Branches:</strong> ${this.results.summary.totalBranches}</p>
        </div>

        <div class="alert ${criticalBranches.length > 0 ? 'alert-critical' : highSeverityBranches.length > 0 ? 'alert-high' : 'alert-success'}">
            <h2>📊 Comparison Summary</h2>
            <p><strong>Successful Comparisons:</strong> ${this.results.summary.successfulComparisons}/${this.results.summary.totalBranches}</p>
            <p><strong>Critical Discrepancies:</strong> ${this.results.summary.criticalDiscrepancies}</p>
            <p><strong>Total Discrepancy Amount:</strong> KES ${this.results.summary.totalDiscrepancyAmount.toLocaleString()}</p>
        </div>

        <div class="metrics-grid">
            <div class="metric-card">
                <div class="metric-value">${this.results.summary.totalBranches}</div>
                <div class="metric-label">Total Branches</div>
            </div>
            <div class="metric-card">
                <div class="metric-value severity-critical">${criticalBranches.length}</div>
                <div class="metric-label">Critical Issues</div>
            </div>
            <div class="metric-card">
                <div class="metric-value severity-high">${highSeverityBranches.length}</div>
                <div class="metric-label">High Severity</div>
            </div>
            <div class="metric-card">
                <div class="metric-value">${this.results.summary.successfulComparisons}</div>
                <div class="metric-label">Successful Comparisons</div>
            </div>
        </div>

        <h2>📋 Branch Comparison Results</h2>
        <table>
            <thead>
                <tr>
                    <th>Branch</th>
                    <th>Collections (Internal/External)</th>
                    <th>Collections Discrepancy</th>
                    <th>Disbursements (Internal/External)</th>
                    <th>Disbursements Discrepancy</th>
                    <th>Max Severity</th>
                    <th>Total Discrepancy (KES)</th>
                </tr>
            </thead>
            <tbody>
                ${Object.values(this.results.branchResults).map(result => `
                    <tr>
                        <td><strong>${result.branch}</strong></td>
                        <td>${result.collections?.internal.count || 0} / ${result.collections?.external.count || 0}</td>
                        <td class="severity-${result.collections?.discrepancy.severity.toLowerCase() || 'low'}">
                            ${((result.collections?.discrepancy.percentage || 0) * 100).toFixed(2)}%
                        </td>
                        <td>${result.disbursements?.internal.count || 0} / ${result.disbursements?.external.count || 0}</td>
                        <td class="severity-${result.disbursements?.discrepancy.severity.toLowerCase() || 'low'}">
                            ${((result.disbursements?.discrepancy.percentage || 0) * 100).toFixed(2)}%
                        </td>
                        <td class="severity-${result.summary.maxSeverity.toLowerCase()}">${result.summary.maxSeverity}</td>
                        <td>${result.summary.totalDiscrepancy.toLocaleString()}</td>
                    </tr>
                `).join('')}
            </tbody>
        </table>

        ${criticalBranches.length > 0 ? `
        <h2>🚨 Critical Issues Requiring Attention</h2>
        ${criticalBranches.map(result => `
            <div class="branch-section">
                <h3>${result.branch} - CRITICAL DISCREPANCIES</h3>
                <div class="comparison-grid">
                    <div class="data-card">
                        <h4>📊 Collections</h4>
                        <p><strong>Internal:</strong> ${result.collections.internal.count} transactions, KES ${result.collections.internal.total.toLocaleString()}</p>
                        <p><strong>External:</strong> ${result.collections.external.count} transactions, KES ${result.collections.external.total.toLocaleString()}</p>
                        <div class="discrepancy-highlight">
                            <strong>Discrepancy:</strong> ${(result.collections.discrepancy.percentage * 100).toFixed(2)}% 
                            (KES ${Math.abs(result.collections.discrepancy.amount).toLocaleString()})
                        </div>
                    </div>
                    <div class="data-card">
                        <h4>💰 Disbursements</h4>
                        <p><strong>Internal:</strong> ${result.disbursements.internal.count} transactions, KES ${result.disbursements.internal.total.toLocaleString()}</p>
                        <p><strong>External:</strong> ${result.disbursements.external.count} transactions, KES ${result.disbursements.external.total.toLocaleString()}</p>
                        <div class="discrepancy-highlight">
                            <strong>Discrepancy:</strong> ${(result.disbursements.discrepancy.percentage * 100).toFixed(2)}% 
                            (KES ${Math.abs(result.disbursements.discrepancy.amount).toLocaleString()})
                        </div>
                    </div>
                </div>
            </div>
        `).join('')}
        ` : ''}

        <div style="margin-top: 40px; padding: 20px; background: white; border-radius: 8px;">
            <h2>📈 Analysis Configuration</h2>
            <p><strong>Tolerance Threshold:</strong> ${(this.config.toleranceThreshold * 100).toFixed(1)}%</p>
            <p><strong>Warning Threshold:</strong> ${(this.config.warningThreshold * 100).toFixed(1)}%</p>
            <p><strong>Critical Threshold:</strong> ${(this.config.criticalThreshold * 100).toFixed(1)}%</p>
            <p><strong>Analysis Timestamp:</strong> ${timestamp}</p>
        </div>
    </div>
</body>
</html>`;

        fs.writeFileSync(filename, html);
        console.log(`📄 Comparison report saved: ${filename}`);
        return filename;
    }

    async run(date, specificBranch = null) {
        try {
            console.log('🚀 Starting External/Internal Comparison for All Branches');
            console.log('=' .repeat(70));
            console.log(`📅 Date: ${date}`);
            if (specificBranch) {
                console.log(`🎯 Specific Branch: ${specificBranch}`);
            }
            console.log('=' .repeat(70));
            
            this.results.summary.date = date;
            // Ensure CEMES auth for external Franchise endpoints
            const loggedIn = await this.loginToCemes();
            if (!loggedIn) {
                console.warn('⚠️  Proceeding without CEMES auth; external data may fail');
            }
            
            // Get all branches
            const allBranches = await this.getAllBranches();
            
            // Filter to specific branch if requested
            const branchesToProcess = specificBranch 
                ? allBranches.filter(branch => 
                    branch.name.toLowerCase().includes(specificBranch.toLowerCase()) ||
                    branch.entityUnit.toString() === specificBranch
                  )
                : allBranches;
            
            if (branchesToProcess.length === 0) {
                throw new Error(`No branches found${specificBranch ? ` matching "${specificBranch}"` : ''}`);
            }
            
            console.log(`\n🎯 Processing ${branchesToProcess.length} branches...\n`);
            this.results.summary.totalBranches = branchesToProcess.length;
            
            // Process branches with controlled concurrency (5 at a time)
            const batchSize = 5;
            for (let i = 0; i < branchesToProcess.length; i += batchSize) {
                const batch = branchesToProcess.slice(i, i + batchSize);
                console.log(`\n📦 Processing batch ${Math.floor(i/batchSize) + 1}/${Math.ceil(branchesToProcess.length/batchSize)}...`);
                
                const batchResults = await Promise.all(
                    batch.map(branch => this.compareBranch(date, branch))
                );
                
                // Store results
                for (const result of batchResults) {
                    this.results.branchResults[result.branch] = result;
                    
                    if (result.summary.status === 'completed') {
                        this.results.summary.successfulComparisons++;
                        this.results.summary.totalDiscrepancyAmount += result.summary.totalDiscrepancy;
                        
                        if (result.summary.maxSeverity === 'CRITICAL') {
                            this.results.summary.criticalDiscrepancies++;
                        }
                    } else {
                        this.results.summary.failedComparisons++;
                        this.results.errors.push({
                            branch: result.branch,
                            error: result.summary.error
                        });
                    }
                }
                
                // Brief pause between batches
                if (i + batchSize < branchesToProcess.length) {
                    await new Promise(resolve => setTimeout(resolve, 1000));
                }
            }
            
            // Generate report
            const reportFile = await this.generateComparisonReport();
            
            // Print final summary
            console.log('\n' + '=' .repeat(70));
            console.log('✅ External/Internal Comparison Complete!');
            console.log(`📊 Branches Processed: ${this.results.summary.successfulComparisons}/${this.results.summary.totalBranches}`);
            console.log(`🚨 Critical Discrepancies: ${this.results.summary.criticalDiscrepancies}`);
            console.log(`💰 Total Discrepancy Amount: KES ${this.results.summary.totalDiscrepancyAmount.toLocaleString()}`);
            console.log(`📄 Report saved: ${reportFile}`);
            
            if (this.results.errors.length > 0) {
                console.log(`\n⚠️  Errors encountered:`);
                this.results.errors.forEach(error => {
                    console.log(`   - ${error.branch}: ${error.error}`);
                });
            }
            
            console.log('=' .repeat(70));
            
            return this.results;
            
        } catch (error) {
            console.error('❌ Comparison failed:', error);
            throw error;
        }
    }
}

// CLI execution
if (process.argv[1].endsWith('external-internal-comparison-all-branches.js')) {
    const date = process.argv[2] || new Date().toISOString().split('T')[0];
    const specificBranch = process.argv[3] || null;
    
    const comparison = new ExternalInternalComparison();
    comparison.run(date, specificBranch).catch(console.error);
}

export default ExternalInternalComparison;
