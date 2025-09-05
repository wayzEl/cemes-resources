import type { EventContext } from "@cloudflare/workers-types";

export async function onRequestGet({ request, env }: EventContext<any, any, any>): Promise<Response> {
  try {
    const url = new URL(request.url);
    const branchId = url.searchParams.get('branchId');
    
    if (!branchId) {
      return new Response(JSON.stringify({ error: "branchId parameter is required" }), {
        status: 400,
        headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
      });
    }

    // Call the CEMES API to get real portfolio data
    const cemesResponse = await fetch(`https://api.cemesportal.com/api/franchise/GetInvestorBranchDashboard?branchid=${branchId}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
      body: JSON.stringify({}),
      signal: AbortSignal.timeout(30000),
    });

    if (!cemesResponse.ok) {
      throw new Error(`CEMES API responded with status: ${cemesResponse.status}`);
    }

    const cemesData = await cemesResponse.json();
    
    // The API returns an array with one object
    const portfolioData = Array.isArray(cemesData) ? cemesData[0] : cemesData;
    
    if (!portfolioData) {
      return new Response(JSON.stringify({ error: "No portfolio data found for this branch" }), {
        status: 404,
        headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
      });
    }

    // Transform the data to match our frontend expectations
    // Use real data from CEMES API
    const transformedData = {
      activeLoans: portfolioData.activeLoans || 0,
      totalCustomers: portfolioData.totalCustomers || 0,
      olb: portfolioData.olb || 0, // Outstanding Loan Balance
      totalArrears: portfolioData.totalArrears || 0,
      // Calculate PAR (Portfolio at Risk) = TotalArrears/OLB * 100
      portfolioAtRisk: portfolioData.olb > 0 ? 
        (portfolioData.totalArrears / portfolioData.olb * 100) : 0,
      // Calculate derived metrics
      repaymentRate: portfolioData.olb > 0 ? 
        ((portfolioData.olb - portfolioData.totalArrears) / portfolioData.olb * 100) : 0,
      // Format portfolio value for display
      portfolioValueFormatted: `${(portfolioData.olb / 1000000).toFixed(2)}M`
    };

    return new Response(JSON.stringify(transformedData), {
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
    });
    
  } catch (error: any) {
    console.error('Portfolio dashboard API error:', error);
    return new Response(JSON.stringify({ 
      error: "Failed to fetch portfolio data", 
      details: error.message 
    }), {
      status: 500,
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
    });
  }
}