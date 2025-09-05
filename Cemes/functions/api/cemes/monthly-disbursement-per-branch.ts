// Cloudflare Pages Function: Proxy to upstream Monthly Disbursement Per Branch API
// Usage: /api/cemes/monthly-disbursement-per-branch?BranchId=50
export async function onRequestGet({ request }: EventContext<any, any, any>): Promise<Response> {
  try {
    const url = new URL(request.url);
    const branchIdParam = url.searchParams.get('branchId') || url.searchParams.get('BranchId');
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

    const externalUrl = `https://api.cemesportal.com/api/Franchise/GetFRANCHISEMonthlyDisbursementPerBranch?BranchId=${branchId}`;
    const resp = await fetch(externalUrl, {
      method: 'POST',
      headers: { 'Accept': 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
      signal: AbortSignal.timeout(30000),
    });

    if (!resp.ok) {
      return new Response(JSON.stringify({ error: `Upstream error ${resp.status}` }), { status: 502, headers: { 'Content-Type': 'application/json' } });
    }

    // Upstream sometimes returns empty body; handle gracefully
    const text = await resp.text();
    const body = text && text.trim().length > 0 ? text : '[]';

    return new Response(body, {
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'public, max-age=60',
      },
    });
  } catch (err: any) {
    return new Response(JSON.stringify({ error: 'Failed to load MonthlyDisbursementPerBranch', message: err?.message || String(err) }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
}
