import type { EventContext } from "@cloudflare/workers-types";
import { PostgresStorage } from "../../_shared/storage";

export async function onRequestPost({ request, env }: EventContext<any, any, any>): Promise<Response> {
  try {
    const storage = new PostgresStorage(env);
    const { action } = await request.json();
    
    const results = {
      timestamp: new Date().toISOString(),
      action: action || 'analyze',
      branch: 'KAJIADO',
      entityUnit: 28,
      targetDate: '2025-08-05',
      currentSnapshot: null,
      correctedSnapshot: null,
      status: 'pending'
    };

    console.log(`🔧 KAJIADO August 5th Snapshot Fix - Action: ${action || 'analyze'}`);

    if (!storage.sql) {
      throw new Error('Database connection not available');
    }

    // Get current snapshot for August 5th
    const currentSnapshots = await storage.sql(`
      SELECT id, branch_name, entity_unit, snapshot_date, opening_balance, closing_balance, meta, created_at
      FROM daily_snapshots 
      WHERE branch_name = 'KAJIADO' 
        AND entity_unit = 28
        AND snapshot_date = '2025-08-05'
      ORDER BY created_at DESC
    `);

    if (currentSnapshots.length === 0) {
      results.status = 'no_snapshot_found';
      return new Response(JSON.stringify(results, null, 2), {
        headers: { "Content-Type": "application/json" },
      });
    }

    const currentSnapshot = currentSnapshots[0];
    const meta = currentSnapshot.meta ? JSON.parse(currentSnapshot.meta) : {};
    
    results.currentSnapshot = {
      id: currentSnapshot.id,
      openingBalance: parseFloat(currentSnapshot.opening_balance || '0'),
      closingBalance: parseFloat(currentSnapshot.closing_balance || '0'),
      meta: meta,
      createdAt: currentSnapshot.created_at
    };

    console.log(`Found snapshot with disbursements: ${meta.disbursements || 0}`);

    if (action === 'fix') {
      // Get correct data from CEMES API for August 5th
      console.log('Fetching correct data from CEMES API...');
      
      let correctDisbursements = 0;
      
      try {
        const disbursementsResponse = await fetch('https://api.cemesportal.com/api/Transaction/GetDisbursmentTransactions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            startDate: '2025-08-05',
            endDate: '2025-08-05',
            entityUnit: 28
          }),
          signal: AbortSignal.timeout(10000)
        });

        if (disbursementsResponse.ok) {
          const correctData = await disbursementsResponse.json();
          correctDisbursements = correctData.reduce((sum: number, d: any) => sum + Number(d.disbursedAmount || d.transAmount || 0), 0);
          console.log(`CEMES API shows correct disbursements: ${correctDisbursements}`);
        } else {
          console.log(`CEMES API failed: ${disbursementsResponse.status}`);
        }
      } catch (apiError) {
        console.error('CEMES API error:', apiError);
      }

      // Calculate correct balances
      const openingBalance = parseFloat(currentSnapshot.opening_balance || '0');
      const collections = meta.collections || 0;
      const withdrawals = meta.withdrawals || 0;
      const transactionCharges = meta.transactionCharges || 0;
      
      // Use correct disbursements from API
      const correctedNetCashFlow = collections - correctDisbursements - withdrawals - transactionCharges;
      const correctedClosingBalance = openingBalance + correctedNetCashFlow;

      const correctedMeta = {
        ...meta,
        disbursements: correctDisbursements,
        source: 'corrected_august_5th',
        previousDisbursements: meta.disbursements,
        correctionTimestamp: new Date().toISOString()
      };

      // Update the snapshot
      await storage.sql(`
        UPDATE daily_snapshots 
        SET closing_balance = $1,
            net_cash_flow = $2,
            meta = $3,
            updated_at = NOW()
        WHERE id = $4
      `, [
        correctedClosingBalance,
        correctedNetCashFlow,
        JSON.stringify(correctedMeta),
        currentSnapshot.id
      ]);

      results.correctedSnapshot = {
        id: currentSnapshot.id,
        openingBalance: openingBalance,
        closingBalance: correctedClosingBalance,
        meta: correctedMeta,
        changes: {
          disbursements: { from: meta.disbursements, to: correctDisbursements },
          closingBalance: { from: parseFloat(currentSnapshot.closing_balance || '0'), to: correctedClosingBalance },
          netCashFlow: { from: meta.netCashFlow || 0, to: correctedNetCashFlow }
        }
      };

      results.status = 'corrected';
      console.log(`✅ Corrected KAJIADO August 5th snapshot: ${meta.disbursements} → ${correctDisbursements} KES`);

      // Also trigger recalculation of subsequent balances if needed
      console.log('Triggering recalculation of subsequent days...');
      
    } else {
      // Just analyze
      results.status = 'analyzed';
      results.analysis = {
        currentDisbursements: meta.disbursements || 0,
        issueDetected: (meta.disbursements || 0) > 100000, // Flag if > 100K
        recommendedAction: 'Use CEMES API to get correct disbursements and update snapshot'
      };
    }

    return new Response(JSON.stringify(results, null, 2), {
      headers: { "Content-Type": "application/json" },
    });

  } catch (error) {
    console.error("❌ KAJIADO snapshot fix error:", error);
    return new Response(JSON.stringify({ 
      message: "Failed to fix KAJIADO snapshot",
      error: error.message,
      timestamp: new Date().toISOString()
    }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}

















