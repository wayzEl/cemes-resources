#!/usr/bin/env tsx

const EXTERNAL_ORIGIN = 'https://api.cemesportal.com';
const INTERNAL_ORIGIN = 'https://mybranch.cemesportal.com';

interface Branch {
  id: string;
  name: string;
  entityUnit: number;
  entity?: number;
}

interface BranchesApiResponse {
  success: boolean;
  count: number;
  branches: Branch[];
  lastUpdated: string;
  error?: string;
}

// Fetch actual branch data with entityUnit values
async function fetchBranchData(): Promise<Branch[]> {
  try {
    console.log(`🔄 Fetching branch data from ${INTERNAL_ORIGIN}/api/branches/cemes-branches`);
    const response = await fetch(`${INTERNAL_ORIGIN}/api/branches/cemes-branches`);
    
    if (!response.ok) {
      console.log(`❌ Failed to fetch branches: ${response.status} ${response.statusText}`);
      return [];
    }
    
    const data: BranchesApiResponse = await response.json();
    console.log(`✅ Fetched ${data.count} branches successfully`);
    
    return data.branches || [];
  } catch (error) {
    console.log(`💥 Error fetching branches:`, error instanceof Error ? error.message : String(error));
    return [];
  }
}

async function testFranchiseEndpoint(branchId: string, branchName: string): Promise<void> {
  const url = `${EXTERNAL_ORIGIN}/api/Cemes/GetFRANCHISEMonthToDateIncomePerBranchRO?BranchId=${encodeURIComponent(branchId)}`;
  
  console.log(`\n🔍 Testing Branch: ${branchName} (ID: ${branchId})`);
  console.log(`📞 URL: ${url}`);
  
  // Try both GET and POST methods since GET returned 405
  const methods = ['GET', 'POST'];
  
  for (const method of methods) {
    try {
      console.log(`  🔄 Trying ${method} method...`);
      const response = await fetch(url, {
        method,
        headers: {
          'Accept': 'application/json',
          'Content-Type': 'application/json'
        },
        ...(method === 'POST' ? { body: '' } : {})
      });
      
      console.log(`  📊 ${method} Status: ${response.status} ${response.statusText}`);
      
      if (response.ok) {
        const data = await response.json();
        console.log(`  ✅ ${method} Success! Response:`, JSON.stringify(data, null, 2));
        
        // Analyze the response structure
        if (Array.isArray(data)) {
          console.log(`  📋 Array with ${data.length} items`);
          if (data.length > 0) {
            console.log(`  🔍 First item keys:`, Object.keys(data[0]));
          }
        } else if (typeof data === 'object' && data !== null) {
          console.log(`  📋 Object with keys:`, Object.keys(data));
        } else {
          console.log(`  📋 Data type:`, typeof data);
        }
        
        // If we got a successful response, no need to try other methods
        break;
      } else {
        const errorText = await response.text();
        console.log(`  ❌ ${method} Error response:`, errorText);
      }
    } catch (error) {
      console.log(`  💥 ${method} Network error:`, error instanceof Error ? error.message : String(error));
    }
    
    // Small delay between method attempts
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  
  // Add delay to avoid rate limiting
  await new Promise(resolve => setTimeout(resolve, 500));
}

async function main() {
  console.log(`🚀 Testing Franchise Month-to-Date Income Endpoint`);
  console.log(`🌐 External URL: ${EXTERNAL_ORIGIN}`);
  console.log(`🏢 Internal URL: ${INTERNAL_ORIGIN}`);
  
  // Fetch branch data to get actual entityUnit values
  const branches = await fetchBranchData();
  
  if (branches.length === 0) {
    console.log(`❌ No branch data available. Cannot test endpoint.`);
    return;
  }
  
  console.log(`📝 Testing ${branches.length} branches with their entityUnit values...`);
  
  // Test with first 10 branches to avoid excessive requests
  const testBranches = branches.slice(0, 10);
  
  for (const branch of testBranches) {
    await testFranchiseEndpoint(String(branch.entityUnit), branch.name);
  }
  
  console.log(`\n✨ Testing completed!`);
  console.log(`📊 Summary: Tested ${testBranches.length} branches out of ${branches.length} total`);
}

main().catch(console.error);
