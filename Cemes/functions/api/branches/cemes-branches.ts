import type { EventContext } from "@cloudflare/workers-types";

interface CemesBranch {
  unitTitle: string;
  unitId: number;
  entity: number;
}

interface BranchResponse {
  id: string;
  name: string;
  entityUnit: number;
  entity: number;
}

export async function onRequestGet({ request, env }: EventContext<any, any, any>): Promise<Response> {
  try {
    console.log('🔄 Fetching branches from CEMES API...');
    
    // Call the CEMES API to get all branches with entity units
    const cemesResponse = await fetch('https://api.cemesportal.com/api/Franchise/GetBranchesWithEntity', {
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

    const cemesData: CemesBranch[] = await cemesResponse.json();
    console.log(`✅ Retrieved ${cemesData.length} branches from CEMES API`);
    
    // Transform the data to match frontend expectations
    const transformedBranches: BranchResponse[] = cemesData.map(branch => ({
      id: branch.unitTitle.toLowerCase().replace(/\s+/g, '-'),
      name: branch.unitTitle,
      entityUnit: branch.unitId,
      entity: branch.entity
    }));

    // Sort branches by name for consistent ordering
    transformedBranches.sort((a, b) => a.name.localeCompare(b.name));

    return new Response(JSON.stringify({
      success: true,
      count: transformedBranches.length,
      branches: transformedBranches,
      lastUpdated: new Date().toISOString()
    }), {
      headers: { 
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
        // Cache for 1 hour
        'Cache-Control': 'public, max-age=3600'
      }
    });
    
  } catch (error: any) {
    console.error('❌ Error fetching branches from CEMES API:', error);
    
    // Return fallback data if API fails
    const fallbackBranches: BranchResponse[] = [
      { id: "kwale", name: "KWALE", entityUnit: 52, entity: 2 },
      { id: "kakamega", name: "KAKAMEGA", entityUnit: 119, entity: 2 },
      { id: "thika", name: "THIKA", entityUnit: 56, entity: 2 },
      { id: "bondo", name: "BONDO", entityUnit: 189, entity: 2 },
    ];

    return new Response(JSON.stringify({
      success: false,
      error: 'Failed to fetch from CEMES API, using fallback data',
      count: fallbackBranches.length,
      branches: fallbackBranches,
      lastUpdated: new Date().toISOString()
    }), {
      status: 200, // Still return 200 with fallback data
      headers: { 
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*'
      }
    });
  }
}

















