// Investigate Negative Balance Issues in Aug 21st Data
import { Pool } from 'pg';

class NegativeBalanceInvestigator {
  constructor() {
    this.pool = new Pool({ connectionString: process.env.POSTGRES_URL });
  }

  async investigate() {
    console.log('🔍 Investigating negative balance issues...\n');
    
    try {
      await this.checkOpeningBalanceSource();
      await this.analyzeBalanceProgression();
      await this.checkCalculationErrors();
      await this.identifyProblematicBranches();
      await this.suggestSolutions();
      
    } catch (error) {
      console.error('❌ Investigation failed:', error);
    } finally {
      await this.pool.end();
    }
  }

  async checkOpeningBalanceSource() {
    console.log('🔍 Opening Balance Source Analysis:');
    console.log('='.repeat(60));
    
    // Check how many branches have admin-set opening balances
    const adminBalances = await this.pool.query(`
      SELECT COUNT(DISTINCT branch_name) as branches_with_admin_balance
      FROM opening_balances 
      WHERE effective_date <= '2025-08-21'
    `);

    // Check how many Aug 21st opening balances come from Aug 20th closing
    const inheritedBalances = await this.pool.query(`
      SELECT COUNT(*) as inherited_count
      FROM daily_snapshots ds1
      WHERE ds1.snapshot_date = '2025-08-21'
        AND EXISTS (
          SELECT 1 FROM daily_snapshots ds2 
          WHERE ds2.snapshot_date = '2025-08-20'
            AND ds2.entity_unit = ds1.entity_unit
            AND ds2.closing_balance = ds1.opening_balance
        )
    `);

    // Check for zero opening balances
    const zeroOpeningBalances = await this.pool.query(`
      SELECT COUNT(*) as zero_opening_count,
             AVG(closing_balance) as avg_closing_with_zero_opening
      FROM daily_snapshots 
      WHERE snapshot_date = '2025-08-21'
        AND opening_balance = 0
    `);

    console.log(`Branches with admin-set opening balances: ${adminBalances.rows[0].branches_with_admin_balance}`);
    console.log(`Aug 21st snapshots inheriting from Aug 20th closing: ${inheritedBalances.rows[0].inherited_count}/65`);
    console.log(`Snapshots with zero opening balance: ${zeroOpeningBalances.rows[0].zero_opening_count}`);
    
    if (zeroOpeningBalances.rows[0].zero_opening_count > 0) {
      console.log(`Avg closing balance for branches starting at zero: KES ${parseFloat(zeroOpeningBalances.rows[0].avg_closing_with_zero_opening || 0).toLocaleString()}`);
    }
    console.log('');
  }

  async analyzeBalanceProgression() {
    console.log('📈 Balance Progression Analysis (Aug 18-21):');
    console.log('='.repeat(60));
    
    const progression = await this.pool.query(`
      SELECT 
        snapshot_date,
        COUNT(*) as branch_count,
        SUM(opening_balance) as total_opening,
        SUM(collections) as total_collections,
        SUM(disbursements) as total_disbursements,
        SUM(withdrawals) as total_withdrawals,
        SUM(transaction_charges) as total_charges,
        SUM(net_cash_flow) as total_net_flow,
        SUM(closing_balance) as total_closing,
        COUNT(CASE WHEN closing_balance < 0 THEN 1 END) as negative_branches
      FROM daily_snapshots 
      WHERE snapshot_date >= '2025-08-18' AND snapshot_date <= '2025-08-21'
      GROUP BY snapshot_date
      ORDER BY snapshot_date
    `);

    progression.rows.forEach(row => {
      console.log(`${row.snapshot_date}:`);
      console.log(`  Opening: KES ${parseFloat(row.total_opening).toLocaleString()}`);
      console.log(`  Collections: KES ${parseFloat(row.total_collections).toLocaleString()}`);
      console.log(`  Disbursements: KES ${parseFloat(row.total_disbursements).toLocaleString()}`);
      console.log(`  Net Flow: KES ${parseFloat(row.total_net_flow).toLocaleString()}`);
      console.log(`  Closing: KES ${parseFloat(row.total_closing).toLocaleString()}`);
      console.log(`  Negative branches: ${row.negative_branches}/${row.branch_count}`);
      console.log('');
    });
  }

  async checkCalculationErrors() {
    console.log('🧮 Calculation Validation:');
    console.log('='.repeat(60));
    
    // Check if calculated closing balance matches stored value
    const calculationCheck = await this.pool.query(`
      SELECT 
        branch_name,
        entity_unit,
        opening_balance,
        collections,
        disbursements,
        withdrawals,
        transaction_charges,
        net_cash_flow,
        closing_balance,
        (opening_balance + collections - disbursements - withdrawals - transaction_charges) as calculated_closing,
        ABS(closing_balance - (opening_balance + collections - disbursements - withdrawals - transaction_charges)) as difference
      FROM daily_snapshots 
      WHERE snapshot_date = '2025-08-21'
        AND ABS(closing_balance - (opening_balance + collections - disbursements - withdrawals - transaction_charges)) > 0.01
      ORDER BY difference DESC
      LIMIT 10
    `);

    if (calculationCheck.rows.length > 0) {
      console.log('❌ Calculation Errors Found:');
      calculationCheck.rows.forEach(row => {
        console.log(`  ${row.branch_name}: Stored ${parseFloat(row.closing_balance).toLocaleString()}, Calculated ${parseFloat(row.calculated_closing).toLocaleString()}, Diff ${parseFloat(row.difference).toLocaleString()}`);
      });
    } else {
      console.log('✅ All closing balance calculations are correct');
    }
    console.log('');
  }

  async identifyProblematicBranches() {
    console.log('🎯 Most Problematic Branches:');
    console.log('='.repeat(60));
    
    // Find branches with most negative balances
    const worstBranches = await this.pool.query(`
      SELECT 
        ds.branch_name,
        ds.entity_unit,
        ds.opening_balance,
        ds.net_cash_flow,
        ds.closing_balance,
        prev.closing_balance as prev_closing,
        CASE 
          WHEN prev.closing_balance IS NOT NULL THEN 'Inherited from previous day'
          ELSE 'Admin set or zero default'
        END as opening_balance_source
      FROM daily_snapshots ds
      LEFT JOIN daily_snapshots prev ON prev.entity_unit = ds.entity_unit AND prev.snapshot_date = '2025-08-20'
      WHERE ds.snapshot_date = '2025-08-21'
        AND ds.closing_balance < -500000
      ORDER BY ds.closing_balance ASC
      LIMIT 15
    `);

    worstBranches.rows.forEach((row, i) => {
      console.log(`${i+1}. ${row.branch_name} (${row.entity_unit}):`);
      console.log(`   Opening: KES ${parseFloat(row.opening_balance).toLocaleString()} (${row.opening_balance_source})`);
      console.log(`   Net Flow: KES ${parseFloat(row.net_cash_flow).toLocaleString()}`);
      console.log(`   Closing: KES ${parseFloat(row.closing_balance).toLocaleString()}`);
      if (row.prev_closing) {
        console.log(`   Previous day closing: KES ${parseFloat(row.prev_closing).toLocaleString()}`);
      }
      console.log('');
    });
  }

  async suggestSolutions() {
    console.log('💡 Suggested Solutions:');
    console.log('='.repeat(60));
    
    // Check if branches need opening balance corrections
    const needsCorrection = await this.pool.query(`
      SELECT COUNT(*) as branches_needing_correction
      FROM daily_snapshots 
      WHERE snapshot_date = '2025-08-21'
        AND closing_balance < -100000
    `);

    // Check what the total should be if all opening balances were zero
    const zeroOpeningSimulation = await this.pool.query(`
      SELECT 
        SUM(collections - disbursements - withdrawals - transaction_charges) as net_if_zero_opening,
        SUM(closing_balance) as current_total_closing
      FROM daily_snapshots 
      WHERE snapshot_date = '2025-08-21'
    `);

    console.log('Analysis Results:');
    console.log(`• ${needsCorrection.rows[0].branches_needing_correction} branches have severely negative balances (< -100K)`);
    console.log(`• Current total closing balance: KES ${parseFloat(zeroOpeningSimulation.rows[0].current_total_closing).toLocaleString()}`);
    console.log(`• If all branches started at zero: KES ${parseFloat(zeroOpeningSimulation.rows[0].net_if_zero_opening).toLocaleString()}`);
    console.log('');

    console.log('Recommended Actions:');
    console.log('1. 🔧 Review and correct opening balances for branches with severe negatives');
    console.log('2. 📊 Implement proper opening balance inheritance from previous day');
    console.log('3. 🔍 Verify transaction data accuracy for high-volume disbursement branches');
    console.log('4. 💰 Consider setting realistic opening balances based on branch capacity');
    console.log('5. ⚠️  Flag branches with unusual cash flow patterns for manual review');
    console.log('');
  }
}

// Export for use as module or run directly
export { NegativeBalanceInvestigator };

if (import.meta.url === `file://${process.argv[1]}`) {
  const investigator = new NegativeBalanceInvestigator();
  investigator.investigate();
}
