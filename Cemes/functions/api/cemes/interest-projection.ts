import type { EventContext } from "@cloudflare/workers-types";
import { cemesApi } from "../../_shared/cemes-api";

interface InterestProjection {
  entityUnit: number;
  interestToPay: number;
  ro: string;
  branchName: string;
}

export async function onRequestGet({ request, env }: EventContext<any, any, any>): Promise<Response> {
  try {
    console.log('🔮 Fetching interest projections for current month...');
    
    // Step 1: Login to CEMES API
    const loginResponse = await fetch('https://api.cemesportal.com/api/Franchise/User/Login', {
      method: 'POST',
      headers: {
        'Accept': '*/*',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        username: "TestInvestor",
        password: "@Cemes2030."
      }),
      signal: AbortSignal.timeout(30000),
    });

    if (!loginResponse.ok) {
      throw new Error(`CEMES login failed: ${loginResponse.status} ${loginResponse.statusText}`);
    }

    const loginData = await loginResponse.json();
    if (loginData.statusCode !== 200 || loginData.message !== "Login Succeeded") {
      throw new Error(`Login failed: ${loginData.message || 'Unknown error'}`);
    }

    const userId = loginData.userDataViewModel?.userId;
    if (!userId) {
      throw new Error('No userId received from login');
    }

    console.log(`✅ Logged in successfully with userId: ${userId}`);

    // Step 2: Fetch interest projections from CEMES API
    const queryParams = new URLSearchParams({
      investorId: userId.toString()
    });

    const response = await fetch(`https://api.cemesportal.com/api/Franchise/InterestToPayForCurrentMonth?${queryParams}`, {
      method: 'POST',
      headers: {
        'Accept': '*/*',
        'Content-Type': 'application/json',
      },
      body: '',
      signal: AbortSignal.timeout(30000),
    });

    if (!response.ok) {
      throw new Error(`CEMES API failed: ${response.status} ${response.statusText}`);
    }

    const projections: InterestProjection[] = await response.json();
    console.log(`📊 Received ${projections.length} interest projections`);

    // Calculate aggregated metrics for dashboard
    const totalProjectedInterest = projections.reduce((sum, p) => sum + p.interestToPay, 0);
    
    // Group by branch for branch-wise analysis
    const branchProjections = projections.reduce((acc, projection) => {
      const branch = projection.branchName;
      if (!acc[branch]) {
        acc[branch] = {
          branchName: branch,
          totalInterest: 0,
          roCount: 0,
          entityUnit: projection.entityUnit
        };
      }
      acc[branch].totalInterest += projection.interestToPay;
      acc[branch].roCount++;
      return acc;
    }, {} as Record<string, any>);

    // Top performing branches
    const topBranches = Object.values(branchProjections)
      .sort((a: any, b: any) => b.totalInterest - a.totalInterest)
      .slice(0, 10);

    // Group by RO for performance analysis
    const roProjections = projections.reduce((acc, projection) => {
      const ro = projection.ro;
      if (!acc[ro]) {
        acc[ro] = {
          ro: ro,
          totalInterest: 0,
          branchCount: new Set()
        };
      }
      acc[ro].totalInterest += projection.interestToPay;
      acc[ro].branchCount.add(projection.branchName);
      return acc;
    }, {} as Record<string, any>);

    // Convert sets to counts
    const roPerformance = Object.values(roProjections).map((ro: any) => ({
      ...ro,
      branchCount: ro.branchCount.size
    })).sort((a: any, b: any) => b.totalInterest - a.totalInterest).slice(0, 10);

    const dashboardData = {
      summary: {
        totalProjectedInterest,
        totalBranches: Object.keys(branchProjections).length,
        totalROs: Object.keys(roProjections).length,
        averageInterestPerBranch: totalProjectedInterest / Object.keys(branchProjections).length,
        month: new Date().toISOString().slice(0, 7) // YYYY-MM format
      },
      branchProjections: topBranches,
      roPerformance,
      rawProjections: projections // For detailed analysis if needed
    };

    return new Response(JSON.stringify(dashboardData), {
      headers: { 
        "Content-Type": "application/json",
        "Cache-Control": "public, max-age=300" // Cache for 5 minutes
      },
    });

  } catch (error: any) {
    console.error('❌ Interest projection error:', error);
    return new Response(JSON.stringify({ 
      error: "Failed to fetch interest projections",
      message: error.message 
    }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}
