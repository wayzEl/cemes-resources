import type { EventContext } from "@cloudflare/workers-types";
import { D1Storage, PostgresStorage } from "../../_shared/storage";
import { requireAuth } from "../../_shared/middleware";

export async function onRequestGet({ request, env }: EventContext<any, any, any>): Promise<Response> {
  if (!requireAuth(request as unknown as Request)) {
    return new Response(JSON.stringify({ message: "Not authenticated" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  try {
    // Prefer PostgresStorage if DATABASE_URL/POSTGRES_URL is configured, else fall back to D1
    const usePostgres = !!(env.POSTGRES_URL || env.DATABASE_URL);
    const storage = usePostgres ? new PostgresStorage(env) : new D1Storage(env.DB);
    const openingBalances = await storage.getOpeningBalances();

    // Build official branch -> entityUnit map
    const url = new URL(request.url);
    let officialMap = new Map<string, number>();
    try {
      const resp = await fetch(`${url.origin}/api/branches/cemes-branches`, { method: 'GET', signal: AbortSignal.timeout(10000) });
      if (resp.ok) {
        const data: any = await resp.json();
        (data.branches || []).forEach((b: any) => {
          if (b?.name && b?.entityUnit != null) officialMap.set(String(b.name).trim().toUpperCase(), Number(b.entityUnit));
        });
      }
    } catch (_) {
      // Ignore; fallback to raw list
    }

    // Only show the latest entry per branch, preferring the official entityUnit mapping
    const normalizeBranch = (name: any) => (typeof name === 'string' ? name.trim().toUpperCase() : String(name));
    const toMs = (value: any): number => {
      if (value == null) return 0;
      if (typeof value === 'number') {
        return value > 1e12 ? value : value * 1000;
      }
      const ts = Date.parse(value);
      return isNaN(ts) ? 0 : ts;
    };

    const grouped = new Map<string, any[]>();
    for (const ob of openingBalances as any[]) {
      const key = normalizeBranch(ob.branchName);
      if (!grouped.has(key)) grouped.set(key, []);
      grouped.get(key)!.push(ob);
    }

    const pickLatest = (items: any[]) => {
      return items.reduce((best, cur) => {
        const bestEff = toMs(best.effectiveDate);
        const bestCre = toMs(best.createdAt);
        const curEff = toMs(cur.effectiveDate);
        const curCre = toMs(cur.createdAt);
        if (curEff > bestEff) return cur;
        if (curEff === bestEff && curCre > bestCre) return cur;
        return best;
      }, items[0]);
    };

    const latestOnly: any[] = [];
    for (const [branch, items] of grouped.entries()) {
      const officialUnit = officialMap.get(branch);
      const candidates = officialUnit != null ? items.filter(i => Number(i.entityUnit) === officialUnit) : items;
      latestOnly.push(pickLatest(candidates.length > 0 ? candidates : items));
    }

    return new Response(JSON.stringify(latestOnly), {
      headers: { "Content-Type": "application/json" },
    });
  } catch (error) {
    console.error('Error fetching opening balances:', error);
    return new Response(JSON.stringify({ message: "Failed to fetch opening balances" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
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
    const body = (await request.json()) as any;
    const branchName: string = body?.branchName;
    let entityUnit: number = Number(body?.entityUnit);
    const amount = body?.amount;
    const effectiveDate = body?.effectiveDate;
    
    if (!branchName || !entityUnit || !amount || !effectiveDate) {
      return new Response(JSON.stringify({ message: "Missing required fields" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    // Resolve official entity unit mapping and override if mismatch
    try {
      const url = new URL(request.url);
      const resp = await fetch(`${url.origin}/api/branches/cemes-branches`, { method: 'GET', signal: AbortSignal.timeout(10000) });
      if (resp.ok) {
        const data: any = await resp.json();
        const official = (data.branches || []).find((b: any) => String(b.name).trim().toUpperCase() === branchName.trim().toUpperCase());
        if (official?.entityUnit != null) {
          entityUnit = Number(official.entityUnit);
        }
      }
    } catch (_) {
      // ignore mapping errors, proceed with provided entityUnit
    }

    // Parse date safely to avoid timezone issues
    const parsedDate = new Date(effectiveDate + 'T00:00:00.000Z');
    
    await storage.setOpeningBalance(
      branchName,
      entityUnit,
      parseFloat(amount),
      parsedDate,
      'admin' // Placeholder for user ID
    );
      
    return new Response(JSON.stringify({ message: `Successfully set opening balance for ${branchName}` }), {
      headers: { "Content-Type": "application/json" },
    });

  } catch (error) {
    console.error('Error creating/updating opening balance:', error);
    return new Response(JSON.stringify({ message: "Failed to create/update opening balance" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}
