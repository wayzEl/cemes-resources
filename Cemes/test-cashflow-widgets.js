// test-cashflow-widgets.js
import fetch from 'node-fetch';

// --- Helper for colored console output ---
const colors = {
  green: '\x1b[32m',
  red: '\x1b[31m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  cyan: '\x1b[36m',
  reset: '\x1b[0m'
};

const log = (color, label, value) => {
  console.log(`${color}${label.padEnd(25)}${colors.reset}${value}`);
};

// --- Main Test Function ---
async function testCashFlowWidgets() {
  const branchName = process.argv[2]; // Get branch name from command line e.g., 'CHUKA'
  const PORT = 5001;
  const API_BASE_URL = `http://localhost:${PORT}/api/cemes`;

  console.log(colors.cyan, `--- Testing Cash Flow Widgets ${branchName ? `for branch: ${branchName}` : 'for ALL branches'} ---`, colors.reset);

  try {
    // 1. Fetch all necessary data in parallel
    const branchQuery = branchName ? `?branchName=${encodeURIComponent(branchName)}` : '';
    
    const [collectionsRes, disbursementsRes, withdrawalsRes] = await Promise.all([
      fetch(`${API_BASE_URL}/collections-today${branchQuery}`),
      fetch(`${API_BASE_URL}/disbursements-today${branchQuery}`),
      fetch(`${API_BASE_URL}/withdrawals-daily${branchQuery}`) // Note: This endpoint might not filter by branch, we filter manually
    ]);

    if (!collectionsRes.ok || !disbursementsRes.ok || !withdrawalsRes.ok) {
      throw new Error(`API fetch failed. Statuses: Collections=${collectionsRes.status}, Disbursements=${disbursementsRes.status}, Withdrawals=${withdrawalsRes.status}`);
    }

    const collections = await collectionsRes.json();
    const disbursements = await disbursementsRes.json();
    const withdrawals = await withdrawalsRes.json();

    // Manual filtering for withdrawals if branch is specified
    const filteredWithdrawals = branchName 
      ? withdrawals.filter(w => w.branchName === branchName) 
      : withdrawals;

    console.log(`\nReceived ${collections.length} collections, ${disbursements.length} disbursements, and ${filteredWithdrawals.length} withdrawals.\n`);

    // 2. Replicate the backend calculations
    const collectionsToday = collections.reduce((sum, t) => sum + (t.transAmount || 0), 0);
    const disbursementsToday = disbursements.reduce((sum, t) => sum + (t.disbursedAmount || t.transAmount || 0), 0);
    
    const disbursementCharges = disbursements.reduce((sum, t) => sum + (t.mpesaCharges || 0), 0);
    const withdrawalCharges = filteredWithdrawals.reduce((sum, w) => sum + (w.mpesaCharges || 0), 0);
    const transactionCharges = disbursementCharges + withdrawalCharges;

    // 3. Display the results in a widget-like format
    log(colors.green, 'Collections Today:', `KES ${collectionsToday.toLocaleString()}`);
    log(colors.red, 'Disbursements Today:', `KES ${disbursementsToday.toLocaleString()}`);
    log(colors.yellow, 'Transactional Expenses:', `KES ${transactionCharges.toLocaleString()}`);
    console.log(`  (Disbursement M-Pesa Charges: KES ${disbursementCharges.toLocaleString()})`);
    console.log(`  (Withdrawal M-Pesa Charges:  KES ${withdrawalCharges.toLocaleString()})`);

    console.log(colors.cyan, '\n--- Analysis ---', colors.reset);
    if (collectionsToday === 0 && disbursementsToday === 0 && transactionCharges === 0) {
      console.log(colors.yellow, 'All values are zero. This likely means the Cemes API returned no transaction data for the specified branch or for today.', colors.reset);
    } else {
      console.log(colors.green, 'Data seems to be flowing correctly from the API endpoints.', colors.reset);
    }
    console.log('\nTest finished.');

  } catch (error) {
    console.error(colors.red, '\n--- Test Failed ---', colors.reset);
    console.error(error.message);
    console.error(colors.yellow, 'Please ensure the development server is running on port 5001 (`npm run dev &`).', colors.reset);
  }
}

testCashFlowWidgets();
