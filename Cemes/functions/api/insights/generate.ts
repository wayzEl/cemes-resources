import type { EventContext } from "@cloudflare/workers-types";
import { cemesApi } from "../../_shared/cemes-api";
import { generateInsights } from "../../_shared/gemini-insights";
import { D1Storage } from "../../_shared/storage";
import { requireAuth } from "../../_shared/middleware";

// NOTE: This is a placeholder for a proper session management implementation.
// We are using a placeholder user for demonstration purposes.
const placeholderUser = {
  cemesUserId: '12345',
  userBranches: ['KWALE', 'KAKAMEGA', 'MALABA', 'KISII'],
  investorId: 35034,
};

export async function onRequestPost({ request, env }: EventContext<any, any, any>): Promise<Response> {
  if (!requireAuth(request)) {
    return new Response(JSON.stringify({ message: "Not authenticated" }), {
      status: 401,
      headers: { 
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Credentials": "true"
      },
    });
  }

  try {
    const storage = new D1Storage(env.DB);
    const { cemesUserId, userBranches, investorId } = placeholderUser;

    const { branchFilter = null } = await request.json();
    // @ts-ignore
    const existingInsights = await storage.getAiInsights(cemesUserId, branchFilter);
    
    if (existingInsights) {
      const generatedDate = new Date(existingInsights.generatedAt * 1000); // Convert Unix timestamp to Date
      const hoursOld = (new Date().getTime() - generatedDate.getTime()) / (1000 * 60 * 60);
      
      return new Response(JSON.stringify({
        success: true,
        generatedAt: generatedDate.toISOString(),
        fromCache: true,
        hoursOld: hoursOld.toFixed(1),
        regeneratePrompt: hoursOld > 12 ? "Consider regenerating insights for latest data" : null,
        insights: JSON.parse(existingInsights.insights)
      }), {
        headers: { 
          "Content-Type": "application/json",
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Credentials": "true"
        },
      });
    }

    await storage.deleteExpiredInsights();

    const [collectionsResult, disbursementsResult, withdrawalsResult] = await Promise.all([
      cemesApi.getCollectionsToday(),
      cemesApi.getDisbursementsToday(),
      cemesApi.getInvestorWithdrawalsDaily()
    ]);

    const userBranchEntityUnits = [52, 119, 154, 168];
    
    const collectionsData = collectionsResult.success && Array.isArray(collectionsResult.data) 
      ? collectionsResult.data.filter(item => userBranchEntityUnits.includes(item.entityUnit))
      : [];

    const disbursementsData = disbursementsResult.success && Array.isArray(disbursementsResult.data)
      ? disbursementsResult.data.filter(item => userBranchEntityUnits.includes(item.entityUnit))
      : [];

    const withdrawalsData = withdrawalsResult.success && Array.isArray(withdrawalsResult.data)
      ? withdrawalsResult.data.filter(item => userBranchEntityUnits.includes(item.entityUnit))
      : [];

    const insightData = {
      collections: collectionsData,
      disbursements: disbursementsData,
      withdrawals: withdrawalsData,
      loans: [],
      userBranches: userBranches,
      investorId: investorId
    };

    const insights = await generateInsights(insightData);
    
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    
    // @ts-ignore
    await storage.createAiInsight({
      userId: cemesUserId,
      branchFilter: branchFilter,
      insights: JSON.stringify(insights),
      generatedAt: Math.floor(now.getTime() / 1000), // Convert to Unix timestamp
      expiresAt: Math.floor(expiresAt.getTime() / 1000) // Convert to Unix timestamp
    });

    return new Response(JSON.stringify({
      success: true,
      generatedAt: now.toISOString(),
      fromCache: false,
      expiresAt: expiresAt.toISOString(),
      dataPoints: {
        collections: collectionsData.length,
        disbursements: disbursementsData.length,
        withdrawals: withdrawalsData.length,
        loans: 0,
        branches: userBranches.length
      },
      insights: insights
    }), {
      headers: { 
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Credentials": "true"
      },
    });

  } catch (error) {
    console.error('AI Insights generation error:', error);
    return new Response(JSON.stringify({ 
      success: false,
      message: "Failed to generate AI insights",
      error: error instanceof Error ? error.message : 'Unknown error'
    }), {
      status: 500,
      headers: { 
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Credentials": "true"
      },
    });
  }
}

// Handle CORS preflight requests
export async function onRequestOptions({ request }: EventContext<any, any, any>): Promise<Response> {
  return new Response(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
      "Access-Control-Allow-Credentials": "true",
      "Access-Control-Max-Age": "86400",
    },
  });
}
