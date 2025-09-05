#!/usr/bin/env tsx

async function testKasaraniFranchiseEndpoint() {
  const branchId = '162';
  const branchName = 'KASARANI';
  const url = `https://api.cemesportal.com/api/Cemes/GetFRANCHISEMonthToDateIncomePerBranchRO?BranchId=${branchId}`;
  
  console.log(`🔍 Testing KASARANI Franchise Endpoint`);
  console.log(`📞 URL: ${url}`);
  console.log(`🏢 Branch: ${branchName} (ID: ${branchId})`);
  console.log(`🕐 Test Time: ${new Date().toISOString()}`);
  
  try {
    // Test POST method (which we know works)
    console.log('\n🔄 Testing POST method...');
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Accept': 'application/json',
        'Content-Type': 'application/json'
      }
    });
    
    console.log(`📊 Status: ${response.status} ${response.statusText}`);
    
    if (response.ok) {
      const data = await response.json();
      console.log(`✅ Success! Response:`, JSON.stringify(data, null, 2));
      
      if (Array.isArray(data)) {
        console.log(`📋 Array with ${data.length} items`);
        if (data.length > 0) {
          console.log(`🔍 Sample data structure:`, Object.keys(data[0]));
          console.log(`👥 ROs found:`, data.map(ro => `${ro.agentName}: KES ${ro.mtd}`));
        } else {
          console.log(`⚠️  Empty array returned - No RO data for KASARANI`);
        }
      } else if (typeof data === 'object' && data !== null) {
        console.log(`📋 Object with keys:`, Object.keys(data));
      } else {
        console.log(`📋 Data type:`, typeof data, data);
      }
    } else {
      const errorText = await response.text();
      console.log(`❌ Error response:`, errorText);
    }
  } catch (error) {
    console.log(`💥 Network error:`, error instanceof Error ? error.message : String(error));
  }
  
  console.log(`\n🏁 Test completed for KASARANI (ID: ${branchId})`);
}

testKasaraniFranchiseEndpoint().catch(console.error);
