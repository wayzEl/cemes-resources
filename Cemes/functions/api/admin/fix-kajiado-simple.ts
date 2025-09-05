import type { EventContext } from "@cloudflare/workers-types";
import { PostgresStorage } from "../../_shared/storage";

export async function onRequestPost({ request, env }: EventContext<any, any, any>): Promise<Response> {
  try {
    const storage = new PostgresStorage(env);
    const { action } = await request.json();
    
    console.log(`🔧 KAJIADO August 5th Simple Fix - Action: ${action || 'fix'}`);

    if (!storage.sql) {
      throw new Error('Database connection not available');
    }

    if (action === 'fix') {
      const branchName = 'KAJIADO';
      const targetDate = '2025-08-05';

      // Resolve entity unit from branches endpoint
      let entityUnit = 28;
      try {
        const origin = 'https://'+(env?.CF_PAGES_URL || '');
        const branchesResp = await fetch(`${origin ? origin : ''}/api/branches/cemes-branches`, { method: 'GET', signal: AbortSignal.timeout(10000) });
        if (branchesResp.ok) {
          const data: any = await branchesResp.json();
          const branch = data.branches?.find((b: any) => b.name === branchName);
          if (branch?.entityUnit) entityUnit = branch.entityUnit;
        }
      } catch (e) {
        console.warn('⚠️ Failed to resolve entity unit from branches endpoint, using fallback 28');
      }

      // 1) Load the snapshot row
      const rows = await storage.sql(`
        SELECT id, date, opening_balance, closing_balance, net_cash_flow, meta
        FROM cash_flow_snapshots
        WHERE branch_name = $1 AND entity_unit = $2 AND date = $3
        ORDER BY created_at DESC
        LIMIT 1
      `, [branchName, entityUnit, targetDate]);

      if (!rows || rows.length === 0) {
        return new Response(JSON.stringify({
          status: 'no-op',
          message: 'No snapshot found to correct',
          branchName,
          entityUnit,
          targetDate,
        }, null, 2), { headers: { 'Content-Type': 'application/json' } });
      }

      const row = rows[0];
      const openingBalance = Number(row.opening_balance || 0);
      const meta = row.meta ? JSON.parse(row.meta) : {};

      const collections = Number(meta.collections || 0);
      const withdrawals = Number(meta.withdrawals || 0);
      const transactionCharges = Number(meta.transactionCharges || 0);
      const originalDisbursements = Number(meta.disbursements || 0);

      const correctedDisbursements = 0; // enforced fix
      const correctedNetCashFlow = collections - correctedDisbursements - withdrawals - transactionCharges;
      const correctedClosingBalance = openingBalance + correctedNetCashFlow;

      const correctedMeta = {
        ...meta,
        disbursements: correctedDisbursements,
        originalDisbursements,
        correctionTimestamp: new Date().toISOString(),
        correctionReason: 'Removed erroneous 138K disbursement based on CEMES API',
        source: 'corrected_august_5th'
      };

      // 2) Update deterministically by id
      const update = await storage.sql(`
        UPDATE cash_flow_snapshots
        SET closing_balance = $1,
            net_cash_flow = $2,
            meta = $3,
            updated_at = NOW()
        WHERE id = $4
      `, [
        correctedClosingBalance.toString(),
        correctedNetCashFlow.toString(),
        JSON.stringify(correctedMeta),
        row.id
      ]);

      return new Response(JSON.stringify({
        timestamp: new Date().toISOString(),
        action: 'fix',
        status: 'completed',
        branchName,
        entityUnit,
        targetDate,
        correction: {
          before: {
            disbursements: originalDisbursements,
            closingBalance: Number(row.closing_balance || 0),
            netCashFlow: Number(row.net_cash_flow || 0)
          },
          after: {
            disbursements: correctedDisbursements,
            closingBalance: correctedClosingBalance,
            netCashFlow: correctedNetCashFlow
          }
        },
        update
      }, null, 2), { headers: { 'Content-Type': 'application/json' } });

    } else {
      return new Response(JSON.stringify({
        timestamp: new Date().toISOString(),
        action: 'analyze',
        message: 'Ready to fix KAJIADO August 5th snapshot',
        target: { branch: 'KAJIADO', entityUnit: 28, date: '2025-08-05' }
      }, null, 2), { headers: { 'Content-Type': 'application/json' } });
    }

  } catch (error: any) {
    console.error("❌ KAJIADO simple fix error:", error);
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

