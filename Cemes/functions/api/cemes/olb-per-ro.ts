// Cloudflare Pages Function: Proxy OLB per RO (Outstanding Loan Balance per RO)
// Usage (GET): /api/cemes/olb-per-ro?investorId=33906
// Proxies a POST request to the external API and returns JSON.

export async function onRequestGet({ request }: any): Promise<Response> {
  try {
    const url = new URL(request.url);
    const investorId = url.searchParams.get('investorId') || '33906';

    const externalUrl = `https://api.cemesportal.com/api/Franchise/OLBPerRO?investorId=${encodeURIComponent(investorId)}`;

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
      JSON.stringify({ error: 'Failed to load OLB per RO', message: err?.message || String(err) }),
      { status: 500, headers: { 'Content-Type': 'application/json' } }
    );
  }
}
