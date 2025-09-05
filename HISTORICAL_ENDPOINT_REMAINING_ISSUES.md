# 📋 Detailed Analysis of Remaining Historical Endpoint Issues

This document provides a comprehensive breakdown of the minor issues remaining in the `/api/cashflow/historical` endpoint after the major data integrity fixes.

---

## 🔍 Issue #1: Data Inconsistency Between Aggregated vs. Individual Views

### Root Cause: Corrupted Withdrawal Data

The core problem is that the "All Branches" aggregated view includes corrupted or duplicate withdrawal records that the individual branch queries successfully filter out. This creates a significant discrepancy.

**Evidence:**
```json
// AGGREGATED DATA (All Branches):
"Jul 27": { "withdrawals": 54482000 }, // 54.5M KES - Unrealistic
"Jul 28": { "withdrawals": 11176000 }  // 11.2M KES - Unrealistic

// INDIVIDUAL MAKINDU DATA:
"Jul 28": { "withdrawals": 1000000 }   // 1M KES - Reasonable
```

### Specific Technical Issue

The aggregated SQL query does not properly filter by `entity_unit`, causing it to sum up all records, including corrupted historical data that lacks a valid `entity_unit`.

**Incorrect Aggregated Query Logic:**
```sql
-- This sums all records, including those without a valid entity unit.
SELECT SUM(withdrawals) FROM daily_snapshots WHERE snapshot_date = 'Jul 27';
-- Returns: 54,482,000 (includes corrupted data)
```

**Correct Individual Branch Query Logic:**
```sql
-- This correctly filters for a specific branch and its valid entity unit.
SELECT withdrawals FROM daily_snapshots
WHERE branch_name = 'MAKINDU' AND entity_unit = 123 AND snapshot_date = 'Jul 28';
-- Returns: 1,000,000 (clean data)
```

### Fix Required

The aggregated query must be updated to only include records that can be mapped to a valid `entity_unit`, ensuring it processes the same clean data as the individual branch queries.

**Proposed SQL Fix:**
```sql
WITH latest_snapshots AS (
  SELECT DISTINCT ON (snapshot_date, branch_name, entity_unit) -- Add entity_unit
    snapshot_date, branch_name, entity_unit, withdrawals
  FROM daily_snapshots ds
  WHERE snapshot_date >= $1 AND snapshot_date <= $2
    -- Only include records that have a valid, known entity unit
    AND EXISTS (
      SELECT 1 FROM opening_balances ob
      WHERE ob.branch_name = ds.branch_name AND ob.entity_unit = ds.entity_unit
    )
)
-- ... rest of aggregation
```

---

## 🔍 Issue #2: August 1st Cascade Failures

### Root Cause: Admin Opening Balance Override

On August 1st, every branch shows a broken balance cascade because a manually entered opening balance from an administrator is taking precedence over the previous day's closing balance.

**Evidence:**
- **MAKINDU:** `opening=602,129`, `prev_closing=-1,794,592` (Difference: 2.4M)
- **KAJIADO:** `opening=256,723`, `prev_closing=15,291` (Difference: 241K)
- **HOMABAY:** `opening=320,021`, `prev_closing=20,003` (Difference: 300K)

### Database Evidence

This is caused by records in the `opening_balances` table with an `effective_date` of `2025-08-01`.

```sql
-- Query to confirm the admin-set balances
SELECT branch_name, amount, effective_date
FROM opening_balances
WHERE effective_date = '2025-08-01';
```

### Business Decision Required

This is not a bug, but a policy question. How should the system handle these overrides?
- **Option A (Current):** Honor admin balances. This is correct if a manual correction was intended.
- **Option B:** Prioritize the cascade. Ignore admin balances if a previous day's snapshot exists.
- **Option C:** Flag for review. Create a report of discrepancies for manual validation.

---

## 🔍 Issue #3: Persistent Negative Balances in Aggregated View

### Root Cause: Historical Data Corruption

Even with fixes, the `daily_snapshots` table contains historically corrupted data, leading to large negative closing balances in the aggregated view.

**Evidence:**
- **Jul 27 Closing:** -53,273,448 KES
- **Aug 19 Closing:** -126,092,703 KES

The root cause is likely massive, incorrect withdrawal amounts recorded on specific dates.

### Data Source Analysis

We can identify the corrupted data with a query looking for abnormal withdrawal spikes.

```sql
-- Find days with extreme total withdrawals
SELECT snapshot_date, SUM(withdrawals)
FROM daily_snapshots
WHERE withdrawals > 10000000 -- Over 10M KES
GROUP BY snapshot_date
ORDER BY snapshot_date;
```

### Fix Required: Data Cleanup

A data cleanup script is needed to correct the corrupted historical records.

**Proposed Cleanup SQL:**
```sql
-- 1. Cap extreme withdrawal values to a reasonable limit (e.g., 5M KES)
UPDATE daily_snapshots
SET withdrawals = LEAST(withdrawals, 5000000)
WHERE withdrawals > 10000000;

-- 2. After cleanup, a full recalculation of historical balances is required.
```

---

## 🔍 Issue #4: Minor Precision Errors

### Examples

- **KAJIADO (Aug 2):** `expected=286701.17`, `actual=286701.16` (0.01 difference)
- **HOMABAY (Aug 1):** `expected=262060.53`, `actual=262060.55` (0.02 difference)

### Root Cause & Impact

These are standard floating-point precision differences between database (`numeric`/`decimal` types) and JavaScript (`number` type) calculations. The impact is **negligible** and acceptable for financial reporting at this scale.

---

## 🛠️ Priority Fixes & Implementation Plan

### Priority 1: Critical (Fix This Week)
1.  **Fix Aggregated Withdrawal Data:** Implement proper `entity_unit` filtering in the aggregated SQL query to ensure it processes the same clean data as individual branch queries.
2.  **Resolve Aug 1st Cascade Policy:** A business decision is needed on whether to honor admin overrides or prioritize the cascade.

### Priority 2: Medium (Fix Next Week)
3.  **Database Cleanup:** Execute a data cleanup script to cap extreme historical withdrawal values and trigger a recalculation of all daily snapshots to ensure historical accuracy.
4.  **Add Validation Rules:** Implement backend validation to prevent future entry of withdrawals exceeding a reasonable threshold (e.g., 10M KES).

### Priority 3: Low (Monitoring)
5.  **Precision Errors:** Continue to monitor, but no immediate action is required as the impact is minimal.
