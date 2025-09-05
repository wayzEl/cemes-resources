#!/usr/bin/env node

// Recalculate daily snapshots from August 1st with proper opening balances
const { Pool } = require('pg');

const POSTGRES_URL = process.env.POSTGRES_URL || 'postgresql://neondb_owner:npg_o1OFW4VCmcrj@ep-cool-dust-abcqa7rx-pooler.eu-west-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require';

// Opening balances that should be effective from August 1st
const OPENING_BALANCES_AUG1 = {
  'BISIL': 1591684.87,
  'BONDO': 1949601.39,
  'BUNGOMA': 308136.35,
  'CHAKA': 1554100.58,
  'CHUKA': 427580.65,
  'ELDAMA RAVINE': 377884.6,
  'ENGINEER': 309022.29,
  'GILGIL': 378154.5,
  'HOMABAY': 320021.54,
  'ISIBANIA': 773567.16,
  'KABARNET': 324226.99,
  'KACHIBORA': 283087.9,
  'KAGIO': 323625.41,
  'KAJIADO': 256723.17,
  'KAKAMEGA': 425012.13,
  'KAPENGURIA': 315079.25,
  'KAPSABET': 175770.34,
  'KARATINA': 598100.78,
  'KASARANI': 201271.12,
  'KEHANCHA': 143271.05,
  'KENOL': 389800.0,
  'KIAMBU': 194285.14,
  'KIKUYU': 211707.49,
  'KILGORIS': 555157.0,
  'KIMILILI': 155058.15,
  'KISII': 327004.38,
  'KISUMU': 285869.8,
  'KITALE': 312071.6,
  'KWALE': 495917.93,
  'LIMURU': 164353.54,
  'LITEIN': 125893.47,
  'LOITOKTOK': 426978.29,
  'LUANDA': 112759.79,
  'MACHAKOS': 1267394.41,
  'MALABA': 320672.06,
  'MARALAL': 139447.24,
  'MARIGAT': 213845.46,
  'MAU NAROK': 126560.91,
  'MAKINDU': 602129.07,
  'MBALE': 287855.97,
  'MIGORI': 270507.37,
  'MLOLONGO': 401377.95,
  'MOLO': 558161.98,
  'MURANGA': 163837.03,
  'MUMIAS': 404542.64,
  'MWEA': 245794.1,
  'MWINGI': 332558.83,
  'NAIVASHA': 437918.99,
  'NAKURU': 1606375.63,
  'NAMANGA': 3445.03,
  'NANDI HILLS': 176129.37,
  'NGONG': 230215.63,
  'NJORO': 139664.44,
  'NYAHURURU': 968639.7,
  'NYERI': 1319252.97,
  'OYUGIS': 601771.92,
  'RONGO': 87796.77,
  'RUAI': 248031.65,
  'RUIRU': 159444.43,
  'RUNYENJES': 1668255.02,
  'SAMBURU': 150393.47,
  'SIAYA': 223750.86,
  'SUBUKIA': 1083486.53,
  'TALA': 1115030.57,
  'THIKA': 157157.66,
  'UGUNJA': 55721.07,
  'WEBUYE': 281706.98
};

class Aug1Recalculator {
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

  async recalculateFromAugust1() {
    console.log('🔧 Recalculating daily snapshots from August 1st with proper opening balances...\n');
    
    const branches = await this.getBranches();
    const branchMap = new Map();
    branches.forEach(branch => {
      branchMap.set(branch.name.toUpperCase(), branch.entityUnit);
    });

    console.log(`🏢 Processing ${branches.length} branches`);

    // Start from August 1 and recalculate forward
    const startDate = new Date('2025-08-01');
    const endDate = new Date(); // Today
    
    for (let d = new Date(startDate); d <= endDate; d.setDate(d.getDate() + 1)) {
      const dateStr = d.toISOString().split('T')[0];
      console.log(`\n📅 Recalculating ${dateStr}`);
      
      const snapshots = [];
      const seenEntityUnits = new Set();
      
      for (const branchName of Object.keys(OPENING_BALANCES_AUG1)) {
        const entityUnit = branchMap.get(branchName.toUpperCase());
        if (!entityUnit) {
          console.warn(`⚠️ No entity unit found for ${branchName}`);
          continue;
        }
        
        if (seenEntityUnits.has(entityUnit)) {
          console.warn(`⚠️ Duplicate entity unit ${entityUnit} for ${branchName}`);
          continue;
        }
        seenEntityUnits.add(entityUnit);
        
        let openingBalance;
        if (dateStr === '2025-08-01') {
          // Use the admin-set opening balance for August 1
          openingBalance = OPENING_BALANCES_AUG1[branchName];
          console.log(`📋 ${branchName}: Using admin opening balance ${openingBalance.toLocaleString()}`);
        } else {
          // Use previous day's closing balance
          const prevDate = new Date(d);
          prevDate.setDate(prevDate.getDate() - 1);
          const prevDateStr = prevDate.toISOString().split('T')[0];
          
          const prevSnapshot = await this.pool.query(`
            SELECT closing_balance 
            FROM daily_snapshots 
            WHERE branch_name = $1 AND entity_unit = $2 AND snapshot_date = $3
            ORDER BY created_at DESC LIMIT 1
          `, [branchName, entityUnit, prevDateStr]);
          
          openingBalance = prevSnapshot.rows.length > 0 
            ? parseFloat(prevSnapshot.rows[0].closing_balance || '0')
            : OPENING_BALANCES_AUG1[branchName]; // Fallback to admin balance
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
        
        snapshots.push({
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
        });
        
        if (dateStr === '2025-08-01' || netCashFlow !== 0) {
          console.log(`  💰 ${branchName}: ${openingBalance.toLocaleString()} + ${netCashFlow.toLocaleString()} = ${closingBalance.toLocaleString()}`);
        }
      }
      
      if (snapshots.length > 0) {
        await this.upsertSnapshots(snapshots);
        console.log(`✅ Updated ${snapshots.length} snapshots for ${dateStr}`);
      }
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

    await this.pool.query(query, values);
  }

  async close() {
    await this.pool.end();
  }
}

async function main() {
  const recalculator = new Aug1Recalculator();
  
  try {
    console.log('🚀 Starting recalculation from August 1st...');
    
    await recalculator.recalculateFromAugust1();
    
    console.log('\n✅ Recalculation completed successfully!');
    console.log('\n📈 Closing Balance Trend chart should now show clean progression from August 1st!');
  } catch (error) {
    console.error('❌ Recalculation failed:', error);
    process.exit(1);
  } finally {
    await recalculator.close();
  }
}

if (require.main === module) {
  main().catch(console.error);
}










