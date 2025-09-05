import type { EventContext } from "@cloudflare/workers-types";
import { corsMiddleware } from "../../_shared/middleware";
import { PostgresStorage } from "../../_shared/storage";

interface CashFlowData {
  date: string;
  collections: number;
  disbursements: number;
  withdrawals?: number;
  transactionCharges?: number;
  netCashFlow: number;
  closingBalance?: number;
  openingBalance?: number;
}

// --- Timezone utilities (Africa/Nairobi) ---
const EAT_TZ = 'Africa/Nairobi';

function formatDateYYYYMMDDInEAT(date: Date): string {
  // en-CA yields YYYY-MM-DD
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: EAT_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

function daysAgo(date: Date, days: number): Date {
  const d = new Date(date);
  d.setDate(d.getDate() - days);
  return d;
}

function getRollingWindow(period: string): number {
  switch (period) {
    case 'weekly':
      return 28; // last 4 weeks (daily granularity)
    case 'monthly':
      return 90; // last ~3 months (daily granularity)
    case 'daily':
    default:
      return 7; // last 7 days
  }
}

// Lightweight per-request caches
type Caches = {
  entityUnitByBranch: Map<string, number>;
  adminOBByKey: Map<string, number>;
  snapshotByKey: Map<string, any[]>;
};

async function resolveEntityUnit(storage: PostgresStorage, branchName: string, caches?: Caches): Promise<number | undefined> {
  const cacheKey = branchName;
  if (caches?.entityUnitByBranch.has(cacheKey)) return caches!.entityUnitByBranch.get(cacheKey);

  try {
    const branch = await storage.getBranchByName(branchName);
    if (branch?.entityUnit != null) {
      caches?.entityUnitByBranch.set(cacheKey, branch.entityUnit);
      return branch.entityUnit;
    }
  } catch (_) { /* swallow and fallback */ }

  // Fallbacks using direct SQL (rare)
  try {
    const result = await (storage as any).sql(`
      SELECT entity_unit FROM opening_balances
      WHERE branch_name = $1
      ORDER BY effective_date DESC, created_at DESC
      LIMIT 1
    `, [branchName]);
    if (result?.length && result[0]?.entity_unit) {
      const unit = Number(result[0].entity_unit);
      caches?.entityUnitByBranch.set(cacheKey, unit);
      return unit;
    }
  } catch (_) {}
  try {
    const result = await (storage as any).sql(`
      SELECT entity_unit FROM daily_snapshots
      WHERE branch_name = $1
      ORDER BY snapshot_date DESC, created_at DESC
      LIMIT 1
    `, [branchName]);
    if (result?.length && result[0]?.entity_unit) {
      const unit = Number(result[0].entity_unit);
      caches?.entityUnitByBranch.set(cacheKey, unit);
      return unit;
    }
  } catch (_) {}
  return undefined;
}

// Helper function to get standardized snapshot data for a single branch
async function getBranchSnapshotData(storage: PostgresStorage, branchName: string, entityUnit: number | undefined, startDateStr: string, endDateStr: string, caches?: Caches): Promise<any[]> {
  const cacheKey = `${branchName}|${entityUnit ?? 'NA'}|${startDateStr}|${endDateStr}`;
  if (caches?.snapshotByKey.has(cacheKey)) return caches!.snapshotByKey.get(cacheKey)!;
  // Use consistent query logic - prefer entity unit filtering when available
  if (entityUnit != null) {
    const result = await (storage as any).sql(`
      SELECT DISTINCT ON (snapshot_date)
        snapshot_date as date, 
        branch_name,
        entity_unit,
        COALESCE(opening_balance, 0) as opening_balance,
        closing_balance, 
        net_cash_flow, 
        collections,
        disbursements,
        withdrawals,
        COALESCE(transaction_charges, 0) as transaction_charges
      FROM daily_snapshots 
      WHERE branch_name = $1 
        AND entity_unit = $2
        AND snapshot_date >= $3 
        AND snapshot_date <= $4
      ORDER BY snapshot_date, created_at DESC
    `, [branchName, entityUnit, startDateStr, endDateStr]);
    
    if (result && result.length > 0) {
      caches?.snapshotByKey.set(cacheKey, result);
      return result;
    }
  }
  
  // Fallback without entity unit only if no entity unit data exists
  const result = await (storage as any).sql(`
    SELECT DISTINCT ON (snapshot_date)
      snapshot_date as date, 
      branch_name,
      entity_unit,
      COALESCE(opening_balance, 0) as opening_balance,
      closing_balance, 
      net_cash_flow,
      collections,
      disbursements,
      withdrawals,
      COALESCE(transaction_charges, 0) as transaction_charges
    FROM daily_snapshots 
    WHERE branch_name = $1 
      AND snapshot_date >= $2 
      AND snapshot_date <= $3
    ORDER BY snapshot_date, created_at DESC
  `, [branchName, startDateStr, endDateStr]);
  caches?.snapshotByKey.set(cacheKey, result);
  return result;
}

// Helper function to get admin opening balance
async function getAdminOpeningBalance(storage: PostgresStorage, branchName: string, entityUnit: number | undefined, targetDate: string, caches?: Caches): Promise<number> {
  if (!entityUnit) return 0;
  const cacheKey = `${branchName}|${entityUnit}|${targetDate}`;
  if (caches?.adminOBByKey.has(cacheKey)) return caches!.adminOBByKey.get(cacheKey)!;
  
  try {
    const result = await (storage as any).sql(`
      SELECT amount 
      FROM opening_balances 
      WHERE branch_name = $1 AND entity_unit = $2
        AND effective_date <= $3
      ORDER BY effective_date DESC, created_at DESC
      LIMIT 1
    `, [branchName, entityUnit, targetDate]);
    
    if (result && result.length > 0) {
      const amount = Number(result[0]?.amount || 0);
      caches?.adminOBByKey.set(cacheKey, amount);
      return amount;
    }
  } catch (error) {
    console.warn(`Error fetching admin opening balance for ${branchName}:`, error);
  }
  
  return 0;
}

// Helper function to validate and sanitize data
function validateAndSanitizeSnapshot(snapshot: any, index: number, allSnapshots: any[]): CashFlowData {
  // Basic validation - prevent impossible values
  const collections = Math.max(0, Number(snapshot.collections || 0));
  const disbursements = Math.max(0, Number(snapshot.disbursements || 0));
  const withdrawals = Math.max(0, Number(snapshot.withdrawals || 0));
  const transactionCharges = Math.max(0, Number(snapshot.transaction_charges || 0));
  
  // Calculate expected net cash flow
  const expectedNetCashFlow = collections - disbursements - withdrawals - transactionCharges;
  const actualNetCashFlow = Number(snapshot.net_cash_flow || 0);
  
  // Use calculated net cash flow if there's a significant discrepancy
  const netCashFlow = Math.abs(expectedNetCashFlow - actualNetCashFlow) > 1 ? expectedNetCashFlow : actualNetCashFlow;
  
  // Get opening balance with proper cascade
  let openingBalance = Number(snapshot.opening_balance || 0);
  if (index > 0 && (!openingBalance || Math.abs(openingBalance) > 50000000)) {
    // Use previous day's closing if opening balance is 0 or unreasonably high
    const previousClosing = Number(allSnapshots[index - 1].calculatedClosingBalance || allSnapshots[index - 1].closing_balance || 0);
    openingBalance = previousClosing;
  }
  
  // Calculate closing balance with validation
  let closingBalance = openingBalance + netCashFlow;
  const storedClosingBalance = Number(snapshot.closing_balance || 0);
  
  // If stored closing balance seems reasonable, prefer it
  if (Math.abs(storedClosingBalance) < 50000000 && Math.abs(closingBalance - storedClosingBalance) < 1000) {
    closingBalance = storedClosingBalance;
  }
  
  // Store calculated closing balance for next iteration
  (snapshot as any).calculatedClosingBalance = closingBalance;
  
  return {
    date: String(snapshot.date),
    collections,
    disbursements,
    withdrawals,
    transactionCharges,
    netCashFlow,
    closingBalance,
    openingBalance
  };
}

async function handler({ request, env }: EventContext<any, any, any>): Promise<Response> {
  try {
    console.log('🔧 COMPREHENSIVE FIXED HISTORICAL ENDPOINT');
    
    const storage = new PostgresStorage(env);
    const url = new URL(request.url);
    const period = (url.searchParams.get('period') || 'daily').toLowerCase();
    const branchName = url.searchParams.get('branch') || null;
    const includeDebug = url.searchParams.get('debug') === 'true';
    
    console.log(`📊 Processing: period=${period}, branch=${branchName || 'ALL'}`);

    // Normalize date range to Africa/Nairobi timezone using rolling windows
    const today = new Date();
    const endDateStr = formatDateYYYYMMDDInEAT(today);
    const windowDays = getRollingWindow(period);
    const startDateStr = formatDateYYYYMMDDInEAT(daysAgo(today, windowDays - 1));
    
    let responseData: CashFlowData[] = [];
    const caches: Caches = {
      entityUnitByBranch: new Map(),
      adminOBByKey: new Map(),
      snapshotByKey: new Map(),
    };
    const warnings: string[] = [];

    if (branchName) {
      // INDIVIDUAL BRANCH PROCESSING
      console.log(`🏢 Processing individual branch: ${branchName}`);
      
      const entityUnit = await resolveEntityUnit(storage, branchName, caches);
      console.log(`📍 Resolved entity unit for ${branchName}: ${entityUnit || 'NONE'}`);
      
      const snapshotsResult = await getBranchSnapshotData(storage, branchName, entityUnit, startDateStr, endDateStr, caches);
      
      if (snapshotsResult && snapshotsResult.length > 0) {
        // Sort by date
        const sortedSnapshots = snapshotsResult.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
        
        // Apply admin opening balances - check first entry for zero balances AND August 1st specifically
        if (sortedSnapshots.length > 0) {
          // First, handle the first entry for zero/missing opening balances
          const firstDate = sortedSnapshots[0].date;
          if (!sortedSnapshots[0].opening_balance || sortedSnapshots[0].opening_balance === 0) {
            const adminOpeningBalance = await getAdminOpeningBalance(storage, branchName, entityUnit, firstDate, caches);
            if (adminOpeningBalance > 0) {
              sortedSnapshots[0].opening_balance = adminOpeningBalance;
              console.log(`📅 Applied admin opening balance for ${branchName} (${firstDate}): ${adminOpeningBalance}`);
            }
          }
          
          // CRITICAL FIX: Apply August 1st admin overrides to ANY August 1st entry
          for (let i = 0; i < sortedSnapshots.length; i++) {
            const entryDate = sortedSnapshots[i].date;
            const isAugust1st = entryDate === '2025-08-01';
            
            if (isAugust1st) {
              const adminOpeningBalance = await getAdminOpeningBalance(storage, branchName, entityUnit, entryDate, caches);
              if (adminOpeningBalance > 0) {
                const oldBalance = sortedSnapshots[i].opening_balance;
                sortedSnapshots[i].opening_balance = adminOpeningBalance;
                console.log(`🔧 AUGUST 1ST OVERRIDE: ${branchName} (${entryDate}): ${oldBalance} → ${adminOpeningBalance}`);
                
                // Add debug info for August 1st
                if (includeDebug && url.searchParams.get('debug') === 'admin') {
                  sortedSnapshots[i].adminDebug = {
                    originalBalance: oldBalance,
                    adminBalance: adminOpeningBalance,
                    applied: true,
                    reason: 'August 1st override'
                  };
                }
              }
            }
          }
        }
        
        // Process each snapshot with validation
        responseData = sortedSnapshots.map((snapshot, index) => 
          validateAndSanitizeSnapshot(snapshot, index, sortedSnapshots)
        );
        
        console.log(`✅ Processed ${responseData.length} entries for ${branchName}`);
      } else {
        warnings.push(`No snapshots found for ${branchName} between ${startDateStr} and ${endDateStr}`);
      }
      
    } else {
      // ALL BRANCHES PROCESSING - Use single efficient aggregated query
      console.log(`🌐 Processing all branches with single aggregated query`);
      
      try {
        // Get latest snapshot per date per branch with validation
        const aggregatedResult = await (storage as any).sql(`
          WITH latest_snapshots AS (
            SELECT DISTINCT ON (snapshot_date, branch_name)
              snapshot_date as date,
              branch_name,
              entity_unit,
              COALESCE(opening_balance, 0) as opening_balance,
              GREATEST(closing_balance, -50000000) as closing_balance, -- Cap at -50M to prevent extreme negatives
              GREATEST(collections, 0) as collections, -- Ensure non-negative
              GREATEST(disbursements, 0) as disbursements,
              GREATEST(withdrawals, 0) as withdrawals,
              GREATEST(COALESCE(transaction_charges, 0), 0) as transaction_charges,
              net_cash_flow
            FROM daily_snapshots 
            WHERE snapshot_date >= $1 AND snapshot_date <= $2
            ORDER BY snapshot_date, branch_name, created_at DESC
          ),
          aggregated AS (
            SELECT 
              date,
              SUM(collections) as collections,
              SUM(disbursements) as disbursements, 
              SUM(withdrawals) as withdrawals,
              SUM(transaction_charges) as transaction_charges,
              SUM(net_cash_flow) as net_cash_flow,
              SUM(closing_balance) as closing_balance,
              SUM(opening_balance) as opening_balance
            FROM latest_snapshots
            GROUP BY date
          )
          SELECT * FROM aggregated
          ORDER BY date ASC
        `, [startDateStr, endDateStr]);
        
        if (aggregatedResult && aggregatedResult.length > 0) {
          console.log(`📊 Got ${aggregatedResult.length} aggregated data points`);
          
          // Process and validate aggregated data with proper cascade
          responseData = [];
          let previousClosingBalance = 0;
          
          // Get proper starting opening balance for first date (aggregate of all branches)
          if (aggregatedResult.length > 0) {
            const firstDate = new Date(aggregatedResult[0].date);
            try {
              // Calculate aggregate opening balance from all branches
              const branchOpenings = await (storage as any).sql(`
                SELECT DISTINCT branch_name, entity_unit 
                FROM daily_snapshots 
                WHERE snapshot_date = $1
              `, [aggregatedResult[0].date]);
              
              let totalOpening = 0;
              for (const branch of branchOpenings) {
                const branchOpening = await storage.calculateDynamicOpeningBalance(
                  branch.branch_name, 
                  branch.entity_unit, 
                  firstDate
                );
                totalOpening += branchOpening;
              }
              
              previousClosingBalance = totalOpening;
              console.log(`📊 Calculated aggregate opening balance for ${aggregatedResult[0].date}: ${totalOpening}`);
            } catch (error) {
              console.warn(`⚠️ Failed to calculate aggregate opening balance:`, error);
            }
          }
          
          for (let index = 0; index < aggregatedResult.length; index++) {
            const snapshot = aggregatedResult[index];
            
            const collections = Number(snapshot.collections || 0);
            const disbursements = Number(snapshot.disbursements || 0); 
            const withdrawals = Number(snapshot.withdrawals || 0);
            const transactionCharges = Number(snapshot.transaction_charges || 0);
            
            // Calculate expected values
            const expectedNetCashFlow = collections - disbursements - withdrawals - transactionCharges;
            const actualNetCashFlow = Number(snapshot.net_cash_flow || 0);
            
            // Use calculated if stored value seems wrong
            const netCashFlow = Math.abs(expectedNetCashFlow - actualNetCashFlow) > 1000 ? expectedNetCashFlow : actualNetCashFlow;
            
            // Calculate opening balance with proper cascade
            let openingBalance = index === 0 ? previousClosingBalance : previousClosingBalance;
            
            console.log(`💰 Date ${snapshot.date}: opening=${openingBalance}, netCashFlow=${netCashFlow}`);
            
            // Calculate closing balance
            let closingBalance = openingBalance + netCashFlow;
            const storedClosing = Number(snapshot.closing_balance || 0);
            
            // If stored closing seems reasonable, prefer it
            if (Math.abs(storedClosing) < 50000000 && Math.abs(closingBalance - storedClosing) < 10000) {
              closingBalance = storedClosing;
            }
            
            // Cap extreme values
            if (Math.abs(closingBalance) > 100000000) {
              closingBalance = openingBalance + netCashFlow; // Recalculate ignoring stored value
              console.log(`⚠️  Capped extreme closing balance for ${snapshot.date}`);
            }
            
            responseData.push({
              date: String(snapshot.date),
              collections,
              disbursements,
              withdrawals, 
              transactionCharges,
              netCashFlow,
              closingBalance,
              openingBalance
            });
            
            previousClosingBalance = closingBalance;
          }
          
          console.log(`✅ Processed ${responseData.length} aggregated entries with validation`);
        } else {
          console.log(`⚠️  No aggregated data found`);
          warnings.push(`No aggregated data found between ${startDateStr} and ${endDateStr}`);
        }
        
      } catch (aggregationError) {
        console.error('❌ Aggregation error:', aggregationError);
        // Fallback: return empty array rather than crash
        responseData = [];
      }
    }
    
    console.log(`🎯 RESPONSE SUMMARY: ${responseData.length} entries, branch: ${branchName || 'ALL'}`);
    
    // Add debug info to response when requested
    const seen = new Set(responseData.map(d => d.date));
    const missingDates: string[] = [];
    {
      const start = new Date(`${startDateStr}T12:00:00Z`); // midday UTC to align with EAT date
      for (let i = 0; i < windowDays; i++) {
        const d = new Date(start);
        d.setUTCDate(start.getUTCDate() + i);
        const iso = d.toISOString().split('T')[0];
        if (!seen.has(iso)) missingDates.push(iso);
      }
    }

    const response = includeDebug ? {
      data: responseData,
      debug: {
        totalItems: responseData.length,
        branchName: branchName || 'ALL_BRANCHES',
        dataSource: responseData.length > 0 ? 'SUCCESS' : 'EMPTY',
        timestamp: new Date().toISOString(),
        dateRange: `${startDateStr} to ${endDateStr}`,
        timezone: EAT_TZ,
        windowDays,
        period,
        expectedDays: windowDays,
        returnedDays: seen.size,
        missingDays: missingDates.length,
        missingDates,
        warnings,
        formula: {
          description: "Opening + Collections - Disbursements - Withdrawals - Charges = Closing",
          components: ["collections", "disbursements", "withdrawals", "transactionCharges"]
        }
      }
    } : responseData;
    
    return new Response(JSON.stringify(response), {
      headers: { "Content-Type": "application/json" },
    });
  } catch (error) {
    console.error("❌ Historical cashflow error:", error);
    return new Response(JSON.stringify({ 
      message: "Failed to fetch historical cash flow data",
      error: (error as any).message,
      timestamp: new Date().toISOString()
    }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}

export const onRequestGet = (context: EventContext<any, any, any>) => {
  console.log("🚨 FIXED HISTORICAL API CALLED - EMERGENCY VERSION");
  return corsMiddleware(handler)(context);
};
