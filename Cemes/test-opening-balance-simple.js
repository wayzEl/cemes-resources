import { neon } from '@neondatabase/serverless';
import dotenv from 'dotenv';
dotenv.config();

/**
 * Simple and direct test for opening balance calculation chain
 */
class SimpleOpeningBalanceTest {
  constructor() {
    this.sql = neon(process.env.POSTGRES_URL || process.env.DATABASE_URL);
    this.testBranch = 'KAJIADO';
    this.testEntityUnit = 28;
    this.testAmount = 50000;
  }

  async run() {
    console.log('🧪 Simple Opening Balance Chain Test');
    console.log(`Testing ${this.testBranch} (Entity ${this.testEntityUnit}) with ${this.testAmount.toLocaleString()}`);
    
    try {
      // Step 1: Set test opening balance
      await this.setOpeningBalance();
      
      // Step 2: Check current calculation logic
      await this.testCalculationLogic();
      
      // Step 3: Verify database state
      await this.checkDatabaseState();
      
      console.log('\n✅ Test completed successfully!');
      
    } catch (error) {
      console.error('\n❌ Test failed:', error);
      throw error;
    }
  }

  async setOpeningBalance() {
    console.log('\n🔧 Setting test opening balance...');
    
    const testDate = '2025-08-15';
    
    await this.sql`
      INSERT INTO opening_balances (
        id, branch_name, entity_unit, amount, effective_date, created_at, created_by
      ) VALUES (
        gen_random_uuid(),
        ${this.testBranch},
        ${this.testEntityUnit},
        ${this.testAmount},
        ${testDate},
        NOW(),
        'test-chain'
      )
      ON CONFLICT (branch_name, entity_unit, effective_date) 
      DO UPDATE SET 
        amount = ${this.testAmount},
        created_at = NOW(),
        created_by = 'test-chain'
    `;
    
    console.log(`✅ Set opening balance: ${this.testAmount.toLocaleString()} for ${this.testBranch} on ${testDate}`);
  }

  async testCalculationLogic() {
    console.log('\n🔍 Testing calculation logic...');
    
    // Test for today and a few recent days
    const testDates = [
      '2025-08-19',
      '2025-08-20', 
      '2025-08-21'
    ];
    
    for (const dateStr of testDates) {
      console.log(`\n📅 Testing ${dateStr}:`);
      
      const targetDate = new Date(dateStr);
      const previousDate = new Date(targetDate);
      previousDate.setDate(previousDate.getDate() - 1);
      const previousDateStr = previousDate.toISOString().split('T')[0];
      
      // Check if previous day has snapshot
      const previousSnapshot = await this.sql`
        SELECT closing_balance, snapshot_date
        FROM daily_snapshots 
        WHERE branch_name = ${this.testBranch}
          AND entity_unit = ${this.testEntityUnit}
          AND snapshot_date = ${previousDateStr}
        ORDER BY created_at DESC
        LIMIT 1
      `;
      
      if (previousSnapshot.length > 0) {
        console.log(`   📊 Previous day snapshot found: ${parseFloat(previousSnapshot[0].closing_balance).toLocaleString()}`);
        console.log(`   ✅ Should use previous day's closing balance: ${previousSnapshot[0].closing_balance}`);
      } else {
        console.log(`   📊 No previous day snapshot found`);
        
        // Check admin-set opening balance
        const adminBalance = await this.sql`
          SELECT amount, effective_date
          FROM opening_balances 
          WHERE branch_name = ${this.testBranch}
            AND entity_unit = ${this.testEntityUnit}
            AND effective_date <= ${dateStr}
          ORDER BY effective_date DESC, created_at DESC
          LIMIT 1
        `;
        
        if (adminBalance.length > 0) {
          console.log(`   🏦 Admin opening balance found: ${parseFloat(adminBalance[0].amount).toLocaleString()}`);
          console.log(`   ✅ Should use admin-set balance: ${adminBalance[0].amount}`);
        } else {
          console.log(`   ⚠️  No opening balance found - would default to 0`);
        }
      }
      
      // Get transactions for this date
      const [collections, disbursements, withdrawals] = await Promise.all([
        this.sql`
          SELECT COALESCE(SUM(trans_amount), 0) as total
          FROM collections 
          WHERE branch_name = ${this.testBranch}
            AND trans_time::date = ${dateStr}
        `,
        this.sql`
          SELECT 
            COALESCE(SUM(COALESCE(disbursed_amount, trans_amount)), 0) as total,
            COALESCE(SUM(mpesa_charges), 0) as charges
          FROM disbursements 
          WHERE branch_name = ${this.testBranch}
            AND trans_time::date = ${dateStr}
        `,
        this.sql`
          SELECT 
            COALESCE(SUM(amount), 0) as total,
            COALESCE(SUM(mpesa_charges), 0) as charges
          FROM withdrawals 
          WHERE branch_name = ${this.testBranch}
            AND create_date::date = ${dateStr}
        `
      ]);
      
      const collectionsTotal = parseFloat(collections[0].total);
      const disbursementsTotal = parseFloat(disbursements[0].total);
      const disbursementCharges = parseFloat(disbursements[0].charges);
      const withdrawalsTotal = parseFloat(withdrawals[0].total);
      const withdrawalCharges = parseFloat(withdrawals[0].charges);
      const totalCharges = disbursementCharges + withdrawalCharges;
      
      console.log(`   💰 Collections: ${collectionsTotal.toLocaleString()}`);
      console.log(`   📤 Disbursements: ${disbursementsTotal.toLocaleString()}`);
      console.log(`   🏧 Withdrawals: ${withdrawalsTotal.toLocaleString()}`);
      console.log(`   💳 Total Charges: ${totalCharges.toLocaleString()}`);
      
      const netCashFlow = collectionsTotal - disbursementsTotal - withdrawalsTotal - totalCharges;
      console.log(`   🔄 Net Cash Flow: ${netCashFlow.toLocaleString()}`);
    }
  }

  async checkDatabaseState() {
    console.log('\n📊 Checking database state...');
    
    // Check opening balances
    const openingBalances = await this.sql`
      SELECT * FROM opening_balances 
      WHERE branch_name = ${this.testBranch}
        AND entity_unit = ${this.testEntityUnit}
      ORDER BY effective_date DESC
      LIMIT 5
    `;
    
    console.log(`\n🏦 Opening Balances (${openingBalances.length} found):`);
    openingBalances.forEach(ob => {
      const effectiveDate = new Date(ob.effective_date).toISOString().split('T')[0];
      console.log(`   ${effectiveDate}: ${parseFloat(ob.amount).toLocaleString()} (by ${ob.created_by})`);
    });
    
    // Check recent snapshots
    const snapshots = await this.sql`
      SELECT * FROM daily_snapshots 
      WHERE branch_name = ${this.testBranch}
        AND entity_unit = ${this.testEntityUnit}
      ORDER BY snapshot_date DESC
      LIMIT 5
    `;
    
    console.log(`\n📈 Recent Snapshots (${snapshots.length} found):`);
    snapshots.forEach(snap => {
      console.log(`   ${snap.snapshot_date}: Opening ${parseFloat(snap.opening_balance).toLocaleString()} → Closing ${parseFloat(snap.closing_balance).toLocaleString()}`);
    });
  }
}

// Run test
if (import.meta.url === `file://${process.argv[1]}`) {
  (async () => {
    const test = new SimpleOpeningBalanceTest();
    try {
      await test.run();
    } catch (error) {
      console.error('Test failed:', error);
      process.exit(1);
    }
  })();
}

export { SimpleOpeningBalanceTest };
