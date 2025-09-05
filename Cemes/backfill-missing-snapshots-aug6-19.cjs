#!/usr/bin/env node

// Backfill missing daily snapshots from Aug 6 to Aug 19, 2025
const { Pool } = require('pg');

const POSTGRES_URL = process.env.POSTGRES_URL || 'postgresql://neondb_owner:npg_o1OFW4VCmcrj@ep-cool-dust-abcqa7rx-pooler.eu-west-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require';

class SnapshotBackfiller {
  constructor() {
    this.pool = new Pool({ connectionString: POSTGRES_URL });
  }

  async getBranches() {
    try {
      const response = await fetch('https://mybranch.cemesportal.com/api/branches/cemes-branches');
      const data = await response.json();
      return data.branches || [];
    } catch (error) {
      console.error('❌ Error fetching branches:', error);
      return [];
    }
  }

  async calculateSnapshotForBranch(branchName, entityUnit, dateStr) {
    try {
      const targetDate = new Date(dateStr);
      const previousDate = new Date(targetDate);
      previousDate.setDate(previousDate.getDate() - 1);
      const previousDateStr = previousDate.toISOString().split('T')[0];

      // Get opening balance (previous day's closing or admin-set)
      let openingBalance = 0;
      try {
        const snapshotResult = await this.pool.query(`
          SELECT closing_balance 
          FROM daily_snapshots 
          WHERE branch_name = $1 
            AND entity_unit = $2
            AND snapshot_date = $3
          ORDER BY created_at DESC
          LIMIT 1
        `, [branchName, entityUnit, previousDateStr]);

        if (snapshotResult.rows.length > 0 && snapshotResult.rows[0].closing_balance != null) {
          openingBalance = parseFloat(snapshotResult.rows[0].closing_balance);
          console.log(`🔗 Using previous day's closing balance for ${branchName}: ${openingBalance}`);
        } else {
          // Fallback to admin-set opening balance
          const balanceResult = await this.pool.query(`
            SELECT amount 
            FROM opening_balances 
            WHERE branch_name = $1 AND entity_unit = $2
              AND effective_date <= $3
            ORDER BY effective_date DESC, created_at DESC
            LIMIT 1
          `, [branchName, entityUnit, dateStr]);

          if (balanceResult.rows.length > 0) {
            openingBalance = parseFloat(balanceResult.rows[0].amount);
            console.log(`📋 Using admin-set opening balance for ${branchName}: ${openingBalance}`);
          }
        }
      } catch (error) {
        console.warn(`⚠️ Error getting opening balance for ${branchName}:`, error.message);
      }

      // Get day's transactions
      const [collectionsResult, disbursementsResult, withdrawalsResult] = await Promise.all([
        this.pool.query(`
          SELECT COALESCE(SUM(trans_amount), 0) as total 
          FROM collections 
          WHERE branch_name = $1 AND trans_time::date = $2
        `, [branchName, dateStr]),
        
        this.pool.query(`
          SELECT 
            COALESCE(SUM(disbursed_amount), 0) as disbursed, 
            COALESCE(SUM(mpesa_charges), 0) as charges 
          FROM disbursements 
          WHERE branch_name = $1 AND trans_time::date = $2
        `, [branchName, dateStr]),
        
        this.pool.query(`
          SELECT 
            COALESCE(SUM(amount), 0) as total, 
            COALESCE(SUM(mpesa_charges), 0) as charges 
          FROM withdrawals 
          WHERE branch_name = $1 AND create_date::date = $2
        `, [branchName, dateStr])
      ]);

      const collections = parseFloat(collectionsResult.rows[0]?.total || '0');
      const disbursements = parseFloat(disbursementsResult.rows[0]?.disbursed || '0');
      const disbursementCharges = parseFloat(disbursementsResult.rows[0]?.charges || '0');
      const withdrawals = parseFloat(withdrawalsResult.rows[0]?.total || '0');
      const withdrawalCharges = parseFloat(withdrawalsResult.rows[0]?.charges || '0');
      const transactionCharges = disbursementCharges + withdrawalCharges;
      
      const netCashFlow = collections - disbursements - withdrawals - transactionCharges;
      const closingBalance = openingBalance + netCashFlow;
      
      console.log(`💰 ${branchName} ${dateStr}: Opening ${openingBalance} + Net ${netCashFlow} = Closing ${closingBalance}`);
      
      return {
        branchName,
        entityUnit,
        snapshotDate: dateStr,
        openingBalance,
        collections,
        disbursements,
        withdrawals,
        transactionCharges,
        netCashFlow,
        closingBalance
      };
    } catch (error) {
      console.error(`❌ Error calculating snapshot for ${branchName} on ${dateStr}:`, error);
      return null;
    }
  }

  async upsertSnapshots(snapshots) {
    if (snapshots.length === 0) return;

    const values = [];
    const placeholders = [];

    snapshots.forEach((snapshot, i) => {
      const baseIndex = i * 10;
      placeholders.push(`($${baseIndex + 1}, $${baseIndex + 2}, $${baseIndex + 3}, $${baseIndex + 4}, $${baseIndex + 5}, $${baseIndex + 6}, $${baseIndex + 7}, $${baseIndex + 8}, $${baseIndex + 9}, $${baseIndex + 10})`);
      
      values.push(
        snapshot.branchName,
        snapshot.entityUnit,
        snapshot.snapshotDate,
        snapshot.openingBalance || 0,
        snapshot.collections,
        snapshot.disbursements,
        snapshot.withdrawals,
        snapshot.transactionCharges || 0,
        snapshot.netCashFlow,
        snapshot.closingBalance
      );
    });

    const query = `
      INSERT INTO daily_snapshots (
        branch_name, entity_unit, snapshot_date, 
        opening_balance, collections, disbursements, withdrawals, 
        transaction_charges, net_cash_flow, closing_balance
      )
      VALUES ${placeholders.join(', ')}
      ON CONFLICT (snapshot_date, entity_unit) DO UPDATE SET
        opening_balance = EXCLUDED.opening_balance,
        collections = EXCLUDED.collections,
        disbursements = EXCLUDED.disbursements,
        withdrawals = EXCLUDED.withdrawals,
        transaction_charges = EXCLUDED.transaction_charges,
        net_cash_flow = EXCLUDED.net_cash_flow,
        closing_balance = EXCLUDED.closing_balance,
        created_at = CURRENT_TIMESTAMP
    `;

    console.log(`💾 Upserting ${snapshots.length} snapshots`);
    await this.pool.query(query, values);
  }

  async backfillDateRange(startDate, endDate) {
    console.log(`📅 Backfilling snapshots from ${startDate} to ${endDate}`);
    
    const branches = await this.getBranches();
    console.log(`🏢 Processing ${branches.length} branches`);

    const start = new Date(startDate);
    const end = new Date(endDate);
    
    for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
      const dateStr = d.toISOString().split('T')[0];
      console.log(`\n📊 Processing date: ${dateStr}`);
      
      const snapshots = [];
      const seenEntityUnits = new Set();
      
      for (const branch of branches) {
        if (seenEntityUnits.has(branch.entityUnit)) {
          console.warn(`⚠️ Skipping duplicate entity unit ${branch.entityUnit} for ${branch.name}`);
          continue;
        }
        seenEntityUnits.add(branch.entityUnit);
        
        const snapshot = await this.calculateSnapshotForBranch(branch.name, branch.entityUnit, dateStr);
        if (snapshot) {
          snapshots.push(snapshot);
        }
      }
      
      if (snapshots.length > 0) {
        await this.upsertSnapshots(snapshots);
        console.log(`✅ Created ${snapshots.length} snapshots for ${dateStr}`);
      }
    }
  }

  async close() {
    await this.pool.end();
  }
}

async function main() {
  const backfiller = new SnapshotBackfiller();
  
  try {
    console.log('🚀 Starting backfill of missing daily snapshots...');
    
    // Backfill from August 6 to August 19, 2025
    await backfiller.backfillDateRange('2025-08-06', '2025-08-19');
    
    console.log('\n✅ Backfill completed successfully!');
  } catch (error) {
    console.error('❌ Backfill failed:', error);
    process.exit(1);
  } finally {
    await backfiller.close();
  }
}

if (require.main === module) {
  main().catch(console.error);
}
