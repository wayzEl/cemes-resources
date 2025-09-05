// Rolling balance API endpoint - endpoints-only calculation
import { neon } from '@neondatabase/serverless';
import { 
  resolveEntityUnit, 
  getProxyCollectionsData, 
  getProxyDisbursementsData, 
  getWithdrawalsData,
  groupTransactionsByDate,
  getAdminOpeningBalance,
  getAdminClosingBalance 
} from '../../_shared/cashflow';

interface Env {
  DATABASE_URL: string;
  POSTGRES_URL: string;
}

interface DailyBalance {
  date: string;
  ob: number;
  collections: number;
  disbursements: number;
  disbCharges: number;
  withdrawals: number;
  wdCharges: number;
  chargesTotal: number;
  net: number;
  cb: number;
}

interface RollingBalanceResponse {
  success: boolean;
  data?: {
    branch: string;
    entityUnit: number;
    startingOb: number;
    effectiveDateUsed: string;
    finalCb: number;
    days: DailyBalance[];
  };
  error?: string;
}

export const onRequestGet = async (context: { request: Request; env: Env }) => {
  try {
    const { searchParams } = new URL(context.request.url);
    const branch = searchParams.get('branch');
    const startDate = searchParams.get('startDate');
    const endDate = searchParams.get('endDate');
    const useAdminEffective = searchParams.get('useAdminEffective') !== 'false';
    const baseUrl = searchParams.get('baseUrl') || 'https://mybranch.cemesportal.com';

    if (!branch || !startDate || !endDate) {
      return new Response(JSON.stringify({ 
        success: false, 
        error: 'Missing required parameters: branch, startDate, endDate' 
      }), { 
        status: 400, 
        headers: { 'Content-Type': 'application/json' } 
      });
    }

    // Initialize DB connection if available; allow degraded mode when unavailable
    const dbUrl = context.env.DATABASE_URL || context.env.POSTGRES_URL;
    const hasDb = !!dbUrl;
    const sql = hasDb ? neon(dbUrl) : (null as any);

    // Resolve entityUnit (with environment override support)
    const entityOverride = searchParams.get('entityUnit');
    let entityUnit: number;
    try {
      if (entityOverride && Number.isFinite(Number(entityOverride))) {
        entityUnit = Number(entityOverride);
      } else {
        entityUnit = await resolveEntityUnit(branch, sql, baseUrl, undefined);
      }
    } catch (e: any) {
      console.warn(`⚠️ entityUnit resolution failed for ${branch}:`, e?.message || String(e));
      return new Response(JSON.stringify({
        success: false,
        error: `Unable to resolve entityUnit for branch ${branch}`,
        code: 'ENTITY_RESOLUTION_FAILED'
      }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }
    
    // Get admin closing balance - admin sets CB for effective date, which becomes next day's OB
    let adminCbResult = await getAdminClosingBalance(branch, entityUnit, startDate, sql);
    let startingOb = 0;
    let effectiveDateUsed = adminCbResult.effectiveDate;
    let adjustedStartDate = startDate;
  
    // If we found an admin CB on or before start date
    if (adminCbResult.amount > 0) {
      if (adminCbResult.effectiveDate === startDate) {
        // Admin set CB for exactly this date - we need to calculate what the OB was
        console.log(`📅 Admin set CB ${adminCbResult.amount} for ${startDate}, calculating OB from transactions`);
        
        try {
          // Get transactions for this specific date to work backwards to OB
          const dayCollections = await getProxyCollectionsData(entityUnit, startDate, startDate, baseUrl);
          const dayDisbursements = await getProxyDisbursementsData(entityUnit, startDate, startDate, baseUrl);  
          const dayWithdrawals = await getWithdrawalsData(entityUnit, branch, startDate, startDate, sql, baseUrl);
          
          const dayGrouped = groupTransactionsByDate(dayCollections, dayDisbursements, dayWithdrawals);
          const dayData = dayGrouped[startDate] || { collections: 0, disbursements: 0, disbCharges: 0, withdrawals: 0, wdCharges: 0 };
          const dayNet = dayData.collections - dayData.disbursements - dayData.withdrawals - dayData.disbCharges - dayData.wdCharges;
          
          // CB = OB + Net, so OB = CB - Net
          startingOb = adminCbResult.amount - dayNet;
          console.log(`🧮 Calculated OB: ${adminCbResult.amount} (admin CB) - ${dayNet} (day net) = ${startingOb}`);
        } catch (e) {
          console.warn(`⚠️ Failed to calculate OB from admin CB, using admin CB as OB: ${e}`);
          startingOb = adminCbResult.amount;
        }
      } else {
        // Admin set CB for a previous date - need to roll forward to start date
        console.log(`🔄 Rolling admin CB ${adminCbResult.amount} from ${effectiveDateUsed} to ${startDate}`);
        
        try {
          // Roll forward from admin CB date to start date
          const rollCollections = await getProxyCollectionsData(entityUnit, effectiveDateUsed, startDate, baseUrl);
          const rollDisbursements = await getProxyDisbursementsData(entityUnit, effectiveDateUsed, startDate, baseUrl);  
          const rollWithdrawals = await getWithdrawalsData(entityUnit, branch, effectiveDateUsed, startDate, sql, baseUrl);
          
          const rollGrouped = groupTransactionsByDate(rollCollections, rollDisbursements, rollWithdrawals);
          
          let runningCb = adminCbResult.amount; // Start with admin CB
          const rollStart = new Date(effectiveDateUsed);
          rollStart.setDate(rollStart.getDate() + 1); // Start from day after admin CB date
          const rollEnd = new Date(startDate);
          rollEnd.setDate(rollEnd.getDate() - 1); // End day before start date
          
          for (let d = new Date(rollStart); d <= rollEnd; d.setDate(d.getDate() + 1)) {
            const dateKey = d.toISOString().slice(0, 10);
            const dayData = rollGrouped[dateKey] || { collections: 0, disbursements: 0, disbCharges: 0, withdrawals: 0, wdCharges: 0 };
            const net = dayData.collections - dayData.disbursements - dayData.withdrawals - dayData.disbCharges - dayData.wdCharges;
            runningCb += net;
            console.log(`📅 Rolling ${dateKey}: CB ${runningCb - net} + net ${net} = ${runningCb}`);
          }
          
          startingOb = runningCb;
          console.log(`✅ Rolled forward to OB: ${startingOb} for ${startDate}`);
        } catch (e) {
          console.warn(`⚠️ Failed to roll admin CB forward: ${e}`);
          startingOb = adminCbResult.amount;
        }
      }
    }
    
    // If no admin CB found, try to get the most recent one
    if (startingOb === 0) {
      console.warn(`⚠️ No admin closing balance found <= ${startDate}, attempting to fetch latest...`);
      let latestRows: any[] | null = null;
      if (sql) {
        try {
          latestRows = await sql`
            SELECT amount, effective_date::date as effective_date
            FROM opening_balances 
            WHERE (branch_name ILIKE ${`%${branch}%`} OR entity_unit = ${entityUnit})
            ORDER BY effective_date DESC, created_at DESC
            LIMIT 1
          `;
        } catch (e) {
          console.warn('⚠️ DB error fetching latest admin balance; continuing in degraded mode');
        }
      }
      
      if (latestRows && latestRows.length > 0) {
        const latestAmount = Number(latestRows[0].amount) || 0;
        const latestDate = new Date(latestRows[0].effective_date).toISOString().slice(0, 10);
        
        if (latestDate < startDate) {
          // Roll forward from latest admin CB date to start date
          console.log(`🔄 Rolling from latest admin CB ${latestAmount} on ${latestDate} to ${startDate}`);
          try {
            const rollCollections = await getProxyCollectionsData(entityUnit, latestDate, startDate, baseUrl);
            const rollDisbursements = await getProxyDisbursementsData(entityUnit, latestDate, startDate, baseUrl);  
            const rollWithdrawals = await getWithdrawalsData(entityUnit, branch, latestDate, startDate, sql, baseUrl);
            
            const rollGrouped = groupTransactionsByDate(rollCollections, rollDisbursements, rollWithdrawals);
            
            let runningCb = latestAmount; // Start with admin CB
            const rollStart = new Date(latestDate);
            rollStart.setDate(rollStart.getDate() + 1); // Start from day after admin CB date
            const rollEnd = new Date(startDate);
            rollEnd.setDate(rollEnd.getDate() - 1); // End day before start date
            
            for (let d = new Date(rollStart); d <= rollEnd; d.setDate(d.getDate() + 1)) {
              const dateKey = d.toISOString().slice(0, 10);
              const dayData = rollGrouped[dateKey] || { collections: 0, disbursements: 0, disbCharges: 0, withdrawals: 0, wdCharges: 0 };
              const net = dayData.collections - dayData.disbursements - dayData.withdrawals - dayData.disbCharges - dayData.wdCharges;
              runningCb += net;
            }
            
            startingOb = runningCb;
            effectiveDateUsed = latestDate;
            console.log(`✅ Rolled CB to OB: ${startingOb} for ${startDate}`);
          } catch (e) {
            console.warn(`⚠️ Failed to roll latest CB forward: ${e}`);
            startingOb = latestAmount;
            effectiveDateUsed = latestDate;
          }
        } else {
          startingOb = latestAmount;
          effectiveDateUsed = latestDate;
        }
      }
    }
    
    console.log(`🏛️ Admin opening balance for ${branch}: ${startingOb} (effective from ${effectiveDateUsed})`);

    if (startingOb === 0) {
      console.warn(`⚠️ No admin opening balance found for ${branch} (entityUnit: ${entityUnit})`);
    }

    // Fetch transaction data from proxy endpoints using adjusted start date (degraded: default to empty on failure)
    let collections: any[] = [];
    let disbursements: any[] = [];
    let withdrawals: any[] = [];
    try {
      collections = await getProxyCollectionsData(entityUnit, adjustedStartDate, endDate, baseUrl);
    } catch (e: any) {
      console.warn(`⚠️ collections fetch failed (${branch} ${adjustedStartDate}..${endDate}):`, e?.message || String(e));
      collections = [];
    }
    try {
      disbursements = await getProxyDisbursementsData(entityUnit, adjustedStartDate, endDate, baseUrl);
    } catch (e: any) {
      console.warn(`⚠️ disbursements fetch failed (${branch} ${adjustedStartDate}..${endDate}):`, e?.message || String(e));
      disbursements = [];
    }
    try {
      withdrawals = await getWithdrawalsData(entityUnit, branch, adjustedStartDate, endDate, sql, baseUrl);
    } catch (e: any) {
      console.warn(`⚠️ withdrawals fetch failed (${branch} ${adjustedStartDate}..${endDate}):`, e?.message || String(e));
      withdrawals = [];
    }

    // Group by date
    const grouped = groupTransactionsByDate(collections, disbursements, withdrawals);

    // Generate date range using adjusted start date
    const start = new Date(adjustedStartDate);
    const end = new Date(endDate);
    const dates: string[] = [];
    for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
      dates.push(d.toISOString().slice(0, 10));
    }

    // Compute rolling balances
    const days: DailyBalance[] = [];
    let ob = startingOb;

    for (const date of dates) {
      const dayData = grouped[date] || { 
        collections: 0, 
        disbursements: 0, 
        disbCharges: 0, 
        withdrawals: 0, 
        wdCharges: 0 
      };
      
      const chargesTotal = dayData.disbCharges + dayData.wdCharges;
      const net = dayData.collections - dayData.disbursements - dayData.withdrawals - chargesTotal;
      const cb = ob + net;

      days.push({
        date,
        ob,
        collections: dayData.collections,
        disbursements: dayData.disbursements,
        disbCharges: dayData.disbCharges,
        withdrawals: dayData.withdrawals,
        wdCharges: dayData.wdCharges,
        chargesTotal,
        net,
        cb
      });

      ob = cb; // Roll forward
    }

    const response: RollingBalanceResponse = {
      success: true,
      data: {
        branch,
        entityUnit,
        startingOb,
        effectiveDateUsed,
        finalCb: days.length > 0 ? days[days.length - 1].cb : startingOb,
        days
      }
    };

    return new Response(JSON.stringify(response), {
      headers: { 
        'Content-Type': 'application/json',
        'Cache-Control': 'max-age=60' // 1 minute cache
      }
    });

  } catch (error) {
    console.error('Rolling balance API error:', error);
    const message = error instanceof Error ? error.message : 'Internal server error';
    const quota = /compute\s*time\s*quota|exceed(ed|ing).*quota/i.test(message);
    return new Response(JSON.stringify({ 
      success: false, 
      error: message,
      code: quota ? 'NEON_COMPUTE_QUOTA_EXCEEDED' : 'INTERNAL_ERROR'
    }), { 
      status: quota ? 503 : 500, 
      headers: { 'Content-Type': 'application/json' } 
    });
  }
};
