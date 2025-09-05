#!/usr/bin/env node

/**
 * CRITICAL DATA INTEGRITY TEST SUITE
 * 
 * This script performs comprehensive data integrity validation for investor-facing endpoints.
 * ANY FAILURES in these tests represent potential financial misrepresentation to investors.
 */

const https = require('https');
const http = require('http');

class DataIntegrityTester {
    constructor(baseUrl) {
        this.baseUrl = baseUrl || 'http://localhost:8788';
        this.testResults = {
            passed: 0,
            failed: 0,
            warnings: 0,
            critical: [],
            errors: [],
            warnings_list: []
        };
        this.knownCorruptedAmount = 367079994.4;
        this.maxReasonableDaily = 100000000; // 100M KES
        this.problematicDates = [
            '2025-07-08', '2025-07-09', '2025-07-10', '2025-07-11', '2025-07-12',
            '2025-07-13', '2025-07-14', '2025-07-15', '2025-07-16', '2025-07-17',
            '2025-07-18', '2025-07-19', '2025-07-20', '2025-07-21', '2025-07-22',
            '2025-07-23', '2025-07-24', '2025-07-25', '2025-07-26', '2025-07-27', '2025-07-28'
        ];
    }

    async makeRequest(endpoint, headers = {}) {
        return new Promise((resolve, reject) => {
            const url = `${this.baseUrl}${endpoint}`;
            const options = {
                headers: {
                    'X-Admin-Auth': 'true',
                    'Accept': 'application/json',
                    ...headers
                }
            };

            const client = url.startsWith('https') ? https : http;
            
            client.get(url, options, (res) => {
                let data = '';
                res.on('data', (chunk) => data += chunk);
                res.on('end', () => {
                    try {
                        const parsed = JSON.parse(data);
                        resolve({ status: res.statusCode, data: parsed, headers: res.headers });
                    } catch (e) {
                        reject(new Error(`Failed to parse JSON: ${e.message}`));
                    }
                });
            }).on('error', reject);
        });
    }

    logTest(name, status, details = '') {
        const statusEmoji = status === 'PASS' ? '✅' : status === 'FAIL' ? '❌' : '⚠️';
        console.log(`${statusEmoji} ${name}: ${status} ${details}`);
        
        if (status === 'PASS') this.testResults.passed++;
        else if (status === 'FAIL') {
            this.testResults.failed++;
            this.testResults.errors.push(`${name}: ${details}`);
        } else {
            this.testResults.warnings++;
            this.testResults.warnings_list.push(`${name}: ${details}`);
        }
    }

    logCritical(issue) {
        console.log(`🚨 CRITICAL: ${issue}`);
        this.testResults.critical.push(issue);
    }

    async testEndpointAvailability() {
        console.log('\n📡 Testing Endpoint Availability...');
        
        const endpoints = [
            '/api/cashflow/live-kpis',
            '/api/cashflow/historical',
            '/api/dashboard/metrics',
            '/api/cemes/withdrawals-hybrid',
            '/api/cemes/withdrawals-daily'
        ];

        for (const endpoint of endpoints) {
            try {
                const response = await this.makeRequest(endpoint);
                if (response.status === 200) {
                    this.logTest(`Endpoint ${endpoint}`, 'PASS', `Status: ${response.status}`);
                } else {
                    this.logTest(`Endpoint ${endpoint}`, 'FAIL', `Status: ${response.status}`);
                }
            } catch (error) {
                this.logTest(`Endpoint ${endpoint}`, 'FAIL', `Error: ${error.message}`);
            }
        }
    }

    async testDataConsistency() {
        console.log('\n🔍 Testing Cross-Endpoint Data Consistency...');

        try {
            // Fetch data from multiple endpoints
            const [liveKpis, metrics, withdrawalsHybrid, withdrawalsDaily] = await Promise.all([
                this.makeRequest('/api/cashflow/live-kpis'),
                this.makeRequest('/api/dashboard/metrics'),
                this.makeRequest('/api/cemes/withdrawals-hybrid'),
                this.makeRequest('/api/cemes/withdrawals-daily')
            ]);

            // Test 1: Collections consistency between live KPIs and dashboard metrics
            if (liveKpis.data?.collectionsToday && metrics.data?.todaysCollections) {
                const kpisCollections = liveKpis.data.collectionsToday;
                const metricsCollections = this.parseFormattedAmount(metrics.data.todaysCollections);
                
                const discrepancy = Math.abs(kpisCollections - metricsCollections) / Math.max(kpisCollections, metricsCollections) * 100;
                
                if (discrepancy > 1) {
                    this.logCritical(`Collections mismatch: KPIs=${kpisCollections}, Metrics=${metricsCollections} (${discrepancy.toFixed(2)}% difference)`);
                } else if (discrepancy > 0.1) {
                    this.logTest('Collections Consistency', 'WARN', `${discrepancy.toFixed(2)}% difference`);
                } else {
                    this.logTest('Collections Consistency', 'PASS', `${discrepancy.toFixed(4)}% difference`);
                }
            }

            // Test 2: Disbursements consistency
            if (liveKpis.data?.disbursementsToday && metrics.data?.todaysDisbursements) {
                const kpisDisbursements = liveKpis.data.disbursementsToday;
                const metricsDisbursements = this.parseFormattedAmount(metrics.data.todaysDisbursements);
                
                const discrepancy = Math.abs(kpisDisbursements - metricsDisbursements) / Math.max(kpisDisbursements, metricsDisbursements) * 100;
                
                if (discrepancy > 1) {
                    this.logCritical(`Disbursements mismatch: KPIs=${kpisDisbursements}, Metrics=${metricsDisbursements} (${discrepancy.toFixed(2)}% difference)`);
                } else if (discrepancy > 0.1) {
                    this.logTest('Disbursements Consistency', 'WARN', `${discrepancy.toFixed(2)}% difference`);
                } else {
                    this.logTest('Disbursements Consistency', 'PASS', `${discrepancy.toFixed(4)}% difference`);
                }
            }

            // Test 3: Withdrawals data consistency between hybrid and daily endpoints
            if (Array.isArray(withdrawalsHybrid.data) && Array.isArray(withdrawalsDaily.data)) {
                const hybridTotal = withdrawalsHybrid.data.reduce((sum, w) => sum + (w.amount || 0), 0);
                const dailyTotal = withdrawalsDaily.data.reduce((sum, w) => sum + (parseFloat(w.amount) || 0), 0);
                
                if (hybridTotal !== dailyTotal) {
                    this.logTest('Withdrawals Endpoints Consistency', 'WARN', `Hybrid=${hybridTotal}, Daily=${dailyTotal}`);
                } else {
                    this.logTest('Withdrawals Endpoints Consistency', 'PASS', `Both return ${hybridTotal}`);
                }
            }

        } catch (error) {
            this.logTest('Data Consistency Tests', 'FAIL', error.message);
        }
    }

    async testCorruptionDetection() {
        console.log('\n🛡️ Testing Corruption Detection and Filtering...');

        try {
            // Test withdrawals for known corruption
            const withdrawalsHybrid = await this.makeRequest('/api/cemes/withdrawals-hybrid');
            const withdrawalsDaily = await this.makeRequest('/api/cemes/withdrawals-daily');

            const testWithdrawals = (data, source) => {
                if (!Array.isArray(data)) {
                    this.logTest(`${source} Withdrawals Format`, 'FAIL', 'Not an array');
                    return;
                }

                let corruptedFound = 0;
                let unreasonableAmounts = 0;
                let negativeAmounts = 0;

                for (const withdrawal of data) {
                    const amount = parseFloat(withdrawal.amount) || 0;
                    
                    // Check for known corrupted amount
                    if (Math.abs(amount - this.knownCorruptedAmount) < 1) {
                        corruptedFound++;
                    }
                    
                    // Check for unreasonable amounts
                    if (amount > this.maxReasonableDaily) {
                        unreasonableAmounts++;
                    }
                    
                    // Check for negative amounts
                    if (amount < 0) {
                        negativeAmounts++;
                    }
                }

                if (corruptedFound > 0) {
                    this.logCritical(`${source}: Found ${corruptedFound} instances of known corrupted amount (${this.knownCorruptedAmount})`);
                } else {
                    this.logTest(`${source} Corrupted Amount Filter`, 'PASS', 'No known corrupted amounts found');
                }

                if (unreasonableAmounts > 0) {
                    this.logCritical(`${source}: Found ${unreasonableAmounts} unreasonable amounts (>${this.maxReasonableDaily})`);
                } else {
                    this.logTest(`${source} Reasonable Amount Filter`, 'PASS', 'All amounts within reasonable limits');
                }

                if (negativeAmounts > 0) {
                    this.logCritical(`${source}: Found ${negativeAmounts} negative amounts`);
                } else {
                    this.logTest(`${source} Negative Amount Filter`, 'PASS', 'No negative amounts found');
                }
            };

            testWithdrawals(withdrawalsHybrid.data, 'Hybrid');
            testWithdrawals(withdrawalsDaily.data, 'Daily');

        } catch (error) {
            this.logTest('Corruption Detection Tests', 'FAIL', error.message);
        }
    }

    async testCalculationAccuracy() {
        console.log('\n🧮 Testing Calculation Accuracy...');

        try {
            const liveKpis = await this.makeRequest('/api/cashflow/live-kpis');
            
            if (liveKpis.data) {
                const { collectionsToday, disbursementsToday, transactionCharges, netCashFlow } = liveKpis.data;
                
                // Test net cash flow calculation
                const expectedNetCashFlow = collectionsToday - disbursementsToday - (transactionCharges || 0);
                const actualNetCashFlow = netCashFlow;
                
                if (Math.abs(expectedNetCashFlow - actualNetCashFlow) > 0.01) {
                    this.logCritical(`Net cash flow calculation error: Expected=${expectedNetCashFlow}, Actual=${actualNetCashFlow}`);
                } else {
                    this.logTest('Net Cash Flow Calculation', 'PASS', `${actualNetCashFlow} matches expected`);
                }

                // Test for reasonable values
                if (collectionsToday < 0) {
                    this.logCritical(`Negative collections: ${collectionsToday}`);
                } else {
                    this.logTest('Collections Validation', 'PASS', `${collectionsToday} is positive`);
                }

                if (disbursementsToday < 0) {
                    this.logCritical(`Negative disbursements: ${disbursementsToday}`);
                } else {
                    this.logTest('Disbursements Validation', 'PASS', `${disbursementsToday} is positive`);
                }
            }

        } catch (error) {
            this.logTest('Calculation Accuracy Tests', 'FAIL', error.message);
        }
    }

    async testBranchFiltering() {
        console.log('\n🏢 Testing Branch Filtering Consistency...');

        try {
            // Test with a specific branch (using KWALE as example)
            const branchName = 'KWALE';
            
            const [allBranchesKpis, singleBranchKpis, allBranchesMetrics, singleBranchMetrics] = await Promise.all([
                this.makeRequest('/api/cashflow/live-kpis'),
                this.makeRequest(`/api/cashflow/live-kpis?branch=${encodeURIComponent(branchName)}`),
                this.makeRequest('/api/dashboard/metrics'),
                this.makeRequest(`/api/dashboard/metrics?branch=${encodeURIComponent(branchName)}`)
            ]);

            // Validate that branch-filtered data is subset of all branches
            if (singleBranchKpis.data && allBranchesKpis.data) {
                const singleCollections = singleBranchKpis.data.collectionsToday || 0;
                const allCollections = allBranchesKpis.data.collectionsToday || 0;
                
                if (singleCollections > allCollections) {
                    this.logCritical(`Branch filtering error: ${branchName} collections (${singleCollections}) > all branches (${allCollections})`);
                } else {
                    this.logTest('Branch Filtering - Collections', 'PASS', `${branchName}: ${singleCollections} <= All: ${allCollections}`);
                }
            }

            // Test withdrawals branch filtering
            const allWithdrawals = await this.makeRequest('/api/cemes/withdrawals-hybrid');
            
            if (Array.isArray(allWithdrawals.data)) {
                const branchWithdrawals = allWithdrawals.data.filter(w => w.branchName === branchName);
                const branchTotal = branchWithdrawals.reduce((sum, w) => sum + (w.amount || 0), 0);
                const allTotal = allWithdrawals.data.reduce((sum, w) => sum + (w.amount || 0), 0);
                
                if (branchTotal > allTotal) {
                    this.logCritical(`Branch filtering error: ${branchName} withdrawals (${branchTotal}) > all branches (${allTotal})`);
                } else {
                    this.logTest('Branch Filtering - Withdrawals', 'PASS', `${branchName}: ${branchTotal} <= All: ${allTotal}`);
                }
            }

        } catch (error) {
            this.logTest('Branch Filtering Tests', 'FAIL', error.message);
        }
    }

    async testDataFreshness() {
        console.log('\n⏰ Testing Data Freshness...');

        try {
            const liveKpis = await this.makeRequest('/api/cashflow/live-kpis');
            
            // Check if response includes timestamp or caching headers
            if (liveKpis.headers['cache-control']) {
                this.logTest('Cache Control Headers', 'PASS', `Found: ${liveKpis.headers['cache-control']}`);
            } else {
                this.logTest('Cache Control Headers', 'WARN', 'No cache control headers found');
            }

            // Test response time (should be reasonable for investor dashboard)
            const startTime = Date.now();
            await this.makeRequest('/api/dashboard/metrics');
            const responseTime = Date.now() - startTime;
            
            if (responseTime > 5000) {
                this.logTest('Response Time', 'WARN', `${responseTime}ms (slow for investor dashboard)`);
            } else {
                this.logTest('Response Time', 'PASS', `${responseTime}ms`);
            }

        } catch (error) {
            this.logTest('Data Freshness Tests', 'FAIL', error.message);
        }
    }

    parseFormattedAmount(formattedStr) {
        if (!formattedStr) return 0;
        
        const str = formattedStr.toString().replace(/[KES,\s]/g, '');
        
        if (str.endsWith('M')) {
            return parseFloat(str.slice(0, -1)) * 1000000;
        } else if (str.endsWith('K')) {
            return parseFloat(str.slice(0, -1)) * 1000;
        } else {
            return parseFloat(str) || 0;
        }
    }

    async runAllTests() {
        console.log('🚨 CRITICAL INVESTOR DATA INTEGRITY TEST SUITE');
        console.log('=' .repeat(60));
        console.log('Testing endpoints:', this.baseUrl);
        console.log('Started at:', new Date().toISOString());
        console.log('');

        await this.testEndpointAvailability();
        await this.testDataConsistency();
        await this.testCorruptionDetection();
        await this.testCalculationAccuracy();
        await this.testBranchFiltering();
        await this.testDataFreshness();

        this.generateReport();
    }

    generateReport() {
        console.log('\n' + '=' .repeat(60));
        console.log('📊 DATA INTEGRITY TEST RESULTS');
        console.log('=' .repeat(60));
        
        console.log(`✅ Tests Passed: ${this.testResults.passed}`);
        console.log(`❌ Tests Failed: ${this.testResults.failed}`);
        console.log(`⚠️  Warnings: ${this.testResults.warnings}`);
        console.log(`🚨 Critical Issues: ${this.testResults.critical.length}`);
        
        if (this.testResults.critical.length > 0) {
            console.log('\n🚨 CRITICAL ISSUES REQUIRING IMMEDIATE ATTENTION:');
            this.testResults.critical.forEach((issue, i) => {
                console.log(`${i + 1}. ${issue}`);
            });
        }

        if (this.testResults.errors.length > 0) {
            console.log('\n❌ FAILED TESTS:');
            this.testResults.errors.forEach((error, i) => {
                console.log(`${i + 1}. ${error}`);
            });
        }

        if (this.testResults.warnings_list.length > 0) {
            console.log('\n⚠️  WARNINGS:');
            this.testResults.warnings_list.forEach((warning, i) => {
                console.log(`${i + 1}. ${warning}`);
            });
        }

        const totalTests = this.testResults.passed + this.testResults.failed + this.testResults.warnings;
        const successRate = totalTests > 0 ? (this.testResults.passed / totalTests * 100).toFixed(1) : 0;
        
        console.log(`\n📈 SUCCESS RATE: ${successRate}%`);
        
        if (this.testResults.critical.length > 0) {
            console.log('\n🚨 INVESTOR SAFETY WARNING: Critical data integrity issues detected!');
            console.log('   Immediate action required before serving data to investors.');
        } else if (this.testResults.failed > 0) {
            console.log('\n⚠️  Data integrity issues detected. Review required.');
        } else {
            console.log('\n✅ All critical data integrity checks passed.');
        }
        
        console.log('\nCompleted at:', new Date().toISOString());
    }
}

// Run the tests
const baseUrl = process.argv[2] || 'http://localhost:8788';
const tester = new DataIntegrityTester(baseUrl);

tester.runAllTests().catch(error => {
    console.error('🚨 CRITICAL ERROR: Test suite failed to run:', error);
    process.exit(1);
}); 