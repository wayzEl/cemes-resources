# CASH FLOW DASHBOARD DATA INTEGRITY ISSUE

## 🚨 CRITICAL PROBLEM STATEMENT

The cash flow dashboard shows massive discrepancies between historical data and live KPIs for opening/closing balances across multiple branches:

- **MAKINDU**: Historical closing (Jul 19) = 108,065 KES vs Live opening (Jul 20) = 782,007.1 KES (674K difference)
- **KAJIADO**: Historical closing (Jul 19) = 129,502 KES vs Live opening (Jul 20) = 964,714.36 KES (835K difference)  
- **HOMABAY**: Historical closing = 0 KES vs Live opening = 361,223.71 KES (361K difference)

This makes financial reporting unreliable and cash flow analysis meaningless.

## 📊 DATA FLOW ARCHITECTURE

The cash flow dashboard uses **two separate data sources** that should be synchronized but aren't:

### Source 1: Historical Data (`/api/cashflow/historical`)
- **File**: `/server/routes.ts` (lines 255-340)
- **Database**: `cashFlowEntries` table
- **Logic**: Fetches 7 days of entries, calculates running balance from base `openingBalances`
- **Usage**: Powers historical charts and data display

### Source 2: Live KPIs (`/api/cashflow/live-kpis`)  
- **File**: `/server/routes.ts` (lines 365-450)
- **Database**: `openingBalances` table + live transactions
- **Logic**: Should use yesterday's closing as today's opening balance
- **Usage**: Powers today's KPI widgets (opening/closing balance)

## 🗄️ DATABASE SCHEMA

### `cashFlowEntries` Table
```sql
- id: Primary key
- date: Transaction date (YYYY-MM-DD format)
- branchName: Branch name (string)
- closingBalance: Stored closing balance (string)
- meta: JSON field containing:
  {
    collections: number,
    disbursements: number, 
    transactionCharges: number,
    closingBalance: number
  }
```

### `openingBalances` Table  
```sql
- id: Primary key
- branchName: Branch name (string)
- amount: Seed opening balance (number)
- effectiveDate: When balance is effective
```

### `collections` Table
```sql  
- transAmount: Transaction amount
- transTime: Transaction timestamp
- branchName: Branch name
```

### `disbursements` Table
```sql
- transAmount: Transaction amount  
- transTime: Transaction timestamp
- branchName: Branch name
```

## 📁 KEY FILES TO EXAMINE

### 1. `/server/routes.ts`
**Lines 255-340**: Historical API endpoint
```typescript
app.get("/api/cashflow/historical", async (req, res) => {
  // Gets entries from last 7 days
  // Processes with running balance calculation
  // Works correctly, shows proper data
}
```

**Lines 365-450**: Live KPIs endpoint  
```typescript
app.get("/api/cashflow/live-kpis", async (req, res) => {
  // Should get yesterday's closing as today's opening
  // Currently falls back to outdated openingBalances table
  // THIS IS THE BROKEN ENDPOINT
}
```

### 2. `/server/storage.ts`
**Lines 242-256**: `getCashFlowEntries()` method
```typescript
async getCashFlowEntries(startDate?, endDate?, branchName?) {
  // Queries cashFlowEntries table with date range
  // Used by both historical and live endpoints
}
```

**Lines 355-360**: `getOpeningBalances()` method
```typescript  
async getOpeningBalances() {
  // Returns seed balances from openingBalances table
  // These are OUTDATED and cause the discrepancy
}
```

### 3. `/server/tasks/create-daily-snapshot.ts`
**Lines 120-140**: Daily snapshot creation
```typescript
await storage.createCashFlowEntry({
  date: targetDate,
  closingBalance: closingBalance.toString(),
  meta: {
    collections: collectionsTotal,
    disbursements: disbursementsTotal,
    transactionCharges,
    closingBalance, // Also stored in meta
  },
});
```

### 4. `/client/src/components/dashboard/cash-flow.tsx`
Main dashboard component that displays both historical and live data side by side.

## 🔍 INVESTIGATION EVIDENCE

### Working Historical API Response
```bash
curl "http://localhost:5001/api/cashflow/historical?branch=MAKINDU"
```
Shows July 19th closing balance: 108,065 KES ✅

### Broken Live KPIs API Response
```bash  
curl "http://localhost:5001/api/cashflow/live-kpis?branch=MAKINDU"
```
Shows July 20th opening balance: 782,007.1 KES ❌

### Database Query Evidence
- `cashFlowEntries` table HAS entries for July 19th with correct data
- `openingBalances` table contains outdated seed values (673,942.1 for MAKINDU)
- Live KPIs endpoint falls back to these outdated seeds instead of yesterday's closing

## 🛠️ ATTEMPTED FIXES (ALL FAILED)

1. **Used main closingBalance field**: Modified live-kpis to read `yesterdayEntry.closingBalance`
2. **Used meta closingBalance**: Tried reading `yesterdayEntry.meta.closingBalance`  
3. **Replicated historical logic**: Copied exact calculation logic from historical API
4. **Historical API single source**: Made live-kpis call historical API internally

**All approaches resulted in different values than the working historical API.**

## 🎯 THE CORE ISSUE

The `openingBalances` table contains **seed/initial balances** that are outdated. The historical API works because it processes multiple days of transactions to build up correct running balances. The live KPIs endpoint tries to start from these same outdated seeds.

**Expected Behavior**: Today's opening balance should equal yesterday's closing balance from historical data.

**Current Behavior**: Today's opening balance comes from outdated seed values in `openingBalances` table.

## 💡 SUGGESTED SOLUTION APPROACHES

### Option 1: Direct Historical API Integration
Make the live-kpis endpoint call the historical API HTTP endpoint internally:
```typescript
// Inside /api/cashflow/live-kpis
const historicalResponse = await fetch(`/api/cashflow/historical?branch=${branchName}`);
const historicalData = await historicalResponse.json();
const yesterdayEntry = historicalData.find(entry => entry.date === "Jul 19");
const openingBalance = yesterdayEntry ? yesterdayEntry.closingBalance : 0;
```

### Option 2: Database Investigation
- Query `cashFlowEntries` table directly to see exact data structure
- Compare what historical API processes vs what live-kpis sees
- Identify missing data transformation steps

### Option 3: Synchronized Daily Updates
- Update `openingBalances` table daily with previous day's closing balances
- Create a scheduled job that runs the historical calculation and updates opening balances

## 🔧 QUICK TEST COMMANDS

```bash
# Test historical API (working)
curl "http://localhost:5001/api/cashflow/historical?branch=MAKINDU" | jq '.[] | select(.date == "Jul 19")'

# Test live KPIs (broken)  
curl "http://localhost:5001/api/cashflow/live-kpis?branch=MAKINDU" | jq '.openingBalance'

# Start server
node --env-file .env dist/server/index.js

# Rebuild server  
node build-for-deployment.js
```

## 🚀 SUCCESS CRITERIA

When fixed, these should match:
- Historical API July 19th closing balance = Live KPIs July 20th opening balance
- MAKINDU: 108,065 KES
- KAJIADO: ~135,302 KES  
- HOMABAY: ~0 KES  a

The cash flow dashboard will then show consistent data between historical charts and live KPI widgets.

## 🌐 ACCESS INFORMATION

- **Server**: http://localhost:5001
- **Dashboard**: http://localhost:5001/dashboard/cashflow
- **Project Path**: `/Users/lunani/Downloads/FranchiseDashboard 6`
- **Database**: SQLite (connection via DATABASE_URL env var)
- **Framework**: Node.js + Express + Vite + React

---

**This issue affects the core financial reporting capabilities of the franchise dashboard and requires immediate attention to restore data integrity.**
