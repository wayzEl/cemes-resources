import { PostgresStorage } from './functions/_shared/storage.js';
import 'dotenv/config';

async function testDynamicBalance() {
  console.log('🧪 Testing calculateDynamicOpeningBalance...');
  
  // Create mock environment object
  const env = {
    POSTGRES_URL: process.env.DATABASE_URL
  };
  
  if (!env.POSTGRES_URL) {
    console.error('❌ DATABASE_URL not found in environment');
    process.exit(1);
  }
  
  try {
    const storage = new PostgresStorage(env);
    
    // Test with August 1st target date
    const targetDate = new Date('2025-08-01');
    
    console.log('📊 Testing dynamic balance calculation for August 1st...');
    
    // Test a few branches
    const testBranches = [
      { name: 'BISIL', entityUnit: 0, expectedAmount: 1030257.49 },
      { name: 'BONDO', entityUnit: 0, expectedAmount: 1912018.27 },
      { name: 'NAKURU', entityUnit: 0, expectedAmount: 1453144.15 }
    ];
    
    for (const branch of testBranches) {
      console.log(`\n🔍 Testing ${branch.name}...`);
      
      const dynamicBalance = await storage.calculateDynamicOpeningBalance(
        branch.name, 
        branch.entityUnit, 
        targetDate
      );
      
      console.log(`  Expected: ${branch.expectedAmount.toLocaleString()}`);
      console.log(`  Got: ${dynamicBalance.toLocaleString()}`);
      
      if (Math.abs(dynamicBalance - branch.expectedAmount) < 0.01) {
        console.log(`  ✅ Match!`);
      } else {
        console.log(`  ❌ Mismatch!`);
      }
    }
    
    console.log('\n✅ Dynamic balance test completed!');
    
  } catch (error) {
    console.error('❌ Error testing dynamic balance:', error);
    process.exit(1);
  }
  
  process.exit(0);
}

testDynamicBalance();