import type { EventContext } from "@cloudflare/workers-types";
import { corsMiddleware } from "../../_shared/middleware";
import { PostgresStorage } from "../../_shared/storage";

async function testResolveEntityUnit(url: URL, storage: PostgresStorage, branchName: string): Promise<any> {
  const result = {
    branch: branchName,
    apiResult: null as any,
    openingBalanceResult: null as any,
    dailySnapshotResult: null as any,
    finalResolution: null as number | undefined,
    error: null as string | null
  };

  // Test 1: API resolution
  try {
    const branchesResp = await fetch(`${url.origin}/api/branches/cemes-branches`, { method: 'GET', signal: AbortSignal.timeout(10000) });
    if (branchesResp.ok) {
      const branchesData: any = await branchesResp.json();
      const branch = branchesData.branches?.find((b: any) => b.name === branchName);
      result.apiResult = {
        found: !!branch,
        entityUnit: branch?.entityUnit,
        wouldReturn: !!branch?.entityUnit
      };
      if (branch?.entityUnit) {
        result.finalResolution = branch.entityUnit;
        return result;
      }
    } else {
      result.apiResult = { error: `API failed: ${branchesResp.status}` };
    }
  } catch (err) {
    result.apiResult = { error: (err as any).message };
  }

  // Test 2: Opening balances fallback
  try {
    const obResult = await (storage as any).sql(`
      SELECT entity_unit FROM opening_balances
      WHERE branch_name = $1
      ORDER BY effective_date DESC, created_at DESC
      LIMIT 1
    `, [branchName]);
    result.openingBalanceResult = {
      found: obResult?.length > 0,
      entityUnit: obResult?.[0]?.entity_unit,
      wouldReturn: !!(obResult?.length && obResult[0]?.entity_unit)
    };
    if (obResult?.length && obResult[0]?.entity_unit) {
      result.finalResolution = Number(obResult[0].entity_unit);
      return result;
    }
  } catch (err) {
    result.openingBalanceResult = { error: (err as any).message };
  }

  // Test 3: Daily snapshots fallback
  try {
    const dsResult = await (storage as any).sql(`
      SELECT entity_unit FROM daily_snapshots
      WHERE branch_name = $1
      ORDER BY snapshot_date DESC, created_at DESC
      LIMIT 1
    `, [branchName]);
    result.dailySnapshotResult = {
      found: dsResult?.length > 0,
      entityUnit: dsResult?.[0]?.entity_unit,
      wouldReturn: !!(dsResult?.length && dsResult[0]?.entity_unit)
    };
    if (dsResult?.length && dsResult[0]?.entity_unit) {
      result.finalResolution = Number(dsResult[0].entity_unit);
      return result;
    }
  } catch (err) {
    result.dailySnapshotResult = { error: (err as any).message };
  }

  result.finalResolution = undefined;
  result.error = "No entity unit could be resolved";
  return result;
}

async function handler({ request, env }: EventContext<any, any, any>): Promise<Response> {
  try {
    const storage = new PostgresStorage(env);
    const url = new URL(request.url);
    const branchName = url.searchParams.get('branch');

    if (!branchName) {
      return new Response(JSON.stringify({
        error: "Branch name is required",
        usage: "?branch=KASARANI"
      }), {
        status: 400,
        headers: { "Content-Type": "application/json" }
      });
    }

    const resolution = await testResolveEntityUnit(url, storage, branchName);

    return new Response(JSON.stringify(resolution, null, 2), {
      headers: { 
        "Content-Type": "application/json",
        "Cache-Control": "no-cache"
      }
    });

  } catch (error) {
    console.error("❌ Entity unit resolution diagnostics error:", error);
    return new Response(JSON.stringify({
      error: "Failed to test entity unit resolution",
      message: (error as any).message,
      timestamp: new Date().toISOString()
    }), {
      status: 500,
      headers: { "Content-Type": "application/json" }
    });
  }
}

export const onRequestGet = (context: EventContext<any, any, any>) => {
  return corsMiddleware(handler)(context);
};









