import type { EventContext } from "@cloudflare/workers-types";
import { corsMiddleware } from "../../_shared/middleware";
import { D1Storage, PostgresStorage } from "../../_shared/storage";

interface CashFlowData {
  date: string;
  collections: number;
  disbursements: number;
  withdrawals?: number;
  transactionCharges?: number;
  netCashFlow: number;
  closingBalance?: number;
}

// Normalize branch names for robust matching
function normalizeName(s: string | null | undefined): string {
  return String(s || '')
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .replace(/[^A-Z0-9 ]/g, '')
    .trim();
}

// Lightweight CSV parser for branches fallback
function parseBranchesCSV(text: string): Array<{ name: string; entityUnit: number }> {
  if (!text) return [];
  const lines = text.split(/\r?\n/).filter(l => l.trim().length > 0);
  if (lines.length < 2) return [];
  const header = lines[0].split(',').map(h => h.trim().replace(/^"|"$/g, '').toLowerCase());
  const nameIdx = [header.indexOf('name'), header.indexOf('branch'), header.indexOf('branch_name')].find(i => i >= 0) ?? -1;
  const unitIdx = [header.indexOf('entityunit'), header.indexOf('entity_unit'), header.indexOf('unit'), header.indexOf('entity')].find(i => i >= 0) ?? -1;
  if (nameIdx < 0 || unitIdx < 0) return [];
  const out: Array<{ name: string; entityUnit: number }> = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(',').map(c => c.trim().replace(/^"|"$/g, ''));
    const nm = cols[nameIdx];
    const un = Number(cols[unitIdx]);
    if (nm && Number.isFinite(un)) out.push({ name: nm, entityUnit: un });
  }
  return out;
}

async function resolveEntityUnit(url: URL, storage: PostgresStorage, branchName: string): Promise<number | undefined> {
  try {
    const branchesResp = await fetch(`${url.origin}/api/branches/cemes-branches`, { 
      method: 'GET', 
      headers: { Accept: 'application/json, text/csv;q=0.9, */*;q=0.8' },
      signal: AbortSignal.timeout(30000) 
    });
    if (branchesResp.ok) {
      const contentType = String(branchesResp.headers.get('content-type') || '').toLowerCase();
      const bodyText = await branchesResp.text();
      let list: any[] = [];
      try {
        const parsed = bodyText ? JSON.parse(bodyText) : null;
        list = Array.isArray(parsed) ? parsed : (parsed && Array.isArray((parsed as any).branches)) ? (parsed as any).branches : [];
      } catch {
        if (contentType.includes('csv') || /\n/.test(bodyText)) {
          list = parseBranchesCSV(bodyText);
        }
      }
      if (Array.isArray(list) && list.length) {
        const target = normalizeName(branchName);
        const enhanced = list.map((b: any) => ({
          name: b.name ?? b.branch ?? b.branch_name,
          unit: Number(b.entityUnit ?? b.entity_unit ?? b.unit ?? b.entity),
          norm: normalizeName(b.name ?? b.branch ?? b.branch_name),
        })).filter(b => b.name && Number.isFinite(b.unit));
        const hit = enhanced.find(r => r.norm === target) ||
                    enhanced.find(r => r.norm.startsWith(target)) ||
                    enhanced.find(r => target.startsWith(r.norm)) ||
                    enhanced.find(r => r.norm.includes(target)) ||
                    enhanced.find(r => target.includes(r.norm));
        if (hit) return hit.unit;
      }
    }
  } catch (_) {}
  try {
    const result = await (storage as any).sql(`
      SELECT entity_unit FROM opening_balances
      WHERE branch_name = $1
      ORDER BY effective_date DESC, created_at DESC
      LIMIT 1
    `, [branchName]);
    if (result?.length && result[0]?.entity_unit) return Number(result[0].entity_unit);
  } catch (_) {}
  try {
    const result = await (storage as any).sql(`
      SELECT entity_unit FROM daily_snapshots
      WHERE branch_name = $1
      ORDER BY snapshot_date DESC, created_at DESC
      LIMIT 1
    `, [branchName]);
    if (result?.length && result[0]?.entity_unit) return Number(result[0].entity_unit);
  } catch (_) {}
  console.warn(`⚠️ Unable to resolve entityUnit for branch ${branchName}, returning 0`);
  return 0;
}

async function handler({ request, env }: EventContext<any, any, any>): Promise<Response> {
  try {
    const storage = new PostgresStorage(env);
    const url = new URL(request.url);
    const period = url.searchParams.get('period') || 'daily';
    const branchName = url.searchParams.get('branch') || null;
    
    console.log(`🎯 HANDLER START: period=${period}, branchName=${branchName || 'NULL'}, url=${url.pathname}`);

    let entityUnit: number | undefined = undefined;
    if (branchName) {
      entityUnit = await resolveEntityUnit(url, storage, branchName);
    }

    const endDate = new Date();
    let startDate = new Date();

    switch (period) {
      case 'weekly':
        startDate = new Date('2025-07-29');
        break;
      case 'monthly':
        startDate = new Date('2025-07-27');
        break;
      default:
        startDate = new Date('2025-07-27');
        break;
    }

    let responseData: CashFlowData[] = [];

    if (branchName) {
      try {
        let snapshotsResult: any[] = [];
        if (entityUnit != null) {
          snapshotsResult = await (storage as any).sql(`
            SELECT DISTINCT ON (snapshot_date)
              snapshot_date as date, opening_balance, closing_balance, net_cash_flow, 
              json_build_object(
                'collections', collections,
                'disbursements', disbursements,
                'withdrawals', withdrawals,
                'transactionCharges', transaction_charges
              ) as meta
            FROM daily_snapshots 
            WHERE branch_name = $1 
              AND entity_unit = $2
              AND snapshot_date >= $3 
              AND snapshot_date <= $4
            ORDER BY snapshot_date, created_at DESC
          `, [branchName, entityUnit, startDate.toISOString().split('T')[0], endDate.toISOString().split('T')[0]]);

          if (!snapshotsResult || snapshotsResult.length === 0) {
            snapshotsResult = await (storage as any).sql(`
              SELECT DISTINCT ON (snapshot_date)
                snapshot_date as date, opening_balance, closing_balance, net_cash_flow,
                json_build_object(
                  'collections', collections,
                  'disbursements', disbursements,
                  'withdrawals', withdrawals,
                  'transactionCharges', transaction_charges
                ) as meta
              FROM daily_snapshots 
              WHERE branch_name = $1 
                AND snapshot_date >= $2 
                AND snapshot_date <= $3
              ORDER BY snapshot_date, created_at DESC
            `, [branchName, startDate.toISOString().split('T')[0], endDate.toISOString().split('T')[0]]);
          }
        } else {
          snapshotsResult = await (storage as any).sql(`
            SELECT DISTINCT ON (snapshot_date)
              snapshot_date as date, opening_balance, closing_balance, net_cash_flow,
              json_build_object(
                'collections', collections,
                'disbursements', disbursements,
                'withdrawals', withdrawals,
                'transactionCharges', transaction_charges
              ) as meta
            FROM daily_snapshots 
            WHERE branch_name = $1 
              AND snapshot_date >= $2 
              AND snapshot_date <= $3
            ORDER BY snapshot_date, created_at DESC
          `, [branchName, startDate.toISOString().split('T')[0], endDate.toISOString().split('T')[0]]);
        }

        if (snapshotsResult && snapshotsResult.length > 0) {
          responseData = snapshotsResult.map((snapshot: any) => {
            const meta = typeof snapshot.meta === 'string' ? JSON.parse(snapshot.meta) : snapshot.meta || {};
            const collections = meta.collections || 0;
            const disbursements = meta.disbursements || 0;
            const rawWithdrawals = meta.withdrawals || 0;
            const rawTransactionCharges = meta.transactionCharges || 0;
            
            return {
              date: new Date(snapshot.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
              collections,
              disbursements,
              withdrawals: rawWithdrawals,
              transactionCharges: rawTransactionCharges,
              netCashFlow: parseFloat(snapshot.net_cash_flow || '0'),
              closingBalance: parseFloat(snapshot.closing_balance || '0'),
              openingBalance: parseFloat(snapshot.opening_balance || '0')
            };
          });
        }
      } catch (snapshotError) {
        console.error('Error fetching snapshots:', snapshotError);
      }
    }

    console.log(`🔍 DEBUG: responseData.length = ${responseData.length}, branchName = ${branchName || 'NULL'}`);
    
    // TRACE EXACT CODE PATH
    if (!branchName) {
      console.log(`📍 NO BRANCH: Skipped snapshot processing for All Branches view`);
    } else {
      console.log(`📍 BRANCH SPECIFIED: Processed ${responseData.length} snapshots for ${branchName}`);
    }
    
    if (responseData.length === 0) {
      console.log(`⚠️  No snapshots found - returning empty data (internal database deprecated)`);
      // Internal database fallbacks removed - external APIs only
      // No fallback to raw transactions since internal collections/disbursements are deprecated
      console.warn(`No snapshot data available for ${branchName || 'all branches'} between ${startDate.toISOString().split('T')[0]} and ${endDate.toISOString().split('T')[0]}`);
      
      // Return empty response when no snapshots found
      responseData = [];

      if (period === 'weekly' && responseData.length > 0) {
        const weeklyData: { [key: string]: CashFlowData } = {};
        for (const entry of responseData) {
          const date = new Date(entry.date + ' 2025');
          const weekStart = new Date(date);
          weekStart.setDate(date.getDate() - date.getDay());
          const weekKey = weekStart.toISOString().split('T')[0];

          if (!weeklyData[weekKey]) {
            weeklyData[weekKey] = {
              date: weekStart.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
              collections: 0,
              disbursements: 0,
              withdrawals: 0,
              transactionCharges: 0,
              netCashFlow: 0,
              closingBalance: 0,
            };
          }
          weeklyData[weekKey].collections += entry.collections;
          weeklyData[weekKey].disbursements += entry.disbursements;
          weeklyData[weekKey].withdrawals! += (entry.withdrawals || 0);
          weeklyData[weekKey].transactionCharges! += (entry.transactionCharges || 0);
          weeklyData[weekKey].netCashFlow += entry.netCashFlow;
          weeklyData[weekKey].closingBalance = entry.closingBalance;
        }
        responseData = Object.values(weeklyData);
      } else if (period === 'monthly' && responseData.length > 0) {
        const monthlyData: { [key: string]: CashFlowData } = {};
        for (const entry of responseData) {
          const date = new Date(entry.date + ' 2025');
          const monthKey = `${date.getFullYear()}-${date.getMonth()}`;

          if (!monthlyData[monthKey]) {
            monthlyData[monthKey] = {
              date: date.toLocaleDateString('en-US', { month: 'short', year: 'numeric' }),
              collections: 0,
              disbursements: 0,
              withdrawals: 0,
              transactionCharges: 0,
              netCashFlow: 0,
              closingBalance: 0,
            };
          }
          monthlyData[monthKey].collections += entry.collections;
          monthlyData[monthKey].disbursements += entry.disbursements;
          monthlyData[monthKey].withdrawals! += (entry.withdrawals || 0);
          monthlyData[monthKey].transactionCharges! += (entry.transactionCharges || 0);
          monthlyData[monthKey].netCashFlow += entry.netCashFlow;
          monthlyData[monthKey].closingBalance = entry.closingBalance;
        }
        responseData = Object.values(monthlyData);
      }
    }

    console.log(`🎯 FINAL RESPONSE: ${responseData.length} items, first item:`, responseData[0] || 'NONE');
    console.log(`🎯 JULY 28 DATA:`, responseData.find(d => d.date?.includes('Jul 28')) || 'NOT FOUND');
    
    // Add debug info to response when requested
    const includeDebug = new URL(request.url).searchParams.get('debug') === 'true';
    const response = includeDebug ? {
      data: responseData,
      debug: {
        totalItems: responseData.length,
        branchName: branchName || 'ALL_BRANCHES',
        july28Data: responseData.find(d => d.date?.includes('Jul 28')) || 'NOT_FOUND',
        dataSource: responseData.length > 0 ? 'SUCCESS' : 'EMPTY',
        timestamp: new Date().toISOString()
      }
    } : responseData;
    
    return new Response(JSON.stringify(response), {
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

export const onRequestGet = (context: EventContext<any, any, any>) => {
  console.log("🚨 HISTORICAL API CALLED - DEBUG VERSION 3.0 - FULL TRACE");
  return corsMiddleware(handler)(context);
};
