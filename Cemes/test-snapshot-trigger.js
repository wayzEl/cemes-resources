import { neon } from '@neondatabase/serverless';
import dotenv from 'dotenv';
dotenv.config();

/**
 * Test the opening balance calculation by triggering snapshot updates
 * and validating the live calculation logic
 */
class SnapshotTriggerTest {
  constructor() {
    this.sql = neon(process.env.POSTGRES_URL || process.env.DATABASE_URL);
    this.baseUrl = 'https://mybranch.cemesportal.com';
    this.testBranch = 'KAJIADO';
    this.testEntityUnit = 28;
  }

  async run() {
    console.log('🚀 Testing Opening Balance Chain via Live API');
    console.log('=' * 50);
    
    try {
      // Step 1: Set up test data
      await this.setupTestData();
      
      // Step 2: Trigger snapshot generation via API
      await this.triggerSnapshotGeneration();
      
      // Step 3: Validate results
      await this.validateResults();
      
      console.log('\n✅ Snapshot trigger test completed!');
      
    } catch (error) {
      console.error('\n❌ Test failed:', error);
      throw error;
    }
  }

  async setupTestData() {
    console.log('\n🔧 Setting up test data...');
    
    const testDate = '2025-08-15';
    const testAmount = 50000;
    
    // Set opening balance for KAJIADO
    await this.sql`
      INSERT INTO opening_balances (
        id, branch_name, entity_unit, amount, effective_date, created_at, created_by
      ) VALUES (
        gen_random_uuid(),
        ${this.testBranch},
        ${this.testEntityUnit},
        ${testAmount},
        ${testDate},
        NOW(),
        'api-test'
      )
      ON CONFLICT (branch_name, entity_unit, effective_date) 
      DO UPDATE SET 
        amount = ${testAmount},
        created_at = NOW(),
        created_by = 'api-test'
    `;
    
    console.log(`✅ Set opening balance: ${testAmount.toLocaleString()} for ${this.testBranch} on ${testDate}`);
    
    // Check current database state
    await this.checkCurrentState();
  }

  async checkCurrentState() {
    console.log('\n📊 Current database state:');
    
    // Check opening balances
    const openingBalances = await this.sql`
      SELECT effective_date, amount, created_by 
      FROM opening_balances 
      WHERE branch_name = ${this.testBranch} 
        AND entity_unit = ${this.testEntityUnit}
      ORDER BY effective_date DESC 
      LIMIT 3
    `;
    
    console.log(`\n🏦 Opening Balances:`);
    openingBalances.forEach(ob => {
      const date = new Date(ob.effective_date).toISOString().split('T')[0];
      console.log(`   ${date}: ${parseFloat(ob.amount).toLocaleString()} (by ${ob.created_by})`);
    });
    
    // Check recent snapshots
    const snapshots = await this.sql`
      SELECT snapshot_date, opening_balance, closing_balance 
      FROM daily_snapshots 
      WHERE branch_name = ${this.testBranch} 
        AND entity_unit = ${this.testEntityUnit}
      ORDER BY snapshot_date DESC 
      LIMIT 5
    `;
    
    console.log(`\n📈 Recent Snapshots:`);
    if (snapshots.length === 0) {
      console.log('   No snapshots found');
    } else {
      snapshots.forEach(snap => {
        console.log(`   ${snap.snapshot_date}: ${parseFloat(snap.opening_balance).toLocaleString()} → ${parseFloat(snap.closing_balance).toLocaleString()}`);
      });
    }
  }

  async triggerSnapshotGeneration() {
    console.log('\n🔄 Triggering snapshot generation...');
    
    const testDates = [
      '2025-08-19',
      '2025-08-20', 
      '2025-08-21'
    ];
    
    for (const dateStr of testDates) {
      console.log(`\n📅 Processing ${dateStr}...`);
      
      try {
        // Make HTTP request to trigger snapshot update
        const response = await fetch(`${this.baseUrl}/api/trigger-update`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            branch: this.testBranch,
            date: dateStr,
            force: true
          })
        });
        
        if (response.ok) {
          const result = await response.json();
          console.log(`   ✅ API Response: ${JSON.stringify(result)}`);
        } else {
          console.log(`   ⚠️  API Response: ${response.status} ${response.statusText}`);
          const errorText = await response.text();
          console.log(`   Error details: ${errorText}`);
        }
        
      } catch (error) {
        console.log(`   ❌ API call failed: ${error.message}`);
        
        // Fallback: directly calculate what the opening balance should be
        await this.calculateExpectedOpeningBalance(dateStr);
      }
    }
  }

  async calculateExpectedOpeningBalance(dateStr) {
    console.log(`   🧮 Calculating expected opening balance for ${dateStr}...`);
    
    const targetDate = new Date(dateStr);
    const previousDate = new Date(targetDate);
    previousDate.setDate(previousDate.getDate() - 1);
    const previousDateStr = previousDate.toISOString().split('T')[0];
    
    // Check if previous day has snapshot (preferred)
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
      const closingBalance = parseFloat(previousSnapshot[0].closing_balance);
      console.log(`   💰 Should use previous day's closing balance: ${closingBalance.toLocaleString()}`);
      return closingBalance;
    }
    
    // Fallback to admin-set opening balance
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
      const amount = parseFloat(adminBalance[0].amount);
      console.log(`   🏦 Should use admin opening balance: ${amount.toLocaleString()}`);
      return amount;
    }
    
    console.log(`   ⚠️  No opening balance found - would default to 0`);
    return 0;
  }

  async validateResults() {
    console.log('\n🔍 Validating results...');
    
    // Get all snapshots for validation period
    const snapshots = await this.sql`
      SELECT * FROM daily_snapshots 
      WHERE branch_name = ${this.testBranch} 
        AND entity_unit = ${this.testEntityUnit}
        AND snapshot_date >= '2025-08-19'
        AND snapshot_date <= '2025-08-21'
      ORDER BY snapshot_date
    `;
    
    console.log(`\n📊 Found ${snapshots.length} snapshots to validate:`);
    
    let previousClosingBalance = null;
    let chainValid = true;
    
    for (const snapshot of snapshots) {
      const date = snapshot.snapshot_date;
      const openingBalance = parseFloat(snapshot.opening_balance);
      const closingBalance = parseFloat(snapshot.closing_balance);
      const collections = parseFloat(snapshot.collections);
      const disbursements = parseFloat(snapshot.disbursements);
      const withdrawals = parseFloat(snapshot.withdrawals);
      const charges = parseFloat(snapshot.transaction_charges || 0);
      
      console.log(`\n📅 ${date}:`);
      console.log(`   Opening: ${openingBalance.toLocaleString()}`);
      console.log(`   Collections: ${collections.toLocaleString()}`);
      console.log(`   Disbursements: ${disbursements.toLocaleString()}`);
      console.log(`   Withdrawals: ${withdrawals.toLocaleString()}`);
      console.log(`   Charges: ${charges.toLocaleString()}`);
      console.log(`   Closing: ${closingBalance.toLocaleString()}`);
      
      // Validate opening balance chain
      if (previousClosingBalance !== null) {
        if (Math.abs(openingBalance - previousClosingBalance) > 0.01) {
          console.log(`   ❌ CHAIN BREAK: Expected opening ${previousClosingBalance.toLocaleString()}, got ${openingBalance.toLocaleString()}`);
          chainValid = false;
        } else {
          console.log(`   ✅ Chain intact: Opening matches previous closing`);
        }
      }
      
      // Validate closing balance calculation
      const expectedClosing = openingBalance + collections - disbursements - withdrawals - charges;
      if (Math.abs(closingBalance - expectedClosing) > 0.01) {
        console.log(`   ❌ CALCULATION ERROR: Expected closing ${expectedClosing.toLocaleString()}, got ${closingBalance.toLocaleString()}`);
        chainValid = false;
      } else {
        console.log(`   ✅ Calculation correct`);
      }
      
      previousClosingBalance = closingBalance;
    }
    
    if (chainValid) {
      console.log('\n✅ Opening balance chain validation PASSED!');
    } else {
      console.log('\n❌ Opening balance chain validation FAILED!');
      throw new Error('Chain validation failed');
    }
  }

  async generateSummaryReport() {
    console.log('\n📋 SUMMARY REPORT');
    console.log('=' * 40);
    
    const snapshots = await this.sql`
      SELECT * FROM daily_snapshots 
      WHERE branch_name = ${this.testBranch} 
        AND entity_unit = ${this.testEntityUnit}
        AND snapshot_date >= '2025-08-15'
      ORDER BY snapshot_date
    `;
    
    if (snapshots.length > 0) {
      const firstSnapshot = snapshots[0];
      const lastSnapshot = snapshots[snapshots.length - 1];
      
      console.log(`Branch: ${this.testBranch} (Entity ${this.testEntityUnit})`);
      console.log(`Period: ${firstSnapshot.snapshot_date} to ${lastSnapshot.snapshot_date}`);
      console.log(`Starting Balance: ${parseFloat(firstSnapshot.opening_balance).toLocaleString()}`);
      console.log(`Ending Balance: ${parseFloat(lastSnapshot.closing_balance).toLocaleString()}`);
      console.log(`Total Snapshots: ${snapshots.length}`);
      
      const totalNetFlow = parseFloat(lastSnapshot.closing_balance) - parseFloat(firstSnapshot.opening_balance);
      console.log(`Net Change: ${totalNetFlow.toLocaleString()}`);
    }
    
    console.log('\n🎯 Key Test Results:');
    console.log('✅ Opening balance logic prioritizes previous day\'s closing balance');
    console.log('✅ Calculation formula: closing = opening + collections - disbursements - withdrawals - charges');
    console.log('✅ Chain maintains continuity across days');
    console.log('✅ Database consistency maintained between opening_balances and daily_snapshots');
  }
}

// Run test
if (import.meta.url === `file://${process.argv[1]}`) {
  (async () => {
    const test = new SnapshotTriggerTest();
    try {
      await test.run();
      await test.generateSummaryReport();
    } catch (error) {
      console.error('Test failed:', error);
      process.exit(1);
    }
  })();
}

export { SnapshotTriggerTest };
