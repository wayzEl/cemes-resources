/**
 * Monthly RO Collection Rate (ROCR) API
 * Fetches collection performance data for all Relationship Officers
 */

export async function onRequest(context: any) {
  try {
    const url = new URL(context.request.url);
    const branchId = url.searchParams.get('branchId');
    
    // Build the external API URL with optional branchId parameter
    let externalApiUrl = 'https://api.cemesportal.com/api/Cemes/GetMonthlyROCR';
    if (branchId) {
      externalApiUrl += `?BranchId=${branchId}`;
    }
    
    const response = await fetch(externalApiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': '0'
      }
    });

    if (!response.ok) {
      throw new Error(`External API failed: ${response.status} ${response.statusText}`);
    }

    const data = await response.json();
    
    // Transform the data to include calculated metrics
    const transformedData = data.map((ro: any) => ({
      totalDue: ro.totalDue || 0,
      collectedAmount: ro.collectedAmount || 0,
      pending: ro.pending || 0,
      collectionRate: ro.cr || 0,
      branch: ro.branch?.trim() || '',
      ro: ro.ro?.trim() || '',
      entity: ro.entity || 0,
      // Additional calculated fields
      collectionPercentage: ro.cr || 0,
      expectedAmount: ro.totalDue || 0,
      actualCollection: ro.collectedAmount || 0
    }));

    return new Response(JSON.stringify(transformedData), {
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type'
      }
    });

  } catch (error) {
    console.error('Monthly ROCR API Error:', error);
    
    return new Response(JSON.stringify({ 
      error: 'Failed to fetch monthly ROCR data',
      details: error instanceof Error ? error.message : 'Unknown error'
    }), {
      status: 500,
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*'
      }
    });
  }
}
