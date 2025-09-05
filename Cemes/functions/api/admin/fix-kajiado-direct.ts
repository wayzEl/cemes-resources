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
      status: 'pending'
    };

    console.log(`🔧 KAJIADO August 5th Direct Fix - Action: ${action || 'analyze'}`);

    if (!storage.sql) {
      throw new Error('Database connection not available');
    }

    // Check the actual table schema first
    const tableInfo = await storage.sql(`
      SELECT column_name, data_type 
      FROM information_schema.columns 
      WHERE table_name = 'cash_flow_snapshots' 
      ORDER BY ordinal_position
    `);

    results.tableSchema = tableInfo;

    // Get current snapshots for KAJIADO on August 5th
    const snapshots = await storage.sql(`
      SELECT * FROM cash_flow_snapshots 
      WHERE branch_name = 'KAJIADO' 
        AND date = '2025-08-05'
      ORDER BY created_at DESC
    `);

    results.currentSnapshots = snapshots;

    if (snapshots.length === 0) {
      results.status = 'no_snapshots_found';
      return new Response(JSON.stringify(results, null, 2), {
        headers: { "Content-Type": "application/json" },
      });
    }

    // Find the snapshot with the 138K disbursement
    let targetSnapshot = null;
    for (const snapshot of snapshots) {
      if (snapshot.meta) {
        const meta = JSON.parse(snapshot.meta);
        if (meta.disbursements === 138000) {
          targetSnapshot = snapshot;
          break;
        }
      }
    }

    if (!targetSnapshot) {
      results.status = 'target_snapshot_not_found';
      return new Response(JSON.stringify(results, null, 2), {
        headers: { "Content-Type": "application/json" },
      });
    }

    results.targetSnapshot = targetSnapshot;
    const currentMeta = JSON.parse(targetSnapshot.meta);

    if (action === 'fix') {
      // Get correct disbursements from CEMES API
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
        }
      } catch (apiError) {
        console.error('CEMES API error:', apiError);
      }

      // Calculate corrected values
      const openingBalance = parseFloat(targetSnapshot.opening_balance || '0');
      const collections = currentMeta.collections || 0;
      const withdrawals = currentMeta.withdrawals || 0;
      const transactionCharges = currentMeta.transactionCharges || 0;
      
      const correctedNetCashFlow = collections - correctDisbursements - withdrawals - transactionCharges;
      const correctedClosingBalance = openingBalance + correctedNetCashFlow;

      const correctedMeta = {
        ...currentMeta,
        disbursements: correctDisbursements,
        source: 'corrected_august_5th_direct',
        originalDisbursements: currentMeta.disbursements,
        correctionTimestamp: new Date().toISOString()
      };

      // Update the snapshot
      await storage.sql(`
        UPDATE cash_flow_snapshots 
        SET closing_balance = $1,
            net_cash_flow = $2,
            meta = $3
        WHERE id = $4
      `, [
        correctedClosingBalance.toString(),
        correctedNetCashFlow.toString(),
        JSON.stringify(correctedMeta),
        targetSnapshot.id
      ]);

      results.correction = {
        before: {
          disbursements: currentMeta.disbursements,
          closingBalance: parseFloat(targetSnapshot.closing_balance || '0'),
          netCashFlow: currentMeta.netCashFlow || 0
        },
        after: {
          disbursements: correctDisbursements,
          closingBalance: correctedClosingBalance,
          netCashFlow: correctedNetCashFlow
        },
        changes: {
          disbursementsDiff: correctDisbursements - currentMeta.disbursements,
          closingBalanceDiff: correctedClosingBalance - parseFloat(targetSnapshot.closing_balance || '0')
        }
      };

      results.status = 'corrected';
      console.log(`✅ Corrected KAJIADO August 5th: ${currentMeta.disbursements} → ${correctDisbursements} KES`);

    } else {
      results.analysis = {
        foundSnapshots: snapshots.length,
        targetSnapshotFound: !!targetSnapshot,
        currentDisbursements: currentMeta.disbursements,
        needsCorrection: currentMeta.disbursements !== 0
      };
      results.status = 'analyzed';
    }

    return new Response(JSON.stringify(results, null, 2), {
      headers: { "Content-Type": "application/json" },
    });

  } catch (error) {
    console.error("❌ KAJIADO direct fix error:", error);
    return new Response(JSON.stringify({ 
      message: "Failed to fix KAJIADO snapshot directly",
      error: error.message,
      timestamp: new Date().toISOString()
    }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}

















