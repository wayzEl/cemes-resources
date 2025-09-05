import { neon } from '@neondatabase/serverless';

const sql = neon(process.env.DATABASE_URL || process.env.POSTGRES_URL || '');

async function testBranchContextOB() {
  console.log('🧪 Testing Opening Balance with Branch Context EntityUnit Resolution');
  
  // 1. Fetch branches from branch-context endpoint (same as frontend uses)
  console.log('\n📋 Fetching branches from branch-context...');
  const branchesResp = await fetch('https://024209fe.cemes.pages.dev/api/branches/cemes-branches');
  if (!branchesResp.ok) {
    throw new Error(`Failed to fetch branches: ${branchesResp.status}`);
  }
  
  const branchesData = await branchesResp.json();
  const branches = branchesData.branches || [];
  console.log(`✅ Found ${branches.length} branches from context`);
  
  // 2. Select first 5 branches with entityUnit
  const testBranches = branches
    .filter((b: any) => b.entityUnit && b.name)
    .slice(0, 5);
  
  console.log('\n🎯 Testing 5 branches with context entityUnit:');
  testBranches.forEach((b: any) => {
    console.log(`  • ${b.name} → entityUnit: ${b.entityUnit}`);
  });
  
  // 3. Test each branch opening balance for Aug 29th
  console.log('\n📊 Opening Balance Results for Aug 29th, 2025:');
  console.log('━'.repeat(80));
  
  const results = [];
  
  for (const branch of testBranches) {
    try {
      const params = new URLSearchParams({
        branch: branch.name,
        entityUnit: String(branch.entityUnit), // Use entityUnit from branch-context
        startDate: '2025-08-29',
        endDate: '2025-08-29',
        useAdminEffective: 'true',
        baseUrl: 'https://mybranch.cemesportal.com'
      });
      
      const url = `https://024209fe.cemes.pages.dev/api/cashflow/rolling-balance?${params}`;
      const resp = await fetch(url);
      
      if (resp.ok) {
        const data = await resp.json();
        const day = data.data?.days?.[0];
        
        if (day) {
          const result = {
            branch: branch.name,
            entityUnit: branch.entityUnit,
            openingBalance: day.ob,
            closingBalance: day.cb,
            collections: day.collections,
            disbursements: day.disbursements,
            netFlow: day.net
          };
          
          results.push(result);
          
          console.log(`✅ ${branch.name.padEnd(15)} | OB: ${String(day.ob).padStart(12)} KES | CB: ${String(day.cb).padStart(12)} KES | Net: ${String(day.net).padStart(10)}`);
        } else {
          console.log(`❌ ${branch.name.padEnd(15)} | No data available`);
        }
      } else {
        console.log(`❌ ${branch.name.padEnd(15)} | API error: ${resp.status}`);
      }
    } catch (error) {
      console.log(`❌ ${branch.name.padEnd(15)} | Error: ${error}`);
    }
  }
  
  // 4. Summary
  console.log('\n📈 Summary:');
  console.log(`• Branches tested: ${results.length}/${testBranches.length}`);
  console.log(`• Total opening balance: ${results.reduce((sum, r) => sum + r.openingBalance, 0).toLocaleString()} KES`);
  console.log(`• Total closing balance: ${results.reduce((sum, r) => sum + r.closingBalance, 0).toLocaleString()} KES`);
  console.log(`• Total net flow: ${results.reduce((sum, r) => sum + r.netFlow, 0).toLocaleString()} KES`);
  
  // 5. Verification data for user
  console.log('\n🔍 Verification Data (CSV format):');
  console.log('Branch,EntityUnit,OpeningBalance,ClosingBalance,NetFlow');
  results.forEach(r => {
    console.log(`${r.branch},${r.entityUnit},${r.openingBalance},${r.closingBalance},${r.netFlow}`);
  });
  
  return results;
}

testBranchContextOB().catch(console.error);
