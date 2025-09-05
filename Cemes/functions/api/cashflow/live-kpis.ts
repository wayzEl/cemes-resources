import type { EventContext } from "@cloudflare/workers-types";
import { PostgresStorage } from "../../_shared/storage";

export async function onRequestGet({ request, env }: EventContext<any, any, any>): Promise<Response> {
  try {
    // Use PostgresStorage for opening balance calculations only
    const storage = new PostgresStorage(env);
    const url = new URL(request.url);
    const rawBranch = url.searchParams.get('branch');
    const isAllBranches = !rawBranch || /^all(\s+branches)?$/i.test(rawBranch);
    const branchName = isAllBranches ? null : rawBranch;

    // Compute "today" in Africa/Nairobi
    const now = new Date();
    const eatFormatter = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Nairobi', year: 'numeric', month: '2-digit', day: '2-digit' });
    const [yStr, mStr, dStr] = eatFormatter.format(now).split('-');
    const eatDateForQueries = new Date(Date.UTC(Number(yStr), Number(mStr) - 1, Number(dStr), 12, 0, 0));
    const todayStr = `${yStr}-${mStr}-${dStr}`;

    console.log(`📊 Fetching live KPIs for ${branchName || 'All Branches'} on ${todayStr} (EAT)`);
    
    // Get entity unit for branch filtering
    let entityUnit: number | undefined;
    if (branchName) {
      try {
        const branchMeta = await storage.getBranchByName(branchName);
        entityUnit = branchMeta?.entityUnit;
        if (!entityUnit) {
          const all = await storage.getAllBranches();
          const found = all.find(b => b.name.toLowerCase() === branchName.toLowerCase());
          entityUnit = found?.entityUnit;
        }
      } catch (e) {
        console.warn(`Could not resolve entity unit for ${branchName}`);
      }
    }

    // Use external APIs for all transaction data
    const apiBaseUrl = url.origin;
    
    // Fetch collections from external API
    const collectionsUrl = entityUnit 
      ? `${apiBaseUrl}/api/cemes/collections-today?investorId=33906&branch=${entityUnit}&startDate=${todayStr}&endDate=${todayStr}`
      : `${apiBaseUrl}/api/cemes/collections-today?investorId=33906&startDate=${todayStr}&endDate=${todayStr}`;
    
    // Fetch disbursements from external API
    const disbursementsUrl = entityUnit
      ? `${apiBaseUrl}/api/cemes/disbursements-today?investorId=33906&branch=${entityUnit}&startDate=${todayStr}&endDate=${todayStr}`
      : `${apiBaseUrl}/api/cemes/disbursements-today?investorId=33906&startDate=${todayStr}&endDate=${todayStr}`;

    // Fetch withdrawals from external API
    const withdrawalsUrl = `${apiBaseUrl}/api/cemes/withdrawals-hybrid`;
    
    console.log(`🔗 Fetching external data: collections, disbursements, withdrawals`);
    
    const [collectionsRes, disbursementsRes, withdrawalsRes] = await Promise.all([
      fetch(collectionsUrl, { signal: AbortSignal.timeout(10000) }),
      fetch(disbursementsUrl, { signal: AbortSignal.timeout(10000) }),
      fetch(withdrawalsUrl, { signal: AbortSignal.timeout(10000) })
    ]);

    // Handle individual API failures gracefully
    let collectionsData: any = [];
    let disbursementsData: any = [];
    let withdrawalsData: any = [];

    if (collectionsRes.ok) {
      collectionsData = await collectionsRes.json();
    } else {
      console.warn(`⚠️ Collections API failed (${collectionsRes.status}), using empty data`);
    }

    if (disbursementsRes.ok) {
      disbursementsData = await disbursementsRes.json();
    } else {
      console.warn(`⚠️ Disbursements API failed (${disbursementsRes.status}), using empty data`);
    }

    if (withdrawalsRes.ok) {
      withdrawalsData = await withdrawalsRes.json();
    } else {
      console.warn(`⚠️ Withdrawals API failed (${withdrawalsRes.status}), using empty data`);
    }
    
    // Process collections data
    const collections = Array.isArray(collectionsData) ? collectionsData : 
                       Array.isArray(collectionsData?.data) ? collectionsData.data :
                       Array.isArray(collectionsData?.result) ? collectionsData.result : [];
    
    // Process disbursements data  
    const disbursements = Array.isArray(disbursementsData) ? disbursementsData :
                         Array.isArray(disbursementsData?.data) ? disbursementsData.data :
                         Array.isArray(disbursementsData?.result) ? disbursementsData.result : [];
    
    // Process withdrawals data (filter to today and branch if specified)
    const withdrawals = Array.isArray(withdrawalsData) ? withdrawalsData :
                       Array.isArray(withdrawalsData?.data) ? withdrawalsData.data :
                       Array.isArray(withdrawalsData?.result) ? withdrawalsData.result : [];
    
    // Filter withdrawals to today
    const todayWithdrawals = withdrawals.filter((w: any) => {
      const wDate = w?.createDate || w?.dateTime || w?.date || w?.createdAt;
      if (!wDate) return false;
      const wDateStr = new Date(wDate).toISOString().split('T')[0];
      return wDateStr === todayStr;
    });

    // If a specific branch is selected, filter withdrawals to that branch as well
    const branchFilteredWithdrawals = (entityUnit && branchName)
      ? todayWithdrawals.filter((w: any) => {
          const wUnit = Number(w?.entityUnit);
          const wBranch = String(w?.branchName || '').toLowerCase();
          return (Number.isFinite(wUnit) && wUnit === entityUnit) || (wBranch === branchName.toLowerCase());
        })
      : todayWithdrawals;
    
    console.log(`📈 Found: ${collections.length} collections, ${disbursements.length} disbursements, ${todayWithdrawals.length} withdrawals`);
    
    // Calculate totals from external API data
    const collectionsToday = collections.reduce((sum: number, t: any) => {
      const amount = Number(t?.transAmount || t?.transactionAmount || t?.amountCollected || t?.amount || t?.value || 0);
      return sum + (Number.isFinite(amount) ? amount : 0);
    }, 0);
    
    const disbursementsToday = disbursements.reduce((sum: number, d: any) => {
      const amount = Number(d?.disbursedAmount || d?.transAmount || d?.amount || d?.value || 0);
      return sum + (Number.isFinite(amount) ? amount : 0);
    }, 0);
    
    const withdrawalsToday = branchFilteredWithdrawals.reduce((sum: number, w: any) => {
      const amount = Number(w?.amount || w?.value || 0);
      return sum + (Number.isFinite(amount) ? amount : 0);
    }, 0);
    
    // Calculate transaction charges from external disbursements and withdrawals
    const disbursementCharges = disbursements.reduce((sum: number, d: any) => {
      const charges = Number(d?.mpesaCharges || d?.charges || d?.transactionCharges || 0);
      return sum + (Number.isFinite(charges) ? charges : 0);
    }, 0);
    
    const withdrawalCharges = branchFilteredWithdrawals.reduce((sum: number, w: any) => {
      const charges = Number(w?.mpesaCharges || w?.charges || w?.transactionCharges || 0);
      return sum + (Number.isFinite(charges) ? charges : 0);
    }, 0);
    
    const transactionCharges = disbursementCharges + withdrawalCharges;
    
    // Use rolling balance calculation like closing-balance-trend endpoint
    let openingBalance = 0;
    if (branchName && entityUnit) {
      try {
        // Get yesterday's closing balance as today's opening balance
        const yesterday = new Date(eatDateForQueries);
        yesterday.setDate(yesterday.getDate() - 1);
        const rollingBalanceUrl = new URL(`${apiBaseUrl}/api/cashflow/rolling-balance`);
        rollingBalanceUrl.searchParams.set('branch', branchName);
        rollingBalanceUrl.searchParams.set('entityUnit', entityUnit.toString());
        rollingBalanceUrl.searchParams.set('startDate', yesterday.toISOString().slice(0, 10));
        rollingBalanceUrl.searchParams.set('endDate', yesterday.toISOString().slice(0, 10));
        rollingBalanceUrl.searchParams.set('useAdminEffective', 'true');
        
        const rbResponse = await fetch(rollingBalanceUrl.toString(), { signal: AbortSignal.timeout(15000) });
        if (rbResponse.ok) {
          const rbData = await rbResponse.json();
          if (rbData.success && rbData.data?.days?.length > 0) {
            openingBalance = rbData.data.days[rbData.data.days.length - 1].cb;
            console.log(`📊 Using rolling balance: ${openingBalance} for ${branchName} on ${todayStr}`);
          }
        }
        
        // Fallback to admin OB if rolling balance failed
        if (openingBalance === 0) {
          openingBalance = await storage.calculateDynamicOpeningBalance(branchName, entityUnit, eatDateForQueries);
          console.log(`📊 Fallback to admin OB: ${openingBalance} for ${branchName} on ${todayStr}`);
        }
      } catch (e) {
        console.error('❌ Error computing rolling opening balance for branch:', e);
        // Final fallback to admin OB
        try {
          openingBalance = await storage.calculateDynamicOpeningBalance(branchName, entityUnit, eatDateForQueries);
        } catch (fallbackError) {
          console.error('❌ Error with admin OB fallback:', fallbackError);
        }
      }
    } else if (!branchName) {
      // For all branches combined, sum individual rolling balances
      try {
        const branches = await storage.getAllBranches();
        const balances = await Promise.all(
          branches.map(async b => {
            try {
              const yesterday = new Date(eatDateForQueries);
              yesterday.setDate(yesterday.getDate() - 1);
              const rollingBalanceUrl = new URL(`${apiBaseUrl}/api/cashflow/rolling-balance`);
              rollingBalanceUrl.searchParams.set('branch', b.name);
              rollingBalanceUrl.searchParams.set('entityUnit', b.entityUnit.toString());
              rollingBalanceUrl.searchParams.set('startDate', yesterday.toISOString().slice(0, 10));
              rollingBalanceUrl.searchParams.set('endDate', yesterday.toISOString().slice(0, 10));
              rollingBalanceUrl.searchParams.set('useAdminEffective', 'true');
              
              const rbResponse = await fetch(rollingBalanceUrl.toString(), { signal: AbortSignal.timeout(10000) });
              if (rbResponse.ok) {
                const rbData = await rbResponse.json();
                if (rbData.success && rbData.data?.days?.length > 0) {
                  return rbData.data.days[rbData.data.days.length - 1].cb;
                }
              }
              // Fallback to admin OB
              return storage.calculateDynamicOpeningBalance(b.name, b.entityUnit, eatDateForQueries).catch(() => 0);
            } catch {
              return 0;
            }
          })
        );
        openingBalance = balances.reduce((a, b) => a + (Number.isFinite(b) ? b : 0), 0);
      } catch (e) {
        console.error('❌ Error computing all-branches rolling opening balance:', e);
      }
    }
    
    // Calculate closing balance with complete formula
    const closingBalance = openingBalance + collectionsToday - disbursementsToday - withdrawalsToday - transactionCharges;
    const netCashFlow = collectionsToday - disbursementsToday - withdrawalsToday - transactionCharges;

    const data = {
      openingBalance,
      collectionsToday,
      disbursementsToday,
      withdrawalsToday,
      transactionCharges,
      closingBalance,
      netCashFlow,
      branchName: branchName || 'All Branches',
      timestamp: new Date().toISOString(),
      formula: {
        description: "Opening + Collections - Disbursements - Withdrawals - Charges = Closing",
        calculation: `${openingBalance} + ${collectionsToday} - ${disbursementsToday} - ${withdrawalsToday} - ${transactionCharges} = ${closingBalance}`
      },
      dataSource: 'EXTERNAL_APIS_ONLY'
    };

    console.log(`✅ Live KPIs calculated (EXTERNAL APIs): Opening ${openingBalance} + Net ${netCashFlow} = Closing ${closingBalance}`);

    return new Response(JSON.stringify(data), {
      headers: { "Content-Type": "application/json" },
    });

  } catch (error) {
    console.error("❌ Live KPIs error:", error);
    return new Response(JSON.stringify({ 
      message: "Failed to fetch live KPIs from external APIs",
      error: (error as any).message,
      timestamp: new Date().toISOString()
    }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}
