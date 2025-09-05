import type { EventContext } from "@cloudflare/workers-types";

interface FunnelItem {
  roid: number;
  branchId: number;
  ro: string | null;
  branch: string | null;
  disbursedAmount: number;
  customerCount: number;
  loanCount: number;
  productId: number;
  productName: string | null;
  customerStage: string;
}

export async function onRequestGet({ request }: EventContext<any, any, any>): Promise<Response> {
  try {
    const url = new URL(request.url);
    const branchIdParam = url.searchParams.get('branchId');

    if (!branchIdParam) {
      return new Response(JSON.stringify({ error: 'Missing branchId query param' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const branchId = Number(branchIdParam);
    if (!Number.isFinite(branchId)) {
      return new Response(JSON.stringify({ error: 'Invalid branchId' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const externalUrl = `https://api.cemesportal.com/api/Franchise/GetFRANCHISEMonthlyPerformanceFunnel?BranchId=${branchId}`;
    const resp = await fetch(externalUrl, {
      method: 'POST',
      headers: {
        'Accept': 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({}),
      signal: AbortSignal.timeout(30000),
    });

    if (!resp.ok) {
      return new Response(JSON.stringify({ error: `Upstream error ${resp.status}` }), {
        status: 502,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const data = (await resp.json()) as FunnelItem[];
    const arrayData = Array.isArray(data) ? data : [];

    // Normalize to chart-friendly format
    const normalized = arrayData.map(item => ({
      name: String(item.customerStage ?? 'Unknown'),
      value: Number(item.customerCount ?? 0) || 0,
      branchId: item.branchId ?? branchId,
      branch: item.branch ?? null,
      loanCount: Number(item.loanCount ?? 0) || 0,
      disbursedAmount: Number(item.disbursedAmount ?? 0) || 0,
    }));

    // Add simple percentage vs max for display
    const maxVal = normalized.reduce((m, it) => Math.max(m, it.value), 0) || 1;
    const withPct = normalized.map(it => ({
      ...it,
      percentage: Math.round((it.value / maxVal) * 100),
    }));

    return new Response(JSON.stringify({
      branchId,
      count: withPct.length,
      stages: withPct,
    }), {
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'public, max-age=180',
      }
    });
  } catch (err: any) {
    return new Response(JSON.stringify({ error: 'Failed to load performance funnel', message: err?.message || String(err) }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
}
