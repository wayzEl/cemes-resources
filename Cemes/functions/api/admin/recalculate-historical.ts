import type { EventContext } from "@cloudflare/workers-types";
import { requireAuth } from "../../_shared/middleware";
import { D1Storage, PostgresStorage } from "../../_shared/storage";

export async function onRequestPost({ request, env }: EventContext<any, any, any>): Promise<Response> {
  if (!requireAuth(request)) {
    return new Response(JSON.stringify({ message: "Not authenticated" }), {
      status: 401,
      headers: { 
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Credentials": "true"
      },
    });
  }

  try {
    const { branchName, entityUnit, fromDate } = await request.json();
    
    if (!branchName || !entityUnit || !fromDate) {
      return new Response(JSON.stringify({ message: "Missing required fields" }), {
        status: 400,
        headers: { 
          "Content-Type": "application/json",
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Credentials": "true"
        },
      });
    }

    console.log(`🔄 Recalculation started for ${branchName} (${entityUnit}) from ${fromDate}`);
    
    // Use PostgresStorage for production (Neon database)
    const storage = new PostgresStorage(env);
    
    // Get the opening balance for the fromDate
    const startDate = new Date(fromDate);
    const openingBalance = await storage.calculateDynamicOpeningBalance(
      branchName, 
      entityUnit, 
      startDate
    );
    
    console.log(`📊 Starting balance for ${branchName}: ${openingBalance}`);
    
    // Recalculate all days from fromDate to today
    const today = new Date();
    const currentDate = new Date(startDate);
    let previousClosing = openingBalance;
    let recalculatedCount = 0;
    const recalculatedDays = [];
    
    while (currentDate <= today) {
      const dateStr = currentDate.toISOString().split('T')[0];
      
      try {
        console.log(`⚙️ Processing ${dateStr} for ${branchName}...`);
        
        // Get transactions for this day using entity-unit filtered sums when available
        let collectionsTotal = 0;
        let disbursementsTotal = 0;
        let disbursementCharges = 0;
        let withdrawalsTotal = 0;
        let withdrawalCharges = 0;

        try {
          if (storage instanceof PostgresStorage && (storage as any).sql) {
            const [cRes, dRes, wRes] = await Promise.all([
              (storage as any).sql(`SELECT COALESCE(SUM(trans_amount), 0) AS total FROM collections WHERE branch_name = $1 AND entity_unit = $2 AND trans_time::date = $3`, [branchName, entityUnit, dateStr]),
              (storage as any).sql(`SELECT COALESCE(SUM(disbursed_amount), 0) AS disbursed, COALESCE(SUM(mpesa_charges), 0) AS charges FROM disbursements WHERE branch_name = $1 AND entity_unit = $2 AND trans_time::date = $3`, [branchName, entityUnit, dateStr]),
              (storage as any).sql(`SELECT COALESCE(SUM(amount), 0) AS total, COALESCE(SUM(mpesa_charges), 0) AS charges FROM withdrawals WHERE branch_name = $1 AND entity_unit = $2 AND create_date::date = $3`, [branchName, entityUnit, dateStr])
            ]);

            collectionsTotal = parseFloat(cRes[0]?.total || '0');
            disbursementsTotal = parseFloat(dRes[0]?.disbursed || '0');
            disbursementCharges = parseFloat(dRes[0]?.charges || '0');
            withdrawalsTotal = parseFloat(wRes[0]?.total || '0');
            withdrawalCharges = parseFloat(wRes[0]?.charges || '0');
          } else {
            const [collections, disbursements, withdrawals] = await Promise.all([
              storage.getCollections(new Date(dateStr), new Date(dateStr), branchName),
              storage.getDisbursements(new Date(dateStr), new Date(dateStr), branchName),
              storage.getWithdrawals(new Date(dateStr), new Date(dateStr), branchName)
            ]);
            collectionsTotal = collections.reduce((sum, c) => sum + (parseFloat(c.transAmount?.toString() || '0')), 0);
            disbursementsTotal = disbursements.reduce((sum, d) => sum + (parseFloat(d.disbursedAmount?.toString() || d.transAmount?.toString() || '0')), 0);
            disbursementCharges = disbursements.reduce((sum, d) => sum + (parseFloat(d.mpesaCharges?.toString() || '0')), 0);
            withdrawalsTotal = withdrawals.reduce((sum, w) => sum + (parseFloat(w.amount?.toString() || '0')), 0);
            withdrawalCharges = withdrawals.reduce((sum, w) => sum + (parseFloat(w.mpesaCharges?.toString() || '0')), 0);
          }
        } catch (aggErr) {
          console.error(`❌ Error aggregating transactions for ${dateStr}:`, aggErr);
        }
        const transactionCharges = disbursementCharges + withdrawalCharges;
        
        const netCashFlow = collectionsTotal - disbursementsTotal - withdrawalsTotal - transactionCharges;
        const closingBalance = previousClosing + netCashFlow;
        
        // Update or create snapshot using storage method
        try {
          // Check if we have PostgresStorage with SQL access
          if (storage instanceof PostgresStorage && (storage as any).sql) {
            await (storage as any).sql(`
              INSERT INTO cash_flow_snapshots (
                branch_name, entity_unit, date, 
                opening_balance, closing_balance, net_cash_flow, 
                meta
              )
              VALUES (
                $1, $2, $3, $4, $5, $6, $7
              )
              ON CONFLICT (branch_name, entity_unit, date) 
              DO UPDATE SET
                opening_balance = EXCLUDED.opening_balance,
                closing_balance = EXCLUDED.closing_balance,
                net_cash_flow = EXCLUDED.net_cash_flow,
                meta = EXCLUDED.meta,
                updated_at = CURRENT_TIMESTAMP
            `, [
              branchName, entityUnit, dateStr,
              previousClosing, closingBalance, netCashFlow,
              JSON.stringify({
                collections: collectionsTotal,
                disbursements: disbursementsTotal,
                withdrawals: withdrawalsTotal,
                transactionCharges,
                source: 'recalculation'
              })
            ]);
          } else {
            console.log(`⚠️ Storage SQL not available, skipping snapshot persistence for ${dateStr}`);
            // Continue without saving to allow the calculation to complete
          }
        } catch (insertError) {
          console.error(`❌ Error inserting snapshot for ${dateStr}:`, insertError);
          // Continue with next day even if snapshot save fails
        }
        
        recalculatedDays.push({
          date: dateStr,
          openingBalance: previousClosing,
          collections: collectionsTotal,
          disbursements: disbursementsTotal,
          withdrawals: withdrawalsTotal,
          transactionCharges,
          netCashFlow,
          closingBalance
        });
        
        console.log(`✅ ${dateStr}: Opening ${previousClosing} + Net ${netCashFlow} = Closing ${closingBalance}`);
        
        previousClosing = closingBalance;
        recalculatedCount++;
        
      } catch (dayError) {
        console.error(`❌ Error processing ${dateStr}:`, dayError);
        // Continue with next day even if one fails
      }
      
      currentDate.setDate(currentDate.getDate() + 1);
    }
    
    const endTime = new Date();
    const message = `✅ Recalculated ${recalculatedCount} days of historical data for ${branchName}`;
    console.log(message);
    
    return new Response(JSON.stringify({
      success: true,
      message,
      branchName,
      entityUnit,
      fromDate,
      toDate: today.toISOString().split('T')[0],
      recalculatedCount,
      startingBalance: openingBalance,
      finalBalance: previousClosing,
      recalculatedDays: recalculatedDays.slice(-5), // Return last 5 days for verification
      timestamp: endTime.toISOString()
    }), {
      headers: { 
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Credentials": "true"
      },
    });
    
  } catch (error) {
    console.error('❌ Recalculation error:', error);
    return new Response(JSON.stringify({
      success: false,
      message: "Failed to recalculate historical data",
      error: error.message,
      timestamp: new Date().toISOString()
    }), {
      status: 500,
      headers: { 
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Credentials": "true"
      },
    });
  }
}

// Handle CORS preflight requests
export async function onRequestOptions({ request }: EventContext<any, any, any>): Promise<Response> {
  return new Response(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
      "Access-Control-Allow-Credentials": "true",
      "Access-Control-Max-Age": "86400",
    },
  });
}
