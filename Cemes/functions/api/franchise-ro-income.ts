export async function onRequest(context: EventContext<{}, any, Record<string, unknown>>) {
  const { request } = context;
  const url = new URL(request.url);
  const branchId = url.searchParams.get('branchId');

  // CORS headers
  const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Accept',
  };

  // Handle preflight requests
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  if (!branchId) {
    return new Response(JSON.stringify({ error: 'branchId parameter is required' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }

  try {
    console.log(`🔄 Proxying franchise RO request for branchId: ${branchId}`);
    
    const franchiseUrl = `https://api.cemesportal.com/api/Cemes/GetFRANCHISEMonthToDateIncomePerBranchRO?BranchId=${encodeURIComponent(branchId)}`;
    
    const response = await fetch(franchiseUrl, {
      method: 'POST',
      headers: {
        'Accept': 'application/json',
        'Content-Type': 'application/json'
      }
    });

    if (!response.ok) {
      console.error(`❌ Franchise API error: ${response.status} ${response.statusText}`);
      throw new Error(`Franchise API error: ${response.status}`);
    }

    const data = await response.json();
    console.log(`✅ Franchise RO data retrieved for branch ${branchId}:`, data);

    return new Response(JSON.stringify(data), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });

  } catch (error) {
    console.error('💥 Error fetching franchise RO data:', error);
    return new Response(JSON.stringify({ 
      error: 'Failed to fetch franchise RO data',
      details: error instanceof Error ? error.message : String(error)
    }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
}
