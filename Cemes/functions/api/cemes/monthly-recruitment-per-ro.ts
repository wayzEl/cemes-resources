// Cloudflare Pages Function: Proxy FRANCHISE Monthly Recruitment Per RO
// Usage (GET): /api/cemes/monthly-recruitment-per-ro?branchId=50
// Proxies a POST request to the external API and returns JSON.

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

    const externalUrl = `https://api.cemesportal.com/api/Franchise/GetFRANCHISEMonthlyRecruitmentPerRO?BranchId=${encodeURIComponent(String(branchId))}`;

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

    const text = await resp.text();
    const body = text || '[]';

    return new Response(body, {
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'public, max-age=60',
      },
    });
  } catch (err: any) {
    return new Response(
      JSON.stringify({ error: 'Failed to load MonthlyRecruitmentPerRO', message: err?.message || String(err) }),
      { status: 500, headers: { 'Content-Type': 'application/json' } }
    );
  }
}
