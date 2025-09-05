import type { EventContext } from "@cloudflare/workers-types";
import { requireAuth } from "../../../_shared/middleware";
import { D1Storage, PostgresStorage } from "../../../_shared/storage";

export async function onRequestGet({ request, env }: EventContext<any, any, any>): Promise<Response> {
  if (!requireAuth(request as unknown as Request)) {
    return new Response(JSON.stringify({ message: "Not authenticated" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  try {
    const usePostgres = !!(env.POSTGRES_URL || env.DATABASE_URL);
    const storage = usePostgres ? new PostgresStorage(env) : new D1Storage(env.DB);

    // Build official branch -> entityUnit map from branches endpoint
    const url = new URL(request.url);
    const officialMap = new Map<string, number>();
    try {
      const resp = await fetch(`${url.origin}/api/branches/cemes-branches`, { method: 'GET', signal: AbortSignal.timeout(15000) });
      if (resp.ok) {
        const data: any = await resp.json();
        (data.branches || []).forEach((b: any) => {
          if (b?.name && b?.entityUnit != null) {
            officialMap.set(String(b.name).trim().toUpperCase(), Number(b.entityUnit));
          }
        });
      }
    } catch (_) {}

    // Fetch all opening balance rows
    let rows: any[] = [];
    if (usePostgres && (storage as any).sql) {
      rows = await (storage as any).sql(`
        SELECT id, branch_name, entity_unit, amount, effective_date, created_at, created_by
        FROM opening_balances
        ORDER BY branch_name ASC, effective_date DESC, created_at DESC
      `);
    } else {
      // D1 fallback
      const list = await (storage as D1Storage).getOpeningBalances();
      rows = list.map(r => ({
        id: r.id,
        branch_name: r.branchName,
        entity_unit: r.entityUnit,
        amount: r.amount,
        effective_date: r.effectiveDate,
        created_at: r.createdAt,
        created_by: r.createdBy
      }));
    }

    // Group by branch
    const byBranch = new Map<string, any[]>();
    for (const r of rows) {
      const key = String(r.branch_name || '').trim().toUpperCase();
      if (!byBranch.has(key)) byBranch.set(key, []);
      byBranch.get(key)!.push(r);
    }

    const mismatches: any[] = [];
    const duplicates: any[] = [];

    for (const [branch, list] of byBranch.entries()) {
      const official = officialMap.get(branch);
      if (official == null) continue;

      // Mismatch: any row with entity_unit != official
      const wrong = list.filter(r => Number(r.entity_unit) !== official);
      if (wrong.length > 0) {
        mismatches.push({ branchName: branch, officialEntityUnit: official, count: wrong.length, sample: wrong.slice(0, 3).map(r => ({ id: r.id, entity_unit: r.entity_unit })) });
      }

      // Duplicates for official unit: more than one row
      const forOfficial = list.filter(r => Number(r.entity_unit) === official);
      if (forOfficial.length > 1) {
        // Keep the first (already ordered by effective_date desc, created_at desc)
        const keep = forOfficial[0];
        const extra = forOfficial.slice(1).map(r => r.id);
        duplicates.push({ branchName: branch, officialEntityUnit: official, keepId: keep.id, deleteIds: extra });
      }
    }

    return new Response(JSON.stringify({ success: true, mismatches, duplicates, totalBranches: byBranch.size }), {
      headers: { "Content-Type": "application/json" },
    });
  } catch (error: any) {
    console.error('Error scanning mismatches:', error);
    return new Response(JSON.stringify({ success: false, message: 'Failed to scan mismatches', error: error?.message }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}





