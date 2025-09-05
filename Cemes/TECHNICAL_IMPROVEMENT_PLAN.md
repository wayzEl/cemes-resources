# Technical Improvement Plan

This document outlines the plan for improving the technical implementation of the Franchisee Lending Dashboard. It is a living document that will be updated as we identify and address areas for enhancement.

## --- Cash Flow Dashboard Improvements ---

## 1. Fix Historical Graph Branch Filtering

**Status:** Not Started

### Problem

The historical cash flow graphs (Daily, Weekly, Monthly) on the Cash Flow dashboard do not update when a user selects a specific branch. The graphs always show the aggregated data for all branches, which is misleading and inconsistent with the rest of the dashboard.

### Technical Solution

The solution involves modifying the daily snapshot process to store data on a per-branch basis and then updating the API endpoint to use this branch-specific data.

1.  **Enhance the Database Schema:** Add a `branchName` and `entityUnit` column to the `cash_flow_entries` table.
2.  **Modify the Snapshot Script:** Update the `create-daily-snapshot.ts` script to loop through all known branches, calculate the daily totals for each one, and save a separate entry for each branch in the database.
3.  **Update the API Endpoint:** Refactor the `GET /api/cashflow/historical` endpoint to accept a `branchName` parameter and use it in the database query.
4.  **Update Frontend:** No frontend changes are required, as it already passes the branch name to the API.

### Implementation Instructions

#### Step 1: Update `shared/schema.ts`

Modify the `cashFlowEntries` table definition to include the new columns:

```typescript
// in shared/schema.ts

export const cashFlowEntries = pgTable("cash_flow_entries", {
  // ... (existing columns)
  branchName: text("branch_name"), // Can be null for aggregate entries
  entityUnit: integer("entity_unit"), // Can be null for aggregate entries
  meta: jsonb("meta").$type<CashFlowMeta>(),
});
```

#### Step 2: Update `server/tasks/create-daily-snapshot.ts`

Modify the script to fetch data for all branches and save individual snapshots.

```typescript
// in server/tasks/create-daily-snapshot.ts

// (imports at the top)

async function createDailySnapshot() {
  console.log('Creating daily cash flow snapshots for all branches...');

  try {
    await cemesApi.initialize();

    // A hardcoded or dynamically fetched list of all branches
    const branches = [
      { entityUnit: 52, name: 'KWALE' },
      { entityUnit: 119, name: 'KAKAMEGA' },
      { entityUnit: 154, name: 'MALABA' },
      { entityUnit: 168, name: 'KISII' }
    ];

    const [collectionsResult, disbursementsResult, withdrawalsResult] = await Promise.all([
      cemesApi.getCollectionsToday(),
      cemesApi.getDisbursementsToday(),
      cemesApi.getInvestorWithdrawalsDaily(),
    ]);

    for (const branch of branches) {
      // Filter data for the current branch
      const branchCollections = collectionsResult.success ? collectionsResult.data.filter(t => t.entityUnit === branch.entityUnit) : [];
      const branchDisbursements = disbursementsResult.success ? disbursementsResult.data.filter(t => t.entityUnit === branch.entityUnit) : [];
      const branchWithdrawals = withdrawalsResult.success ? withdrawalsResult.data.filter(t => t.entityUnit === branch.entityUnit) : [];

      // Calculate totals for the branch
      const collectionsTotal = branchCollections.reduce((sum, t) => sum + (t.transAmount || 0), 0);
      const disbursementsTotal = branchDisbursements.reduce((sum, t) => sum + (t.disbursedAmount || 0), 0);
      const transactionCharges = branchDisbursements.reduce((sum, t) => sum + (t.mpesaCharges || 0), 0) +
                                 branchWithdrawals.reduce((sum, t) => sum + (t.mpesaCharges || 0), 0);
      const netCashFlow = collectionsTotal - disbursementsTotal;

      // Save to database
      await storage.createCashFlowEntry({
        date: new Date(),
        type: 'daily_snapshot',
        amount: netCashFlow.toString(),
        description: `Daily snapshot for ${branch.name}`,
        category: 'operational',
        branchName: branch.name,
        entityUnit: branch.entityUnit,
        meta: {
          collections: collectionsTotal,
          disbursements: disbursementsTotal,
          transactionCharges,
        },
      });

      console.log(`Successfully created snapshot for ${branch.name}.`);
    }

  } catch (error) {
    console.error('Failed to create daily cash flow snapshots:', error);
    process.exit(1);
  }
}

createDailySnapshot().then(() => {
  process.exit(0);
});
```

#### Step 3: Update `server/routes.ts`

Modify the `GET /api/cashflow/historical` endpoint to use the `branchName`.

```typescript
// in server/routes.ts

app.get("/api/cashflow/historical", async (req, res) => {
  try {
    const period = req.query.period as string || 'daily';
    const branchName = req.query.branch as string || null; // Get branch name from query

    // ... (calculate startDate based on period) ...

    // Pass the branchName to the storage function
    const historicalEntries = await storage.getCashFlowEntries(startDate, today, branchName);

    // ... (the rest of the aggregation logic remains the same) ...

    res.json(responseData);
  } catch (error) {
    // ... (error handling) ...
  }
});
```

#### Step 4: Update `server/storage.ts`

Modify the `getCashFlowEntries` function to filter by `branchName`.

```typescript
// in server/storage.ts

async getCashFlowEntries(startDate?: Date, endDate?: Date, branchName?: string): Promise<CashFlow[]> {
  let query = db.select().from(cashFlowEntries);
  
  const conditions = [];
  if (startDate) conditions.push(gte(cashFlowEntries.date, startDate));
  if (endDate) conditions.push(lte(cashFlowEntries.date, endDate));
  
  // Add the new branchName filter
  if (branchName) {
    conditions.push(eq(cashFlowEntries.branchName, branchName));
  } else {
    // If no branch is specified, ensure we only get aggregate data if we were storing it
    // For now, we assume null branchName means all branches, which requires a different query
    // For this implementation, we will assume a branch is always selected for historical graphs
  }
  
  if (conditions.length > 0) {
    query = query.where(and(...conditions)) as any;
  }
  
  return await query.orderBy(desc(cashFlowEntries.date));
}
```

---

## 2. Automate the Daily Snapshot Cron Job

**Status:** Not Started

### Problem

The `create-daily-snapshot.ts` script is a manual process. It must be run by a developer every day to ensure historical data is captured. If this is forgotten, there will be permanent gaps in the data, making all historical graphs unreliable.

### Technical Solution

The script must be run automatically on a schedule. The standard industry solution for this is a cron job.

-   **For a traditional server deployment (e.g., on a Linux VM):** A standard cron task would be added to the server's crontab.
-   **For a modern cloud platform (e.g., Vercel, Replit, AWS):** The platform's built-in scheduling service should be used (e.g., Vercel Cron Jobs, AWS Lambda Scheduled Events).

### Implementation Instructions (for a Linux Server)

1.  **Add a "cron" script to `package.json`:**

    ```json
    // in package.json scripts
    "scripts": {
      // ... other scripts
      "task:snapshot": "node dist/server/tasks/create-daily-snapshot.js"
    }
    ```

2.  **Schedule the Cron Job:**
    Access the server's crontab by running `crontab -e`. Add the following line to schedule the script to run every day at 11:59 PM server time.

    ```cron
    59 23 * * * /path/to/your/project/node_modules/.bin/npm run task:snapshot >> /var/log/cron.log 2>&1
    ```
    *(Note: The exact path to `npm` and the project must be configured correctly.)*

---

## 3. Optimize Live KPI Data Flow

**Status:** Not Started

### Problem

The frontend makes multiple, frequent API calls to fetch raw transaction lists for the live KPI cards. The aggregation (summing) of this data happens in the user's browser. This is inefficient, slow, and unreliable, especially if there are thousands of transactions.

### Technical Solution

Create a single, optimized backend endpoint that performs the aggregation on the server and returns only the final, calculated KPIs.

### Implementation Instructions

1.  **Create New Endpoint in `server/routes.ts`:**
    Create a `GET /api/cashflow/live-kpis` endpoint. This endpoint will:
    *   Accept an optional `branchName` query parameter.
    *   Internally, it will make the same calls to `cemesApi` to get raw collections and disbursements.
    *   It will perform the aggregation (summing) on the server.
    *   It will return a single, small JSON object with the final totals: `{ collectionsToday: 50000, disbursementsToday: 30000, ... }`.

2.  **Update Frontend in `client/src/components/dashboard/cash-flow.tsx`:**
    *   Replace the multiple `useQuery` hooks for collections and disbursements with a single `useQuery` hook that calls the new `/api/cashflow/live-kpis` endpoint.
    *   Remove the `calculateBranchStats` function from the frontend, as this logic now lives on the backend.

---

## 4. Add Error Handling and Retries to Snapshot

**Status:** Not Started

### Problem

The `create-daily-snapshot.ts` script is fragile. If the Cemes API is temporarily unavailable when the script runs, it will fail, and no data will be saved for that day.

### Technical Solution

Implement a simple retry mechanism within the script and set up monitoring for persistent failures.

### Implementation Instructions

1.  **Wrap API Calls in a Retry Function:**
    In `create-daily-snapshot.ts`, create a helper function that attempts an operation (like an API call) multiple times with a delay if it fails.

    ```typescript
    // in server/tasks/create-daily-snapshot.ts

    async function withRetries<T>(fn: () => Promise<T>, retries = 3, delay = 10000): Promise<T> {
      try {
        return await fn();
      } catch (error) {
        if (retries > 0) {
          console.log(`Operation failed. Retrying in ${delay / 1000} seconds...`);
          await new Promise(res => setTimeout(res, delay));
          return withRetries(fn, retries - 1, delay);
        }
        throw error;
      }
    }

    // Then, wrap the API calls:
    const collectionsResult = await withRetries(() => cemesApi.getCollectionsToday());
    ```

2.  **Set Up Alerting:**
    For a production system, the cron job scheduler should be configured to send an alert (e.g., an email or Slack message) if the script exits with a non-zero status code, indicating that all retries have failed and manual intervention is required.

---

## --- Executive Overview Dashboard Improvements ---

## 5. Replace Hardcoded KPI Metrics with Real Data

**Status:** Not Started

### Problem

The most important KPI cards on the Executive Overview page (`Total Loans Disbursed`, `Active Borrowers`, `Repayment Rate`) are displaying hardcoded, fictional numbers. This is highly misleading and renders the page useless for real analysis.

### Technical Solution

This requires a significant backend effort to synchronize loan data and then perform database calculations.

1.  **Create a Loan Synchronization Process:** A new, recurring task (similar to the snapshot job) must be created to fetch all loans from the Cemes API and store them in the local `loans` database table. This ensures the application has a local, up-to-date copy of all loan data.
2.  **Rewrite the Metrics Endpoint:** The `GET /api/dashboard/metrics` endpoint must be completely rewritten. It should be changed to perform aggregation queries (e.g., `SUM`, `COUNT`, `AVG`) directly on the local `loans` table to calculate the true values for these KPIs.

---

## 6. Replace Fake Chart Data with Real Data

**Status:** Not Started

### Problem

The "Portfolio Health" and "Delinquency Trend" charts on the Executive Overview page are displaying hardcoded sample data. They are not connected to any real data source.

### Technical Solution

The API endpoints that power these charts must be rewritten to query the local `loans` database.

1.  **Rewrite `GET /api/charts/portfolio-health`:** This endpoint needs to query the `loans` table and group the data by loan status and age (e.g., using `dueDate`) to calculate the true Portfolio at Risk (PAR) for different aging buckets (0-30 days, 31-60 days, etc.).
2.  **Rewrite `GET /api/charts/delinquency`:** This endpoint needs to query the `loans` table and group the data by month to calculate the historical delinquency rate over time.

---

## --- Data Integrity and Accuracy Improvements ---

## 7. Build a Resilient and Idempotent Snapshot Process

**Status:** Not Started

### Problem

The daily snapshot script is not idempotent. If it is run multiple times for the same day, it will create duplicate records, corrupting historical data. It is also not self-healing; if the script fails to run for a day, a permanent data gap is created.

### Technical Solution

Implement a logging and backfilling mechanism to make the snapshot process robust.

1.  **Create a Sync Log Table:** A new table, `daily_snapshot_log`, will be created to track the status of each daily snapshot.
2.  **Make the Script Idempotent:** Before running, the script will check the log table. If a successful snapshot for the target day already exists, the script will exit immediately.
3.  **Implement Backfilling:** The script will be enhanced to detect and fill any missing days between the last successful run and the present.

### Implementation Instructions

1.  **Update `shared/schema.ts`:** Add the new `daily_snapshot_log` table.

    ```typescript
    export const dailySnapshotLog = pgTable("daily_snapshot_log", {
      id: serial("id").primaryKey(),
      snapshotDate: date("snapshot_date").notNull().unique(),
      status: text("status").notNull(), // 'success' or 'failed'
      recordCount: integer("record_count"),
      completedAt: timestamp("completed_at").notNull().defaultNow(),
    });
    ```

2.  **Update `server/tasks/create-daily-snapshot.ts`:** Wrap the core logic in a check against the log table.

    ```typescript
    // At the beginning of the script
    const targetDate = new Date(); // Logic to determine the date to process
    const alreadyRun = await storage.hasSnapshotRunForDate(targetDate);

    if (alreadyRun) {
      console.log(`Snapshot for ${targetDate.toISOString().split('T')[0]} has already been successfully run. Exiting.`);
      process.exit(0);
    }

    // ... (rest of the snapshot logic) ...

    // At the end of the script, on success
    await storage.logSnapshotRun(targetDate, 'success', recordCount);
    ```

---

## 8. Optimize Balance Calculation by Storing Daily Closing Balances

**Status:** Not Started

### Problem

The `calculateDynamicOpeningBalance` function is inefficient. It recalculates the entire chain of balances from the last base balance every time it is called. This will become progressively slower as more historical data is accumulated.

### Technical Solution

Store the calculated closing balance for each day in the database. This makes fetching the opening balance for any given day an extremely fast lookup operation (fetching the previous day's closing balance).

### Implementation Instructions

1.  **Update `shared/schema.ts`:** Add a `closingBalance` column to the `cash_flow_entries` table.

    ```typescript
    export const cashFlowEntries = pgTable("cash_flow_entries", {
      // ... (existing columns)
      closingBalance: decimal("closing_balance", { precision: 15, scale: 2 }),
    });
    ```

2.  **Update `server/tasks/create-daily-snapshot.ts`:**
    After calculating the day's totals, the script must:
    *   Fetch the closing balance from the *previous day's* snapshot.
    *   Calculate the current day's closing balance using the formula.
    *   Save this new value in the `closingBalance` column for the current day's record.

3.  **Refactor `server/storage.ts`:**
    Rewrite the `calculateDynamicOpeningBalance` function. The new, highly efficient logic will be:
    *   Query the `cash_flow_entries` table for the record corresponding to the day *before* the target date.
    *   Return the value of its `closingBalance` column.