# Opening Balance System - Comprehensive Fix Plan

## Executive Summary
The Opening Balance system has critical issues that prevent accurate cash flow calculations. The system fails to properly cascade daily closing balances as the next day's opening balance, leading to incorrect financial reporting.

## Critical Issues Identified

### 1. **Broken Opening Balance Calculation Chain**
- **Issue**: The `calculateDynamicOpeningBalance` function only retrieves the admin-set opening balance, not the previous day's closing balance
- **Impact**: Opening balance remains static instead of reflecting daily cash flow changes
- **Location**: `/functions/_shared/storage.ts` lines 339-363

### 2. **Incomplete Daily Snapshot Process**
- **Issue**: Daily snapshots store closing balances but don't use them for the next day's opening balance
- **Impact**: Each day starts with the original opening balance instead of yesterday's closing
- **Location**: `/functions/scheduled/auto-update.ts` lines 305-329

### 3. **Missing Recalculation Logic**
- **Issue**: The recalculate-historical endpoint is a stub that doesn't perform any calculations
- **Impact**: Admin cannot fix historical data after changing opening balances
- **Location**: `/functions/api/admin/recalculate-historical.ts`

### 4. **Incomplete Cash Flow Formula**
- **Issue**: Withdrawals are fetched but not consistently included in calculations
- **Impact**: Closing balance calculations are incorrect
- **Formula Should Be**: `Opening Balance + Collections - Disbursements - Withdrawals - Transaction Charges = Closing Balance`

### 5. **Data Consistency Issues**
- **Issue**: Multiple storage backends (D1, PostgreSQL) with inconsistent implementations
- **Impact**: Different results depending on which storage is used

## Comprehensive Fix Implementation

### Phase 1: Fix Opening Balance Calculation (Priority: CRITICAL)

#### 1.1 Update Dynamic Opening Balance Calculation
```typescript
// storage.ts - calculateDynamicOpeningBalance method
async calculateDynamicOpeningBalance(branchName: string, entityUnit: number, targetDate: Date): Promise<number> {
  const targetDateStr = targetDate.toISOString().split('T')[0];
  const previousDate = new Date(targetDate);
  previousDate.setDate(previousDate.getDate() - 1);
  const previousDateStr = previousDate.toISOString().split('T')[0];

  // First, check if we have a closing balance from the previous day
  const previousSnapshot = await this.db.select().from(dailySnapshotLog)
    .where(and(
      eq(dailySnapshotLog.branchName, branchName),
      eq(dailySnapshotLog.entityUnit, entityUnit),
      eq(dailySnapshotLog.snapshotDate, previousDateStr)
    ))
    .orderBy(desc(dailySnapshotLog.createdAt))
    .limit(1)
    .get();

  if (previousSnapshot && previousSnapshot.closingBalance != null) {
    return parseFloat(previousSnapshot.closingBalance);
  }

  // If no previous snapshot, find the most recent opening balance set by admin
  const openingBalance = await this.db.select().from(openingBalances)
    .where(and(
      eq(openingBalances.branchName, branchName),
      eq(openingBalances.entityUnit, entityUnit),
      lte(openingBalances.effectiveDate, Math.floor(targetDate.getTime() / 1000))
    ))
    .orderBy(desc(openingBalances.effectiveDate))
    .limit(1)
    .get();

  if (openingBalance) {
    // If we have an opening balance but it's not from yesterday,
    // we need to calculate forward from that date
    const effectiveDate = new Date(openingBalance.effectiveDate * 1000);
    if (effectiveDate < previousDate) {
      return await this.calculateCumulativeBalance(
        branchName, 
        entityUnit, 
        effectiveDate, 
        targetDate, 
        openingBalance.amount
      );
    }
    return openingBalance.amount;
  }

  return 0;
}
```

#### 1.2 Add Cumulative Balance Calculation
```typescript
async calculateCumulativeBalance(
  branchName: string,
  entityUnit: number,
  startDate: Date,
  endDate: Date,
  startingBalance: number
): Promise<number> {
  let balance = startingBalance;
  const currentDate = new Date(startDate);
  
  while (currentDate < endDate) {
    const dateStr = currentDate.toISOString().split('T')[0];
    
    // Check for existing snapshot
    const snapshot = await this.db.select().from(dailySnapshotLog)
      .where(and(
        eq(dailySnapshotLog.branchName, branchName),
        eq(dailySnapshotLog.entityUnit, entityUnit),
        eq(dailySnapshotLog.snapshotDate, dateStr)
      ))
      .get();
    
    if (snapshot) {
      balance = parseFloat(snapshot.closingBalance);
    } else {
      // Calculate from raw transactions
      const dayStart = new Date(currentDate);
      dayStart.setHours(0, 0, 0, 0);
      const dayEnd = new Date(currentDate);
      dayEnd.setHours(23, 59, 59, 999);
      
      const [collections, disbursements, withdrawals] = await Promise.all([
        this.getCollections(dayStart, dayEnd, branchName),
        this.getDisbursements(dayStart, dayEnd, branchName),
        this.getWithdrawals(dayStart, dayEnd, branchName)
      ]);
      
      const collectionsTotal = collections.reduce((sum, c) => sum + (c.transAmount || 0), 0);
      const disbursementsTotal = disbursements.reduce((sum, d) => sum + (d.disbursedAmount || d.transAmount || 0), 0);
      const withdrawalsTotal = withdrawals.reduce((sum, w) => sum + (w.amount || 0), 0);
      const chargesTotal = disbursements.reduce((sum, d) => sum + (d.mpesaCharges || 0), 0) +
                          withdrawals.reduce((sum, w) => sum + (w.mpesaCharges || 0), 0);
      
      balance = balance + collectionsTotal - disbursementsTotal - withdrawalsTotal - chargesTotal;
    }
    
    currentDate.setDate(currentDate.getDate() + 1);
  }
  
  return balance;
}
```

### Phase 2: Fix Historical Recalculation (Priority: HIGH)

#### 2.1 Implement Recalculation Logic
```typescript
// recalculate-historical.ts
export async function onRequestPost({ request, env }: EventContext<any, any, any>): Promise<Response> {
  try {
    const { branchName, entityUnit, fromDate } = await request.json();
    const storage = new D1Storage(env.DB);
    
    // Get the opening balance for the fromDate
    const startDate = new Date(fromDate);
    const openingBalance = await storage.calculateDynamicOpeningBalance(
      branchName, 
      entityUnit, 
      startDate
    );
    
    // Recalculate all days from fromDate to today
    const today = new Date();
    const currentDate = new Date(startDate);
    let previousClosing = openingBalance;
    let recalculatedCount = 0;
    
    while (currentDate <= today) {
      const dateStr = currentDate.toISOString().split('T')[0];
      
      // Get transactions for this day
      const dayStart = new Date(currentDate);
      dayStart.setHours(0, 0, 0, 0);
      const dayEnd = new Date(currentDate);
      dayEnd.setHours(23, 59, 59, 999);
      
      const [collections, disbursements, withdrawals] = await Promise.all([
        storage.getCollections(dayStart, dayEnd, branchName),
        storage.getDisbursements(dayStart, dayEnd, branchName),
        storage.getWithdrawals(dayStart, dayEnd, branchName)
      ]);
      
      const collectionsTotal = collections.reduce((sum, c) => sum + (c.transAmount || 0), 0);
      const disbursementsTotal = disbursements.reduce((sum, d) => sum + (d.disbursedAmount || d.transAmount || 0), 0);
      const withdrawalsTotal = withdrawals.reduce((sum, w) => sum + (w.amount || 0), 0);
      const chargesTotal = disbursements.reduce((sum, d) => sum + (d.mpesaCharges || 0), 0) +
                          withdrawals.reduce((sum, w) => sum + (w.mpesaCharges || 0), 0);
      
      const netCashFlow = collectionsTotal - disbursementsTotal - withdrawalsTotal - chargesTotal;
      const closingBalance = previousClosing + netCashFlow;
      
      // Update or create snapshot
      await storage.upsertDailySnapshot({
        snapshotDate: dateStr,
        branchName,
        entityUnit,
        collections: collectionsTotal,
        disbursements: disbursementsTotal,
        withdrawals: withdrawalsTotal,
        transactionCharges: chargesTotal,
        netCashFlow,
        openingBalance: previousClosing,
        closingBalance,
        status: 'recalculated',
        createdAt: Date.now()
      });
      
      previousClosing = closingBalance;
      recalculatedCount++;
      currentDate.setDate(currentDate.getDate() + 1);
    }
    
    return new Response(JSON.stringify({
      success: true,
      message: `Recalculated ${recalculatedCount} days of historical data`,
      branchName,
      fromDate,
      toDate: today.toISOString().split('T')[0]
    }), {
      headers: { "Content-Type": "application/json" },
    });
    
  } catch (error) {
    console.error('Recalculation error:', error);
    return new Response(JSON.stringify({
      success: false,
      message: "Failed to recalculate historical data",
      error: error.message
    }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}
```

### Phase 3: Fix Closing Balance Trend Chart (Priority: CRITICAL)

#### 3.1 Update Historical Cashflow Endpoint 
The Closing Balance Trend chart at https://mybranch.cemesportal.com/dashboard/cashflow relies on the `/api/cashflow/historical` endpoint. This endpoint must be fixed to show properly cascaded closing balances.

```typescript
// historical.ts - Fix the historical endpoint to show cascaded closing balances
async function handler({ request, env }: EventContext<any, any, any>): Promise<Response> {
  try {
    const storage = new PostgresStorage(env);
    const url = new URL(request.url);
    const period = url.searchParams.get('period') || 'daily';
    const branchName = url.searchParams.get('branch') || null;

    const endDate = new Date();
    let startDate = new Date();

    switch (period) {
      case 'weekly':
        startDate.setDate(endDate.getDate() - 28); // Last 4 weeks
        break;
      case 'monthly':
        startDate.setMonth(endDate.getMonth() - 3); // Last 3 months
        break;
      default: // daily
        startDate.setDate(endDate.getDate() - 14); // Last 14 days for better visualization
        break;
    }

    // Get or generate properly cascaded historical entries
    const historicalEntries = await storage.getOrGenerateCascadedSnapshots(startDate, endDate, branchName);
    
    let responseData: CashFlowData[] = [];
    
    if (period === 'daily') {
      responseData = historicalEntries.map(entry => {
        const meta = entry.meta as { 
          collections?: number, 
          disbursements?: number, 
          withdrawals?: number,
          transactionCharges?: number,
          openingBalance?: number 
        } || {};
        
        return {
          date: new Date(entry.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
          collections: meta.collections || 0,
          disbursements: meta.disbursements || 0,
          withdrawals: meta.withdrawals || 0,
          netCashFlow: Number(entry.closingBalance || 0) - (meta.openingBalance || 0),
          closingBalance: Number(entry.closingBalance || 0),
          openingBalance: meta.openingBalance || 0
        };
      });
    }
    // ... similar logic for weekly/monthly aggregation

    return new Response(JSON.stringify(responseData), {
      headers: { "Content-Type": "application/json" },
    });
  } catch (error) {
    console.error("Historical cashflow error:", error);
    return new Response(JSON.stringify({ message: "Failed to fetch historical cash flow data" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}
```

#### 3.2 Add Cascaded Snapshot Generation Method
```typescript
// storage.ts - Add method to get or generate cascaded snapshots
async getOrGenerateCascadedSnapshots(
  startDate: Date, 
  endDate: Date, 
  branchName?: string
): Promise<CashFlow[]> {
  // Get existing snapshots
  const existingSnapshots = await this.getCashFlowEntries(startDate, endDate, branchName);
  
  // Check for gaps and fill them with properly cascaded calculations
  const dailySnapshots: CashFlow[] = [];
  const currentDate = new Date(startDate);
  let previousClosingBalance = 0;
  
  // Get the starting balance (day before startDate)
  const dayBefore = new Date(startDate);
  dayBefore.setDate(dayBefore.getDate() - 1);
  
  if (branchName) {
    const branch = await this.getBranchByName(branchName);
    if (branch) {
      previousClosingBalance = await this.calculateDynamicOpeningBalance(
        branchName, 
        branch.entityUnit, 
        startDate
      );
    }
  }
  
  while (currentDate <= endDate) {
    const dateStr = currentDate.toISOString().split('T')[0];
    
    // Check if we have existing snapshot
    let snapshot = existingSnapshots.find(s => 
      new Date(s.date).toDateString() === currentDate.toDateString()
    );
    
    if (!snapshot) {
      // Generate snapshot for this date
      snapshot = await this.generateSnapshotForDate(
        currentDate, 
        branchName, 
        previousClosingBalance
      );
    }
    
    // Ensure the snapshot has correct opening balance (previous day's closing)
    if (snapshot.meta) {
      const meta = typeof snapshot.meta === 'string' ? JSON.parse(snapshot.meta) : snapshot.meta;
      meta.openingBalance = previousClosingBalance;
      snapshot.meta = JSON.stringify(meta);
    }
    
    dailySnapshots.push(snapshot);
    previousClosingBalance = Number(snapshot.closingBalance || 0);
    currentDate.setDate(currentDate.getDate() + 1);
  }
  
  return dailySnapshots.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
}

async generateSnapshotForDate(
  date: Date, 
  branchName?: string, 
  openingBalance: number = 0
): Promise<CashFlow> {
  const dateStr = date.toISOString().split('T')[0];
  const dayStart = new Date(date);
  dayStart.setHours(0, 0, 0, 0);
  const dayEnd = new Date(date);
  dayEnd.setHours(23, 59, 59, 999);
  
  // Get all transaction types for this date
  const [collections, disbursements, withdrawals] = await Promise.all([
    this.getCollections(dayStart, dayEnd, branchName),
    this.getDisbursements(dayStart, dayEnd, branchName),
    this.getWithdrawals(dayStart, dayEnd, branchName)
  ]);
  
  const collectionsTotal = collections.reduce((sum, c) => sum + (c.transAmount || 0), 0);
  const disbursementsTotal = disbursements.reduce((sum, d) => sum + (d.disbursedAmount || d.transAmount || 0), 0);
  const withdrawalsTotal = withdrawals.reduce((sum, w) => sum + (w.amount || 0), 0);
  const transactionCharges = disbursements.reduce((sum, d) => sum + (d.mpesaCharges || 0), 0) +
                             withdrawals.reduce((sum, w) => sum + (w.mpesaCharges || 0), 0);
  
  const netCashFlow = collectionsTotal - disbursementsTotal - withdrawalsTotal - transactionCharges;
  const closingBalance = openingBalance + netCashFlow;
  
  return {
    id: `generated_${dateStr}_${Date.now()}`,
    date: date.getTime(),
    type: 'daily_snapshot',
    amount: netCashFlow,
    description: `Generated snapshot for ${dateStr}`,
    category: 'operational',
    branchName: branchName || 'All Branches',
    entityUnit: 0,
    closingBalance: closingBalance.toString(),
    meta: JSON.stringify({
      openingBalance,
      collections: collectionsTotal,
      disbursements: disbursementsTotal,
      withdrawals: withdrawalsTotal,
      transactionCharges,
      netCashFlow,
      generated: true,
      generatedAt: Date.now()
    })
  };
}
```

#### 3.3 Update Frontend Chart Processing
Ensure the Closing Balance Trend chart correctly displays the cascaded data by updating the chart data processing in the frontend:

```typescript
// cash-flow.tsx - Update closingBalanceChartData processing
const closingBalanceChartData = React.useMemo(() => {
  if (!historicalData) return [];
  
  // Process historical data with proper cascading
  const processedHistorical = historicalData.map((entry, index) => {
    // Ensure each entry has the correct opening balance from previous day's closing
    const openingBalance = entry.openingBalance || 
      (index > 0 ? historicalData[index - 1].closingBalance : 0);
    
    return {
      ...entry,
      openingBalance,
      closingBalance: entry.closingBalance || entry.netCashFlow || 0,
      // Add date validation to ensure proper chronological order
      dateForSorting: new Date(entry.date).getTime()
    };
  }).sort((a, b) => a.dateForSorting - b.dateForSorting); // Ensure chronological order
  
  // Add today's live data with proper opening balance (yesterday's closing)
  const lastHistoricalClosing = processedHistorical.length > 0 
    ? processedHistorical[processedHistorical.length - 1].closingBalance 
    : 0;
  
  const liveEntry = {
    date: "Today",
    collections: liveKPIs?.collectionsToday || 0,
    disbursements: liveKPIs?.disbursementsToday || 0,
    withdrawals: liveKPIs?.withdrawalsToday || 0,
    netCashFlow: liveKPIs?.closingBalance || 0,
    closingBalance: liveKPIs?.closingBalance || 0,
    openingBalance: liveKPIs?.openingBalance || lastHistoricalClosing,
    dateForSorting: new Date().getTime()
  };

  // Combine and ensure no duplicates
  const combined = [...processedHistorical, liveEntry];
  const uniqueData = combined.reduce((acc, current) => {
    const existingIndex = acc.findIndex(item => item.date === current.date);
    if (existingIndex >= 0) {
      // Replace with newer data (keep latest)
      acc[existingIndex] = current;
    } else {
      acc.push(current);
    }
    return acc;
  }, [] as typeof combined);

  // Final sort to ensure chronological order for the chart
  return uniqueData.sort((a, b) => a.dateForSorting - b.dateForSorting);
}, [historicalData, liveKPIs]);
```

#### 3.4 Enhance Chart Tooltip for Better Debugging
Add enhanced tooltips to show the cascading balance calculation:

```typescript
// In the Closing Balance Chart section, update the Tooltip
<Tooltip 
  formatter={(value: number, name: string) => [
    `KES ${value.toLocaleString()}`,
    'Closing Balance'
  ]}
  labelFormatter={(label, payload) => {
    if (payload && payload[0]) {
      const data = payload[0].payload;
      return `${label} | Opening: ${data.openingBalance?.toLocaleString() || 0} | Net: ${data.netCashFlow?.toLocaleString() || 0}`;
    }
    return label;
  }}
  contentStyle={{ 
    backgroundColor: 'rgba(255, 255, 255, 0.95)', 
    border: '1px solid #e0e0e0',
    borderRadius: '8px',
    fontSize: '12px'
  }}
/>
```

### Phase 4: Fix Live KPIs Calculation (Priority: HIGH)

#### 4.1 Update Live KPIs to Include All Components
```typescript
// live-kpis.ts
export async function onRequestGet({ request, env }: EventContext<any, any, any>): Promise<Response> {
  try {
    const storage = new D1Storage(env.DB);
    const url = new URL(request.url);
    const branchName = url.searchParams.get('branch') || null;
    
    const today = new Date();
    const startOfDay = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    const endOfDay = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 23, 59, 59);
    
    // Get today's transactions
    const [collections, disbursements, withdrawals] = await Promise.all([
      storage.getCollections(startOfDay, endOfDay, branchName || undefined),
      storage.getDisbursements(startOfDay, endOfDay, branchName || undefined),
      storage.getWithdrawals(startOfDay, endOfDay, branchName || undefined)
    ]);
    
    const collectionsToday = collections.reduce((sum, t) => sum + Number(t.transAmount || 0), 0);
    const disbursementsToday = disbursements.reduce((sum, d) => sum + Number(d.disbursedAmount || d.transAmount || 0), 0);
    const withdrawalsToday = withdrawals.reduce((sum, w) => sum + Number(w.amount || 0), 0);
    const transactionCharges = disbursements.reduce((sum, d) => sum + Number(d.mpesaCharges || 0), 0) +
                               withdrawals.reduce((sum, w) => sum + Number(w.mpesaCharges || 0), 0);
    
    // Get opening balance (yesterday's closing or admin-set)
    let openingBalance = 0;
    if (branchName) {
      const branch = await getBranchByName(branchName);
      if (branch) {
        openingBalance = await storage.calculateDynamicOpeningBalance(branchName, branch.entityUnit, today);
      }
    } else {
      // For all branches combined, sum individual opening balances
      const branches = await storage.getAllBranches();
      for (const branch of branches) {
        openingBalance += await storage.calculateDynamicOpeningBalance(branch.name, branch.entityUnit, today);
      }
    }
    
    // Calculate closing balance with complete formula
    const closingBalance = openingBalance + collectionsToday - disbursementsToday - withdrawalsToday - transactionCharges;

    const data = {
      openingBalance,
      collectionsToday,
      disbursementsToday,
      withdrawalsToday,
      transactionCharges,
      closingBalance,
      netCashFlow: collectionsToday - disbursementsToday - withdrawalsToday - transactionCharges,
      timestamp: new Date().toISOString()
    };

    return new Response(JSON.stringify(data), {
      headers: { "Content-Type": "application/json" },
    });

  } catch (error) {
    console.error("Live KPIs error:", error);
    return new Response(JSON.stringify({ 
      message: "Failed to fetch live KPIs",
      error: error.message 
    }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}
```

### Phase 4: Update Database Schema (Priority: MEDIUM)

#### 4.1 Enhance Daily Snapshots Table
```sql
-- Add migration to include opening balance in snapshots
ALTER TABLE daily_snapshots 
ADD COLUMN opening_balance REAL,
ADD COLUMN transaction_charges REAL,
ADD COLUMN calculation_method TEXT DEFAULT 'auto';

-- Add index for faster queries
CREATE INDEX idx_snapshots_branch_date 
ON daily_snapshots(branch_name, snapshot_date DESC);
```

### Phase 5: Update Auto-Update Cron (Priority: HIGH)

#### 5.1 Fix Daily Snapshot Creation
```javascript
// auto-update.ts - calculateSnapshotForBranch method
async calculateSnapshotForBranch(branchName: string, entityUnit: number, dateStr: string) {
  const targetDate = new Date(dateStr);
  
  // Get opening balance (yesterday's closing or admin-set)
  const openingBalance = await this.calculateDynamicOpeningBalance(branchName, entityUnit, targetDate);
  
  // Get today's transactions
  const [collectionsResult, disbursementsResult, withdrawalsResult] = await Promise.all([
    this.pool.query(`SELECT COALESCE(SUM(trans_amount), 0) as total FROM collections WHERE branch_name = $1 AND trans_time::date = $2`, [branchName, dateStr]),
    this.pool.query(`SELECT COALESCE(SUM(disbursed_amount), 0) as disbursed, COALESCE(SUM(mpesa_charges), 0) as charges FROM disbursements WHERE branch_name = $1 AND trans_time::date = $2`, [branchName, dateStr]),
    this.pool.query(`SELECT COALESCE(SUM(amount), 0) as total, COALESCE(SUM(mpesa_charges), 0) as charges FROM withdrawals WHERE branch_name = $1 AND create_date::date = $2`, [branchName, dateStr])
  ]);

  const collections = parseFloat(collectionsResult.rows[0]?.total || '0');
  const disbursements = parseFloat(disbursementsResult.rows[0]?.disbursed || '0');
  const disbursementCharges = parseFloat(disbursementsResult.rows[0]?.charges || '0');
  const withdrawals = parseFloat(withdrawalsResult.rows[0]?.total || '0');
  const withdrawalCharges = parseFloat(withdrawalsResult.rows[0]?.charges || '0');
  const transactionCharges = disbursementCharges + withdrawalCharges;
  
  const netCashFlow = collections - disbursements - withdrawals - transactionCharges;
  const closingBalance = openingBalance + netCashFlow;
  
  return {
    branchName,
    entityUnit,
    snapshotDate: dateStr,
    openingBalance,
    collections,
    disbursements,
    withdrawals,
    transactionCharges,
    netCashFlow,
    closingBalance,
    calculationMethod: 'auto'
  };
}
```

## Implementation Timeline

### Day 1-2: Critical Fixes
1. Fix `calculateDynamicOpeningBalance` method
2. Update Live KPIs calculation
3. Test opening balance cascade

### Day 3-4: Historical Recalculation
1. Implement recalculation endpoint
2. Test with various date ranges
3. Add progress tracking

### Day 5: Auto-Update & Validation
1. Update auto-update cron job
2. Add data validation checks
3. Create monitoring dashboard

### Day 6-7: Testing & Deployment
1. Comprehensive testing across all branches
2. Data integrity validation
3. Production deployment
4. Monitor for 24 hours

## Success Criteria

1. **Opening Balance Accuracy**: Today's opening balance = Yesterday's closing balance
2. **Formula Completeness**: All components (collections, disbursements, withdrawals, charges) included
3. **Historical Consistency**: Recalculation produces consistent results
4. **Real-time Updates**: Live KPIs reflect accurate current state
5. **Data Integrity**: No gaps or inconsistencies in daily snapshots
6. **Chart Accuracy**: The Closing Balance Trend chart at https://mybranch.cemesportal.com/dashboard/cashflow shows:
   - Proper chronological date sequence
   - Correctly cascaded daily closing balances 
   - No gaps or jumps in the balance line
   - Accurate opening balance = previous day's closing balance for each point
   - Enhanced tooltips showing the calculation breakdown

## Rollback Plan

1. Backup current database before changes
2. Keep original functions with `_legacy` suffix
3. Feature flag for gradual rollout
4. Monitoring alerts for anomalies
5. One-click rollback script ready

## Monitoring & Validation

### Key Metrics to Monitor:
- Daily opening/closing balance continuity
- Transaction totals reconciliation
- Snapshot generation success rate
- API response times
- Data consistency checks

### Validation Queries:
```sql
-- Check balance continuity for chart data
SELECT 
  a.snapshot_date,
  a.closing_balance as yesterday_closing,
  b.opening_balance as today_opening,
  ABS(a.closing_balance - b.opening_balance) as difference
FROM daily_snapshots a
JOIN daily_snapshots b ON 
  b.branch_name = a.branch_name AND
  b.snapshot_date = DATE(a.snapshot_date, '+1 day')
WHERE ABS(a.closing_balance - b.opening_balance) > 0.01;

-- Verify formula accuracy
SELECT 
  snapshot_date,
  branch_name,
  opening_balance + collections - disbursements - withdrawals - transaction_charges as calculated,
  closing_balance as stored,
  ABS((opening_balance + collections - disbursements - withdrawals - transaction_charges) - closing_balance) as difference
FROM daily_snapshots
WHERE ABS(difference) > 0.01;

-- Validate chart data chronological order and completeness
SELECT 
  snapshot_date,
  branch_name,
  closing_balance,
  LAG(closing_balance) OVER (PARTITION BY branch_name ORDER BY snapshot_date) as prev_closing,
  LEAD(closing_balance) OVER (PARTITION BY branch_name ORDER BY snapshot_date) as next_closing,
  -- Check for gaps in dates
  LAG(snapshot_date) OVER (PARTITION BY branch_name ORDER BY snapshot_date) as prev_date,
  DATE(snapshot_date, '-1 day') as expected_prev_date
FROM daily_snapshots
WHERE branch_name = 'KAJIADO'  -- Test with specific branch
ORDER BY snapshot_date DESC
LIMIT 14;  -- Last 14 days for chart validation

-- Check for missing dates that would cause chart gaps
WITH date_series AS (
  SELECT DATE('now', '-14 days') + (value || ' days') AS expected_date
  FROM (SELECT 0 AS value UNION SELECT 1 UNION SELECT 2 UNION SELECT 3 UNION 
        SELECT 4 UNION SELECT 5 UNION SELECT 6 UNION SELECT 7 UNION 
        SELECT 8 UNION SELECT 9 UNION SELECT 10 UNION SELECT 11 UNION 
        SELECT 12 UNION SELECT 13 UNION SELECT 14)
)
SELECT 
  ds.expected_date,
  COALESCE(s.snapshot_date, 'MISSING') as actual_date,
  s.closing_balance
FROM date_series ds
LEFT JOIN daily_snapshots s ON s.snapshot_date = ds.expected_date 
  AND s.branch_name = 'KAJIADO'
ORDER BY ds.expected_date;
```

## Risk Mitigation

1. **Data Loss**: Full database backup before implementation
2. **Calculation Errors**: Extensive unit tests with edge cases
3. **Performance Impact**: Optimize queries, add indexes
4. **User Disruption**: Implement during low-traffic hours
5. **API Failures**: Retry logic and fallback mechanisms

## Post-Implementation Tasks

1. Update documentation
2. Train admin users on new features
3. Create automated tests
4. Set up monitoring alerts
5. Schedule regular data integrity checks

## Contact for Questions

For any questions or clarifications about this fix plan, please reach out to the development team immediately. Time is critical for accurate financial reporting.
