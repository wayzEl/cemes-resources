import type { EventContext } from "@cloudflare/workers-types";
import { requireAuth } from "../../../_shared/middleware";
import { D1Storage, PostgresStorage } from "../../../_shared/storage";

interface BulkRowInput {
  branchName: string;
  amount: number;
}

interface BulkRequestBody {
  effectiveDate: string; // YYYY-MM-DD
  rows: BulkRowInput[];
}

export async function onRequestPost({ request, env }: EventContext<any, any, any>): Promise<Response> {
  if (!requireAuth(request as unknown as Request)) {
    return new Response(JSON.stringify({ message: "Not authenticated" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  try {
    const usePostgres = !!(env.POSTGRES_URL || env.DATABASE_URL);
    const storage = usePostgres ? new PostgresStorage(env) : new D1Storage(env.DB);

    const body = (await request.json()) as BulkRequestBody;
    const effectiveDateStr = body?.effectiveDate;
    const rows = Array.isArray(body?.rows) ? body.rows : [];

    if (!effectiveDateStr || rows.length === 0) {
      return new Response(JSON.stringify({ message: "Missing effectiveDate or rows" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    const normalizeBranch = (name: string) => (name || '').trim().toUpperCase();

    // Fetch official branch -> entityUnit map from API
    const url = new URL(request.url);
    const branchMap = new Map<string, number>();
    try {
      const resp = await fetch(`${url.origin}/api/branches/cemes-branches`, { method: 'GET', signal: AbortSignal.timeout(15000) });
      if (resp.ok) {
        const data: any = await resp.json();
        (data.branches || []).forEach((b: any) => {
          if (b?.name && b?.entityUnit != null) {
            const normalizedName = normalizeBranch(String(b.name));
            branchMap.set(normalizedName, Number(b.entityUnit));
          }
        });
      }
    } catch (_) {
      // If API mapping fails, we'll fall back to storage
    }

    // Get all branches from storage as fallback (bulk operation to avoid subrequest limits)
    let storageBranches: any[] = [];
    try {
      storageBranches = await storage.getAllBranches();
      storageBranches.forEach((b: any) => {
        if (b?.name && b?.entityUnit != null) {
          const normalizedName = normalizeBranch(String(b.name));
          // Only set if not already in branchMap from API
          if (!branchMap.has(normalizedName)) {
            branchMap.set(normalizedName, Number(b.entityUnit));
          }
        }
      });
    } catch (_) {
      // Storage fallback also failed
    }

    const effectiveDate = new Date(effectiveDateStr);
    if (isNaN(effectiveDate.getTime())) {
      return new Response(JSON.stringify({ message: "Invalid effectiveDate" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    // Deduplicate rows by branch; last occurrence wins
    const latestByBranch = new Map<string, BulkRowInput>();
    for (const row of rows) {
      if (!row || !row.branchName || row.amount == null || isNaN(Number(row.amount))) continue;
      latestByBranch.set(normalizeBranch(row.branchName), { branchName: normalizeBranch(row.branchName), amount: Number(row.amount) });
    }

    let updated = 0;
    let created = 0;
    const errors: Array<{ branchName: string; reason: string; }> = [];

    // Prepare bulk operations - resolve entity units (no individual DB calls)
    const bulkBalances: Array<{branchName: string, entityUnit: number, amount: number, effectiveDate: Date, createdBy: string}> = [];
    
    for (const [branchKey, item] of latestByBranch.entries()) {
      const entityUnit = branchMap.get(branchKey);
      
      if (entityUnit == null) {
        errors.push({ branchName: item.branchName, reason: 'Unknown branch or entity unit' });
        continue;
      }

      bulkBalances.push({
        branchName: item.branchName,
        entityUnit,
        amount: Number(item.amount),
        effectiveDate,
        createdBy: 'admin-bulk'
      });
    }

    // Perform bulk operation to avoid subrequest limits
    if (bulkBalances.length > 0) {
      try {
        const result = await storage.bulkSetOpeningBalances(bulkBalances);
        updated = result.updated;
        created = result.created;
      } catch (e: any) {
        // If bulk operation fails, add all remaining as errors
        bulkBalances.forEach(balance => {
          errors.push({ branchName: balance.branchName, reason: e?.message || 'Bulk operation failed' });
        });
      }
    }

    return new Response(JSON.stringify({
      success: true,
      effectiveDate: effectiveDateStr,
      total: latestByBranch.size,
      updated,
      created,
      errors,
    }), {
      headers: { "Content-Type": "application/json" },
    });

  } catch (error: any) {
    console.error('Error in bulk opening balances:', error);
    return new Response(JSON.stringify({ message: 'Failed to process bulk opening balances', error: error?.message } ), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}





