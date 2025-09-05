# Data Integrity Test Plan for Investor Dashboard

## Executive Summary

This document outlines a comprehensive testing strategy for three critical investor-facing endpoints that pose significant financial and legal risks if data integrity is compromised. The tests cover data consistency, calculation accuracy, and error handling across multiple data sources.

## Critical Endpoints Under Test

### 1. Cashflow Endpoint (`/api/cashflow/*`)
- **Primary Data Sources**: CEMES API (collections, disbursements) + Local D1 Database
- **Risk Level**: HIGH - Direct financial reporting to investors
- **Known Issues**: Closing/opening balance mismatches, API fallback logic

### 2. Dashboard Metrics (`/api/dashboard/metrics`)
- **Primary Data Sources**: Local Database → CEMES API fallback
- **Risk Level**: HIGH - Key performance indicators for investors
- **Known Issues**: Currency formatting discrepancies, branch filtering inconsistencies

### 3. Withdrawals Data (`/api/cemes/withdrawals-*`)
- **Primary Data Sources**: CEMES API with aggressive corruption filtering
- **Risk Level**: CRITICAL - Known data corruption issues
- **Known Issues**: Specific corrupted amount (367,079,994.4 KES), problematic dates (July 8-28, 2025)

## Identified Data Integrity Vulnerabilities

### A. Data Source Inconsistencies
1. **Multiple calculation methods** for the same metrics across endpoints
2. **Cache vs live data discrepancies** - stale cache may show outdated values
3. **Branch filtering differences** - inconsistent branch parameter handling
4. **API fallback logic** - estimated values when APIs fail

### B. Known Data Corruption
1. **Withdrawal corruption**: Specific amount of 367,079,994.4 KES
2. **Problematic date range**: July 8-28, 2025 with corrupted withdrawal data
3. **Unreasonable amounts**: Safeguards for values > 100M KES may not be sufficient

### C. Calculation Risks
1. **Closing balance integrity**: Historical closing ≠ live opening balances
2. **Currency formatting**: K/M notation may mask precision errors
3. **Transaction charges**: Multiple sources for the same charges
4. **Net cash flow**: Inconsistent calculation formulas

## Test Categories

### 1. Data Consistency Tests
- Cross-endpoint value comparison
- Database vs API data validation
- Cache vs live data verification
- Branch-filtered vs aggregate data consistency

### 2. Calculation Accuracy Tests
- Net cash flow formula validation
- Currency formatting precision
- Transaction charge calculations
- Balance continuity verification

### 3. Corruption Detection Tests
- Known corrupted value detection
- Unreasonable amount identification
- Date range validation
- Data filtering effectiveness

### 4. Error Handling Tests
- API failure scenarios
- Database unavailability
- Network timeout handling
- Fallback data accuracy

### 5. Business Logic Tests
- Investor data isolation
- Branch access controls
- Date range boundaries
- Real-time data freshness

## Test Execution Plan

### Phase 1: Data Source Validation
1. Verify CEMES API authentication and access
2. Test database connectivity and data availability
3. Validate branch filtering across all endpoints
4. Check cache invalidation logic

### Phase 2: Cross-Endpoint Consistency
1. Compare collections/disbursements across endpoints
2. Verify withdrawal amounts match across different APIs
3. Test metric calculations for consistency
4. Validate opening/closing balance continuity

### Phase 3: Corruption Detection
1. Test known corrupted value filtering
2. Verify problematic date handling
3. Test unreasonable amount safeguards
4. Validate data sanitization effectiveness

### Phase 4: Edge Case Testing
1. Test API failure scenarios
2. Verify fallback data accuracy
3. Test extreme date ranges
4. Validate large transaction handling

## Success Criteria

### Critical Requirements (Must Pass)
- No discrepancies > 1% between endpoints for same data
- Zero instances of known corrupted values in responses
- Consistent handling of problematic dates
- Accurate fallback data when APIs unavailable

### Warning Level (Should Investigate)
- Discrepancies between 0.1% - 1%
- Cache data older than 5 minutes
- Missing transaction charges
- Formatting inconsistencies

### Monitoring Requirements
- Real-time validation of data integrity
- Automated alerts for corruption detection
- Daily reconciliation reports
- Investor-facing data audit trail

## Risk Mitigation

### Immediate Actions Required
1. Implement real-time data validation
2. Add cross-endpoint consistency checks
3. Enhanced corruption detection
4. Audit trail for all investor data

### Long-term Improvements
1. Single source of truth for calculations
2. Unified data access layer
3. Automated reconciliation processes
4. Enhanced error reporting and recovery 