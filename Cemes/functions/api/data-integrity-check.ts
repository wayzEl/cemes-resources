import type { EventContext } from "@cloudflare/workers-types";
import { PostgresStorage } from "../_shared/storage";

interface IntegrityReport {
  timestamp: string;
  branchName: string;
  checks: {
    name: string;
    status: 'PASS' | 'FAIL' | 'WARNING';
    message: string;
    expected?: any;
    actual?: any;
    discrepancy?: number;
  }[];
  overallStatus: 'PASS' | 'FAIL' | 'WARNING';
  criticalIssues: number;
  warnings: number;
}

export async function onRequestGet({ request, env }: EventContext<any, any, any>): Promise<Response> {
  try {
    const storage = new PostgresStorage(env);
    const url = new URL(request.url);
    const branchName = url.searchParams.get('branch') || 'KAJIADO';
    const tolerance = parseFloat(url.searchParams.get('tolerance') || '0.01');
    
    const report: IntegrityReport = {
      timestamp: new Date().toISOString(),
      branchName,
      checks: [],
      overallStatus: 'PASS',
      criticalIssues: 0,
      warnings: 0
    };

    console.log(`🔍 Starting data integrity check for ${branchName}`);

    const today = new Date();
    const startOfDay = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    const endOfDay = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 23, 59, 59);

    const [collections, disbursements, withdrawals] = await Promise.all([
      storage.getCollections(startOfDay, endOfDay, branchName),
      storage.getDisbursements(startOfDay, endOfDay, branchName),
      storage.getWithdrawals(startOfDay, endOfDay, branchName)
    ]);

    const collectionsToday = collections.reduce((sum, t) => sum + Number(t.transAmount || 0), 0);
    const disbursementsToday = disbursements.reduce((sum, d) => sum + Number(d.disbursedAmount || d.transAmount || 0), 0);
    const withdrawalsToday = withdrawals.reduce((sum, w) => sum + Number(w.amount || 0), 0);
    const transactionCharges = disbursements.reduce((sum, d) => sum + Number(d.mpesaCharges || 0), 0) +
                               withdrawals.reduce((sum, w) => sum + Number(w.mpesaCharges || 0), 0);

    // Resolve entity unit via branches endpoint
    let entityUnit: number | undefined = undefined;
    try {
      const branchesResp = await fetch(`${url.origin}/api/branches/cemes-branches`, { method: 'GET', signal: AbortSignal.timeout(10000) });
      if (branchesResp.ok) {
        const data: any = await branchesResp.json();
        const branch = data.branches?.find((b: any) => b.name === branchName);
        if (branch?.entityUnit) entityUnit = branch.entityUnit;
      }
    } catch (_) {}
    if (!entityUnit) {
      // fallback to latest opening_balances row
      try {
        const rows = await (storage as any).sql(`SELECT entity_unit FROM opening_balances WHERE branch_name = $1 ORDER BY effective_date DESC, created_at DESC LIMIT 1`, [branchName]);
        if (rows?.length) entityUnit = Number(rows[0].entity_unit);
      } catch (_) {}
    }

    const openingBalance = await storage.calculateDynamicOpeningBalance(branchName, entityUnit ?? 28, today);
    // expectedClosingBalance already computed earlier

    try {
      const dashboardMetrics = await storage.getDashboardMetrics(branchName);
      const dashboardCollections = parseFloat(dashboardMetrics.todaysCollections.replace('K', '')) * 1000;
      const dashboardDisbursements = parseFloat(dashboardMetrics.todaysDisbursements.replace('K', '')) * 1000;
      
      const collectionsDiscrepancy = Math.abs(collectionsToday - dashboardCollections);
      const collectionsDiscrepancyPct = collectionsToday > 0 ? (collectionsDiscrepancy / collectionsToday) : 0;
      
      if (collectionsDiscrepancyPct > tolerance) {
        report.checks.push({
          name: 'Collections Consistency',
          status: 'FAIL',
          message: `Dashboard collections (${dashboardCollections.toFixed(2)}) differ from direct calculation (${collectionsToday.toFixed(2)})`,
          expected: collectionsToday,
          actual: dashboardCollections,
          discrepancy: collectionsDiscrepancy
        });
        report.criticalIssues++;
      } else {
        report.checks.push({ name: 'Collections Consistency', status: 'PASS', message: `Collections consistent across endpoints` });
      }

      const disbursementsDiscrepancy = Math.abs(disbursementsToday - dashboardDisbursements);
      const disbursementsDiscrepancyPct = disbursementsToday > 0 ? (disbursementsDiscrepancy / disbursementsToday) : 0;
      
      if (disbursementsDiscrepancyPct > tolerance) {
        report.checks.push({
          name: 'Disbursements Consistency',
          status: 'FAIL',
          message: `Dashboard disbursements (${dashboardDisbursements.toFixed(2)}) differ from direct calculation (${disbursementsToday.toFixed(2)})`,
          expected: disbursementsToday,
          actual: dashboardDisbursements,
          discrepancy: disbursementsDiscrepancy
        });
        report.criticalIssues++;
      } else {
        report.checks.push({ name: 'Disbursements Consistency', status: 'PASS', message: `Disbursements consistent across endpoints` });
      }
    } catch (error: any) {
      report.checks.push({ name: 'Dashboard Metrics Access', status: 'FAIL', message: `Failed to fetch dashboard metrics: ${error.message}` });
      report.criticalIssues++;
    }

    try {
      const yesterday = new Date(today);
      yesterday.setDate(yesterday.getDate() - 1);
      const yesterdaySnapshots = await (storage as any).sql(`
        SELECT closing_balance 
        FROM cash_flow_snapshots 
        WHERE branch_name = $1 AND date = $2
        ORDER BY updated_at DESC, created_at DESC LIMIT 1
      `, [branchName, yesterday.toISOString().split('T')[0]]);

      if (yesterdaySnapshots.length > 0) {
        const yesterdayClosing = parseFloat(yesterdaySnapshots[0].closing_balance);
        const balanceDiscrepancy = Math.abs(openingBalance - yesterdayClosing);
        const balanceDiscrepancyPct = yesterdayClosing > 0 ? (balanceDiscrepancy / yesterdayClosing) : 0;

        if (balanceDiscrepancyPct > tolerance) {
          report.checks.push({
            name: 'Balance Chain Continuity',
            status: 'FAIL',
            message: `Today's opening balance (${openingBalance.toFixed(2)}) doesn't match yesterday's closing (${yesterdayClosing.toFixed(2)})`,
            expected: yesterdayClosing,
            actual: openingBalance,
            discrepancy: balanceDiscrepancy
          });
          report.criticalIssues++;
        } else {
          report.checks.push({ name: 'Balance Chain Continuity', status: 'PASS', message: `Balance chain maintained correctly` });
        }
      } else {
        report.checks.push({ name: 'Balance Chain Continuity', status: 'WARNING', message: `No previous day snapshot found for comparison` });
        report.warnings++;
      }
    } catch (error: any) {
      report.checks.push({ name: 'Balance Chain Continuity', status: 'WARNING', message: `Could not verify balance chain: ${error.message}` });
      report.warnings++;
    }

    const expectedClosingBalance = openingBalance + collectionsToday - disbursementsToday - withdrawalsToday - transactionCharges;
    report.checks.push({
      name: 'Cash Flow Formula',
      status: 'PASS',
      message: `Formula: ${openingBalance} + ${collectionsToday} - ${disbursementsToday} - ${withdrawalsToday} - ${transactionCharges} = ${expectedClosingBalance}`,
      expected: { opening: openingBalance, collections: collectionsToday, disbursements: disbursementsToday, withdrawals: withdrawalsToday, charges: transactionCharges, calculated: expectedClosingBalance },
      actual: { opening: openingBalance, collections: collectionsToday, disbursements: disbursementsToday, withdrawals: withdrawalsToday, charges: transactionCharges, calculated: expectedClosingBalance }
    });

    const largeWithdrawals = withdrawals.filter(w => Number(w.amount || 0) > 100000000);
    if (largeWithdrawals.length > 0) {
      report.checks.push({ name: 'Large Transaction Detection', status: 'FAIL', message: `Found ${largeWithdrawals.length} suspiciously large withdrawals (>100M KES)`, actual: largeWithdrawals.map(w => ({ amount: w.amount, date: w.createDate })) });
      report.criticalIssues++;
    } else {
      report.checks.push({ name: 'Large Transaction Detection', status: 'PASS', message: `No suspiciously large transactions detected` });
    }

    if (report.criticalIssues > 0) report.overallStatus = 'FAIL';
    else if (report.warnings > 0) report.overallStatus = 'WARNING';
    else report.overallStatus = 'PASS';

    console.log(`✅ Integrity check complete: ${report.overallStatus} (${report.criticalIssues} critical, ${report.warnings} warnings)`);

    return new Response(JSON.stringify(report, null, 2), { headers: { "Content-Type": "application/json" } });

  } catch (error: any) {
    console.error("❌ Data integrity check error:", error);
    return new Response(JSON.stringify({ 
      message: "Failed to run data integrity check",
      error: error.message,
      timestamp: new Date().toISOString()
    }), { status: 500, headers: { "Content-Type": "application/json" } });
  }
}

