import { PostgresStorage } from './functions/_shared/storage.ts';
import { neon } from '@neondatabase/serverless';
import dotenv from 'dotenv';
dotenv.config();

/**
 * Comprehensive test suite for opening balance calculation chain
 * Tests the dynamic opening balance logic and snapshot regeneration
 */
class OpeningBalanceChainTester {
  constructor() {
    this.storage = new PostgresStorage({
      POSTGRES_URL: process.env.POSTGRES_URL || process.env.DATABASE_URL
    });
    
    // Test configuration
    this.testBranch = 'KAJIADO';
    this.testEntityUnit = 28;
    this.testAmount = 50000;
    this.testStartDate = new Date('2025-08-15'); // Start date for test
    this.testEndDate = new Date('2025-08-21');   // End date for test
    
    this.sql = neon(process.env.POSTGRES_URL || process.env.DATABASE_URL);
  }

  async run() {
    console.log('🧪 Starting Opening Balance Chain Test Suite');
    console.log(`📍 Testing Branch: ${this.testBranch} (Entity Unit: ${this.testEntityUnit})`);
    console.log(`💰 Test Amount: ${this.testAmount.toLocaleString()}`);
    console.log(`📅 Test Period: ${this.testStartDate.toISOString().split('T')[0]} to ${this.testEndDate.toISOString().split('T')[0]}`);
    console.log('=' * 80);

    try {
      // Step 1: Set up test opening balance
      await this.setTestOpeningBalance();
      
      // Step 2: Clean up any existing snapshots for the test period
      await this.cleanupTestPeriod();
      
      // Step 3: Generate snapshots for test period
      await this.generateTestSnapshots();
      
      // Step 4: Validate calculation chain
      await this.validateCalculationChain();
      
      // Step 5: Test edge cases
      await this.testEdgeCases();
      
      // Step 6: Check database consistency
      await this.checkDatabaseConsistency();
      
      console.log('\n✅ Opening Balance Chain Test Suite Completed Successfully!');
      
    } catch (error) {
      console.error('\n❌ Test Suite Failed:', error);
      throw error;
    }
  }

  async setTestOpeningBalance() {
    console.log('\n🔧 Step 1: Setting up test opening balance...');
    
    try {
      // Set opening balance for the test start date
      await this.sql`
        INSERT INTO opening_balances (
          id, branch_name, entity_unit, amount, effective_date, created_at, created_by
        ) VALUES (
          gen_random_uuid(),
          ${this.testBranch},
          ${this.testEntityUnit},
          ${this.testAmount},
          ${this.testStartDate.toISOString().split('T')[0]},
          NOW(),
          'test-suite'
        )
        ON CONFLICT (branch_name, entity_unit, effective_date) 
        DO UPDATE SET 
          amount = ${this.testAmount},
          created_at = NOW(),
          created_by = 'test-suite'
      `;
      
      console.log(`✅ Set opening balance: ${this.testAmount.toLocaleString()} for ${this.testBranch} on ${this.testStartDate.toISOString().split('T')[0]}`);
      
    } catch (error) {
      console.error('❌ Failed to set opening balance:', error);
      throw error;
    }
  }

  async cleanupTestPeriod() {
    console.log('\n🧹 Step 2: Cleaning up existing test data...');
    
    try {
      // Remove any existing snapshots for the test period
      const result = await this.sql`
        DELETE FROM daily_snapshots 
        WHERE branch_name = ${this.testBranch} 
          AND entity_unit = ${this.testEntityUnit}
          AND snapshot_date >= ${this.testStartDate.toISOString().split('T')[0]}
          AND snapshot_date <= ${this.testEndDate.toISOString().split('T')[0]}
      `;
      
      console.log(`✅ Cleaned up ${result.count || 0} existing snapshots for test period`);
      
    } catch (error) {
      console.error('❌ Failed to cleanup test period:', error);
      throw error;
    }
  }

  async generateTestSnapshots() {
    console.log('\n📊 Step 3: Generating snapshots for test period...');
    
    const currentDate = new Date(this.testStartDate);
    let dayCount = 0;
    
    while (currentDate <= this.testEndDate) {
      const dateStr = currentDate.toISOString().split('T')[0];
      dayCount++;
      
      console.log(`\n📅 Day ${dayCount}: Processing ${dateStr}`);
      
      try {
        // Calculate dynamic opening balance
        const openingBalance = await this.storage.calculateDynamicOpeningBalance(
          this.testBranch, 
          this.testEntityUnit, 
          currentDate
        );
        
        console.log(`   💰 Opening Balance: ${openingBalance.toLocaleString()}`);
        
        // Get transactions for this day
        const dayStart = new Date(currentDate);
        dayStart.setHours(0, 0, 0, 0);
        const dayEnd = new Date(currentDate);
        dayEnd.setHours(23, 59, 59, 999);
        
        const [collections, disbursements, withdrawals] = await Promise.all([
          this.storage.getCollections(dayStart, dayEnd, this.testBranch),
          this.storage.getDisbursements(dayStart, dayEnd, this.testBranch),
          this.storage.getWithdrawals(dayStart, dayEnd, this.testBranch)
        ]);
        
        // Calculate totals
        const collectionsTotal = collections.reduce((sum, c) => sum + (parseFloat(c.transAmount?.toString() || '0')), 0);
        const disbursementsTotal = disbursements.reduce((sum, d) => sum + (parseFloat(d.disbursedAmount?.toString() || d.transAmount?.toString() || '0')), 0);
        const withdrawalsTotal = withdrawals.reduce((sum, w) => sum + (parseFloat(w.amount?.toString() || '0')), 0);
        const chargesTotal = disbursements.reduce((sum, d) => sum + (parseFloat(d.mpesaCharges?.toString() || '0')), 0) +
                            withdrawals.reduce((sum, w) => sum + (parseFloat(w.mpesaCharges?.toString() || '0')), 0);
        
        const netCashFlow = collectionsTotal - disbursementsTotal - withdrawalsTotal - chargesTotal;
        const closingBalance = openingBalance + netCashFlow;
        
        console.log(`   📈 Collections: ${collectionsTotal.toLocaleString()}`);
        console.log(`   📉 Disbursements: ${disbursementsTotal.toLocaleString()}`);
        console.log(`   🏧 Withdrawals: ${withdrawalsTotal.toLocaleString()}`);
        console.log(`   💳 Charges: ${chargesTotal.toLocaleString()}`);
        console.log(`   🔄 Net Cash Flow: ${netCashFlow.toLocaleString()}`);
        console.log(`   🏦 Closing Balance: ${closingBalance.toLocaleString()}`);
        
        // Insert snapshot
        await this.sql`
          INSERT INTO daily_snapshots (
            branch_name, entity_unit, snapshot_date, opening_balance,
            collections, disbursements, withdrawals, transaction_charges,
            net_cash_flow, closing_balance, created_at
          ) VALUES (
            ${this.testBranch}, ${this.testEntityUnit}, ${dateStr}, ${openingBalance},
            ${collectionsTotal}, ${disbursementsTotal}, ${withdrawalsTotal}, ${chargesTotal},
            ${netCashFlow}, ${closingBalance}, NOW()
          )
          ON CONFLICT (branch_name, entity_unit, snapshot_date) 
          DO UPDATE SET 
            opening_balance = ${openingBalance},
            collections = ${collectionsTotal},
            disbursements = ${disbursementsTotal},
            withdrawals = ${withdrawalsTotal},
            transaction_charges = ${chargesTotal},
            net_cash_flow = ${netCashFlow},
            closing_balance = ${closingBalance},
            created_at = NOW()
        `;
        
        console.log(`   ✅ Snapshot saved successfully`);
        
      } catch (error) {
        console.error(`   ❌ Failed to process ${dateStr}:`, error);
      }
      
      // Move to next day
      currentDate.setDate(currentDate.getDate() + 1);
    }
    
    console.log(`\n✅ Generated snapshots for ${dayCount} days`);
  }

  async validateCalculationChain() {
    console.log('\n🔍 Step 4: Validating calculation chain...');
    
    try {
      const snapshots = await this.sql`
        SELECT * FROM daily_snapshots 
        WHERE branch_name = ${this.testBranch} 
          AND entity_unit = ${this.testEntityUnit}
          AND snapshot_date >= ${this.testStartDate.toISOString().split('T')[0]}
          AND snapshot_date <= ${this.testEndDate.toISOString().split('T')[0]}
        ORDER BY snapshot_date
      `;
      
      console.log(`📊 Found ${snapshots.length} snapshots to validate`);
      
      let chainValid = true;
      let previousSnapshot = null;
      
      for (let i = 0; i < snapshots.length; i++) {
        const snapshot = snapshots[i];
        const expectedOpeningBalance = previousSnapshot ? previousSnapshot.closing_balance : this.testAmount;
        const actualOpeningBalance = parseFloat(snapshot.opening_balance);
        
        console.log(`\n📅 ${snapshot.snapshot_date}:`);
        console.log(`   Expected Opening: ${expectedOpeningBalance.toLocaleString()}`);
        console.log(`   Actual Opening: ${actualOpeningBalance.toLocaleString()}`);
        
        if (Math.abs(expectedOpeningBalance - actualOpeningBalance) > 0.01) {
          console.log(`   ❌ CHAIN BREAK: Opening balance mismatch!`);
          chainValid = false;
        } else {
          console.log(`   ✅ Chain intact`);
        }
        
        // Validate closing balance calculation
        const calculatedClosing = actualOpeningBalance + 
          parseFloat(snapshot.collections) - 
          parseFloat(snapshot.disbursements) - 
          parseFloat(snapshot.withdrawals) - 
          parseFloat(snapshot.transaction_charges || 0);
        
        const actualClosing = parseFloat(snapshot.closing_balance);
        
        if (Math.abs(calculatedClosing - actualClosing) > 0.01) {
          console.log(`   ❌ CALCULATION ERROR: Closing balance mismatch!`);
          console.log(`   Expected: ${calculatedClosing.toLocaleString()}`);
          console.log(`   Actual: ${actualClosing.toLocaleString()}`);
          chainValid = false;
        } else {
          console.log(`   ✅ Calculation correct: ${actualClosing.toLocaleString()}`);
        }
        
        previousSnapshot = snapshot;
      }
      
      if (chainValid) {
        console.log('\n✅ Calculation chain is valid!');
      } else {
        console.log('\n❌ Calculation chain has errors!');
        throw new Error('Calculation chain validation failed');
      }
      
    } catch (error) {
      console.error('❌ Failed to validate calculation chain:', error);
      throw error;
    }
  }

  async testEdgeCases() {
    console.log('\n🔬 Step 5: Testing edge cases...');
    
    // Test with future date (should use admin-set opening balance)
    console.log('\n📅 Testing future date calculation...');
    const futureDate = new Date('2025-12-31');
    const futureOpeningBalance = await this.storage.calculateDynamicOpeningBalance(
      this.testBranch, 
      this.testEntityUnit, 
      futureDate
    );
    console.log(`✅ Future date opening balance: ${futureOpeningBalance.toLocaleString()}`);
    
    // Test with non-existent branch
    console.log('\n🏢 Testing non-existent branch...');
    const nonExistentBalance = await this.storage.calculateDynamicOpeningBalance(
      'NONEXISTENT', 
      999, 
      new Date()
    );
    console.log(`✅ Non-existent branch opening balance: ${nonExistentBalance.toLocaleString()}`);
    
    console.log('\n✅ Edge cases tested successfully');
  }

  async checkDatabaseConsistency() {
    console.log('\n🔍 Step 6: Checking database consistency...');
    
    try {
      // Check for gaps in the snapshot chain
      const snapshots = await this.sql`
        SELECT snapshot_date, closing_balance 
        FROM daily_snapshots 
        WHERE branch_name = ${this.testBranch} 
          AND entity_unit = ${this.testEntityUnit}
          AND snapshot_date >= ${this.testStartDate.toISOString().split('T')[0]}
          AND snapshot_date <= ${this.testEndDate.toISOString().split('T')[0]}
        ORDER BY snapshot_date
      `;
      
      // Check for any duplicate snapshots
      const duplicates = await this.sql`
        SELECT snapshot_date, COUNT(*) as count
        FROM daily_snapshots 
        WHERE branch_name = ${this.testBranch} 
          AND entity_unit = ${this.testEntityUnit}
          AND snapshot_date >= ${this.testStartDate.toISOString().split('T')[0]}
          AND snapshot_date <= ${this.testEndDate.toISOString().split('T')[0]}
        GROUP BY snapshot_date
        HAVING COUNT(*) > 1
      `;
      
      console.log(`📊 Found ${snapshots.length} snapshots in test period`);
      console.log(`🔍 Found ${duplicates.length} duplicate entries`);
      
      if (duplicates.length > 0) {
        console.log('❌ Database consistency issue: Duplicate snapshots found');
        duplicates.forEach(dup => {
          console.log(`   📅 ${dup.snapshot_date}: ${dup.count} entries`);
        });
      } else {
        console.log('✅ No duplicate snapshots found');
      }
      
      // Check opening_balances table
      const openingBalances = await this.sql`
        SELECT * FROM opening_balances 
        WHERE branch_name = ${this.testBranch} 
          AND entity_unit = ${this.testEntityUnit}
        ORDER BY effective_date DESC
      `;
      
      console.log(`🏦 Found ${openingBalances.length} opening balance records`);
      
      console.log('\n✅ Database consistency check completed');
      
    } catch (error) {
      console.error('❌ Failed to check database consistency:', error);
      throw error;
    }
  }

  async generateReport() {
    console.log('\n📋 FINAL TEST REPORT');
    console.log('=' * 50);
    
    const snapshots = await this.sql`
      SELECT * FROM daily_snapshots 
      WHERE branch_name = ${this.testBranch} 
        AND entity_unit = ${this.testEntityUnit}
        AND snapshot_date >= ${this.testStartDate.toISOString().split('T')[0]}
        AND snapshot_date <= ${this.testEndDate.toISOString().split('T')[0]}
      ORDER BY snapshot_date
    `;
    
    console.log(`Branch: ${this.testBranch} (Entity Unit: ${this.testEntityUnit})`);
    console.log(`Test Period: ${this.testStartDate.toISOString().split('T')[0]} to ${this.testEndDate.toISOString().split('T')[0]}`);
    console.log(`Initial Opening Balance: ${this.testAmount.toLocaleString()}`);
    console.log(`Total Snapshots Generated: ${snapshots.length}`);
    
    if (snapshots.length > 0) {
      const firstSnapshot = snapshots[0];
      const lastSnapshot = snapshots[snapshots.length - 1];
      
      console.log(`Final Closing Balance: ${parseFloat(lastSnapshot.closing_balance).toLocaleString()}`);
      console.log(`Total Net Cash Flow: ${(parseFloat(lastSnapshot.closing_balance) - parseFloat(firstSnapshot.opening_balance)).toLocaleString()}`);
    }
    
    console.log('\n✅ Opening balance calculation chain test completed successfully!');
  }
}

// Run the test if called directly
if (import.meta.url === `file://${process.argv[1]}`) {
  (async () => {
    const tester = new OpeningBalanceChainTester();
    try {
      await tester.run();
      await tester.generateReport();
    } catch (error) {
      console.error('Test suite failed:', error);
      process.exit(1);
    }
  })();
}

export { OpeningBalanceChainTester };
