# Opening Balance & Daily Snapshot Implementation Plan

**Goal:** To create an accurate, automated, and reliable system for managing opening and closing balances, ensuring all financial reports and KPIs are correct and consistent.

### Phase 1: Unify Opening Balance Logic (The Core Fix)

This phase ensures that the manually set opening balances are respected across the entire application, providing an immediate fix for the data inconsistency.

*   **Step 1.1: Modify `/api/cashflow/historical` Endpoint**
    *   Update the endpoint in `server/routes.ts` to replace the hardcoded `openingBalance = 0` logic.
    *   It will now call `storage.calculateDynamicOpeningBalance` to determine the correct starting balance for the requested historical period, making the charts accurate.

*   **Step 1.2: Modify `/api/cashflow/live-kpis` Endpoint**
    *   Update the endpoint in `server/routes.ts` to also use `storage.calculateDynamicOpeningBalance`.
    *   This will ensure the "Opening Balance" KPI on the dashboard is correct for the current day.

### Phase 2: Implement and Automate Daily Snapshots

This phase will create an automated nightly process to calculate and save a summary of each day's financial activity, making the system efficient and robust.

*   **Step 2.1: Finalize the `create-daily-snapshot.ts` Script**
    *   Review and complete the logic in `server/tasks/create-daily-snapshot.ts`.
    *   The script will be made to:
        1.  Fetch all branches.
        2.  For each branch, calculate the total collections, disbursements, and charges for the previous day.
        3.  Fetch the correct opening balance for that day using the unified logic from Phase 1.
        4.  Calculate the final closing balance.
        5.  Save this summary as a `cashFlowEntry` snapshot in the database.

*   **Step 2.2: Set Up a Cron Job for Automation**
    *   A cron job will be configured to execute the `npm run task:snapshot` command every night at 11:59 PM.
    *   This will automate the daily closing balance calculation, ensuring the system is always up-to-date without manual intervention.

### Phase 3: Refactor API Endpoints to Use Snapshots

With daily snapshots in place, we can now make the API endpoints much more efficient.

*   **Step 3.1: Optimize `/api/cashflow/historical` Endpoint**
    *   Modify the endpoint to fetch the pre-calculated daily snapshots instead of recalculating from raw transactions every time. This will dramatically improve performance.

*   **Step 3.2: Optimize `/api/cashflow/live-kpis` Endpoint**
    *   Modify the endpoint so that today's opening balance is simply read from yesterday's closing balance from the snapshot table. This is the fastest and most accurate method.

### Phase 4: Enhance the Admin UI for Clarity

This phase will provide administrators with the feedback they need to manage opening balances effectively.

*   **Step 4.1: Display the "Calculated Opening Balance"**
    *   Add a new display card to the `admin-opening-balance.tsx` page.
    *   This card will show the *actual, dynamically calculated* opening balance for the selected branch for the current day, giving the admin immediate confirmation that their changes are working.

*   **Step 4.2: Implement "Recalculate Historical" Logic**
    *   Implement the backend logic for the `POST /api/admin/recalculate-historical` endpoint.
    *   This will provide a way for admins to manually trigger a recalculation if needed, though the automated snapshot process should make this unnecessary in most cases.
