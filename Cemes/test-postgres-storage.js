import { PostgresStorage } from './functions/_shared/storage.js';
import 'dotenv/config';

async function testPostgresStorage() {
  console.log('🧪 Testing PostgresStorage opening balances...');
  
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
    
    console.log('📊 Fetching opening balances...');
    const balances = await storage.getOpeningBalances();
    
    console.log(`✅ Found ${balances.length} opening balances`);
    
    if (balances.length > 0) {
      console.log('\n📋 Sample balances:');
      balances.slice(0, 5).forEach(balance => {
        console.log(`  ${balance.branchName}: ${balance.amount} (${balance.effectiveDate})`);
      });
      
      // Calculate total for Aug 1st
      const aug1Balances = balances.filter(b => 
        b.effectiveDate && b.effectiveDate.toString().includes('2025-08-01')
      );
      
      const totalAug1 = aug1Balances.reduce((sum, b) => sum + (b.amount || 0), 0);
      console.log(`\n💰 August 1st balances: ${aug1Balances.length} branches, total: ${totalAug1.toLocaleString()}`);
    }
    
    console.log('\n✅ PostgresStorage test completed successfully!');
    
  } catch (error) {
    console.error('❌ Error testing PostgresStorage:', error);
    process.exit(1);
  }
  
  process.exit(0);
}

testPostgresStorage();