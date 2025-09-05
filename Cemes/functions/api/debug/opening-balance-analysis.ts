import type { EventContext } from "@cloudflare/workers-types";
import { PostgresStorage } from "../../_shared/storage";

export async function onRequestGet({ request, env }: EventContext<any, any, any>): Promise<Response> {
  try {
    const storage = new PostgresStorage(env);
    const url = new URL(request.url);
    const branchName = url.searchParams.get('branch') || 'KAJIADO';
    
    const analysis: any = {
      timestamp: new Date().toISOString(),
      branchName,
      investigation: {}
    };

    console.log(`🔍 Analyzing opening balance for ${branchName}`);

    // Resolve entity unit from branches endpoint
    let entityUnit = 28;
    try {
      const branchesResp = await fetch(`${url.origin}/api/branches/cemes-branches`, { method: 'GET', signal: AbortSignal.timeout(10000) });
      if (branchesResp.ok) {
        const data: any = await branchesResp.json();
        const branch = data.branches?.find((b: any) => b.name === branchName);
        if (branch?.entityUnit) entityUnit = branch.entityUnit;
      }
    } catch (_) {}

    if ((storage as any).sql) {
      const allBranchBalances = await (storage as any).sql(`
        SELECT id, branch_name, entity_unit, amount, effective_date, created_at, created_by
        FROM opening_balances 
        WHERE branch_name = $1
        ORDER BY entity_unit, effective_date DESC, created_at DESC
      `, [branchName]);
      
      analysis.investigation.allOpeningBalances = allBranchBalances;
      analysis.investigation.totalEntries = allBranchBalances.length;
      
      const byEntityUnit = allBranchBalances.reduce((acc: any, entry: any) => {
        acc[entry.entity_unit] = acc[entry.entity_unit] || [];
        acc[entry.entity_unit].push(entry);
        return acc;
      }, {} as Record<string, any[]>);
      
      analysis.investigation.groupedByEntityUnit = byEntityUnit;
      analysis.investigation.entityUnits = Object.keys(byEntityUnit);
      
      const duplicates = Object.entries(byEntityUnit).filter(([unit, entries]: any) => entries.length > 1);
      analysis.investigation.duplicates = duplicates;
      analysis.investigation.hasDuplicates = duplicates.length > 0;
      
      const unitQuery = await (storage as any).sql(`
        SELECT id, branch_name, entity_unit, amount, effective_date, created_at, created_by
        FROM opening_balances 
        WHERE branch_name = $1 AND entity_unit = $2
        ORDER BY effective_date DESC, created_at DESC
      `, [branchName, entityUnit]);
      
      analysis.investigation.unitQuery = unitQuery;
      analysis.investigation.unitFound = unitQuery.length > 0;
      if (unitQuery.length > 0) analysis.investigation.unitLatest = unitQuery[0];
      
      const snapshots = await (storage as any).sql(`
        SELECT branch_name, entity_unit, closing_balance, snapshot_date, created_at
        FROM daily_snapshots 
        WHERE branch_name = $1
        ORDER BY snapshot_date DESC, created_at DESC
        LIMIT 10
      `, [branchName]);
      
      analysis.investigation.recentSnapshots = snapshots;
      
      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);
      const yesterdayStr = yesterday.toISOString().split('T')[0];
      
      const yesterdaySnapshots = snapshots.filter((s: any) => s.snapshot_date === yesterdayStr);
      analysis.investigation.yesterdaySnapshots = yesterdaySnapshots;
      analysis.investigation.yesterdayFound = yesterdaySnapshots.length > 0;
      
      const today = new Date();
      try {
        const calculatedOpening = await storage.calculateDynamicOpeningBalance(branchName, entityUnit, today);
        analysis.investigation.calculatedOpeningBalance = calculatedOpening;
        analysis.investigation.calculationSuccess = true;
      } catch (calcError: any) {
        analysis.investigation.calculationError = calcError.message;
        analysis.investigation.calculationSuccess = false;
      }
      
      analysis.investigation.summary = {
        hasMultipleEntityUnits: Object.keys(byEntityUnit).length > 1,
        hasDuplicateEntityUnits: duplicates.length > 0,
        unitExists: unitQuery.length > 0,
        yesterdaySnapshotExists: yesterdaySnapshots.length > 0,
        openingBalanceIsNegative: (analysis.investigation.calculatedOpeningBalance ?? 0) < 0,
        possibleIssues: [] as string[]
      };
      
      if (duplicates.length > 0) {
        analysis.investigation.summary.possibleIssues.push(`Found duplicate entries for entity units: ${duplicates.map(([unit]) => unit).join(', ')}`);
      }
      if (unitQuery.length === 0) {
        analysis.investigation.summary.possibleIssues.push(`No opening balance found for entity unit ${entityUnit}`);
      }
      if (yesterdaySnapshots.length === 0) {
        analysis.investigation.summary.possibleIssues.push('No snapshot found for yesterday - may default to admin opening balance');
      }
      if ((analysis.investigation.calculatedOpeningBalance ?? 0) < 0) {
        analysis.investigation.summary.possibleIssues.push('Calculated opening balance is negative - indicates data corruption or calculation error');
      }
      
      analysis.investigation.recommendations = [] as string[];
      if (duplicates.length > 0) {
        analysis.investigation.recommendations.push('Remove duplicate opening balance entries, keeping only the latest for each entity unit');
      }
      if (unitQuery.length === 0) {
        analysis.investigation.recommendations.push(`Create a proper opening balance entry for ${branchName} entity unit ${entityUnit}`);
      }
      if ((analysis.investigation.calculatedOpeningBalance ?? 0) < 0) {
        analysis.investigation.recommendations.push('Investigate snapshot data or cumulative calculation logic for negative balances');
      }
    }

    return new Response(JSON.stringify(analysis, null, 2), {
      headers: { "Content-Type": "application/json" },
    });

  } catch (error: any) {
    console.error("❌ Opening balance analysis error:", error);
    return new Response(JSON.stringify({ 
      message: "Failed to analyze opening balance",
      error: error.message,
      timestamp: new Date().toISOString()
    }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}

