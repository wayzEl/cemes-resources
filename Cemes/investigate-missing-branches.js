// Investigate Missing Branches from Aug 18-21 Backfill
import { Pool } from 'pg';

class BranchInvestigator {
  constructor() {
    this.pool = new Pool({ connectionString: process.env.POSTGRES_URL });
    this.dateRange = ['2025-08-18', '2025-08-19', '2025-08-20', '2025-08-21'];
  }

  async investigate() {
    console.log('🔍 Investigating missing branches from backfill...\n');
    
    try {
      const allBranches = this.getAllBranches();
      console.log(`📊 Total expected branches: ${allBranches.size}\n`);
      
      // Check which branches have snapshots
      await this.checkSnapshotCoverage(allBranches);
      
      // Check which branches have transaction data
      await this.checkTransactionData(allBranches);
      
      // Identify completely missing branches
      await this.identifyMissingBranches(allBranches);
      
    } catch (error) {
      console.error('❌ Investigation failed:', error);
    } finally {
      await this.pool.end();
    }
  }

  async checkSnapshotCoverage(allBranches) {
    console.log('📋 Snapshot Coverage Analysis:');
    console.log('='.repeat(50));
    
    for (const date of this.dateRange) {
      const snapshotsResult = await this.pool.query(`
        SELECT DISTINCT entity_unit, branch_name
        FROM daily_snapshots 
        WHERE snapshot_date = $1
        ORDER BY entity_unit
      `, [date]);

      const snapshotBranches = new Set(snapshotsResult.rows.map(r => r.entity_unit));
      const missingUnits = Array.from(allBranches.entries())
        .filter(([name, unit]) => !snapshotBranches.has(unit))
        .map(([name, unit]) => `${name}(${unit})`);

      console.log(`${date}: ${snapshotBranches.size}/63 branches`);
      if (missingUnits.length > 0) {
        console.log(`  Missing: ${missingUnits.slice(0, 10).join(', ')}${missingUnits.length > 10 ? '...' : ''}`);
      }
    }
    console.log('');
  }

  async checkTransactionData(allBranches) {
    console.log('💰 Transaction Data Analysis:');
    console.log('='.repeat(50));
    
    // Check collections by branch for date range
    const collectionsResult = await this.pool.query(`
      SELECT branch_name, entity_unit, COUNT(*) as count
      FROM collections 
      WHERE trans_time::date >= '2025-08-18' AND trans_time::date <= '2025-08-21'
      GROUP BY branch_name, entity_unit
      ORDER BY count DESC
    `);

    const disbursementsResult = await this.pool.query(`
      SELECT branch_name, entity_unit, COUNT(*) as count
      FROM disbursements 
      WHERE trans_time::date >= '2025-08-18' AND trans_time::date <= '2025-08-21'
      GROUP BY branch_name, entity_unit
      ORDER BY count DESC
    `);

    const withdrawalsResult = await this.pool.query(`
      SELECT branch_name, entity_unit, COUNT(*) as count
      FROM withdrawals 
      WHERE create_date::date >= '2025-08-18' AND create_date::date <= '2025-08-21'
      GROUP BY branch_name, entity_unit
      ORDER BY count DESC
    `);

    const branchesWithCollections = new Set(collectionsResult.rows.map(r => r.entity_unit));
    const branchesWithDisbursements = new Set(disbursementsResult.rows.map(r => r.entity_unit));
    const branchesWithWithdrawals = new Set(withdrawalsResult.rows.map(r => r.entity_unit));

    console.log(`Branches with Collections: ${branchesWithCollections.size}`);
    console.log(`Branches with Disbursements: ${branchesWithDisbursements.size}`);
    console.log(`Branches with Withdrawals: ${branchesWithWithdrawals.size}\n`);

    // Find branches with no transaction data at all
    const branchesWithAnyData = new Set([
      ...branchesWithCollections,
      ...branchesWithDisbursements,
      ...branchesWithWithdrawals
    ]);

    const branchesWithoutData = Array.from(allBranches.entries())
      .filter(([name, unit]) => !branchesWithAnyData.has(unit));

    console.log(`Branches with NO transaction data (${branchesWithoutData.length}):`);
    branchesWithoutData.forEach(([name, unit]) => {
      console.log(`  ${name} (${unit})`);
    });
    console.log('');
  }

  async identifyMissingBranches(allBranches) {
    console.log('🎯 Missing Branch Analysis:');
    console.log('='.repeat(50));
    
    // Get branches that should have snapshots but don't (based on transaction data)
    const branchesWithData = await this.pool.query(`
      SELECT DISTINCT entity_unit, branch_name
      FROM (
        SELECT entity_unit, branch_name FROM collections 
        WHERE trans_time::date >= '2025-08-18' AND trans_time::date <= '2025-08-21'
        UNION
        SELECT entity_unit, branch_name FROM disbursements 
        WHERE trans_time::date >= '2025-08-18' AND trans_time::date <= '2025-08-21'
        UNION
        SELECT entity_unit, branch_name FROM withdrawals 
        WHERE create_date::date >= '2025-08-18' AND create_date::date <= '2025-08-21'
      ) AS all_data
      ORDER BY entity_unit
    `);

    const branchesWithSnapshots = await this.pool.query(`
      SELECT DISTINCT entity_unit, branch_name
      FROM daily_snapshots
      WHERE snapshot_date >= '2025-08-18' AND snapshot_date <= '2025-08-21'
      ORDER BY entity_unit
    `);

    const dataEntityUnits = new Set(branchesWithData.rows.map(r => r.entity_unit));
    const snapshotEntityUnits = new Set(branchesWithSnapshots.rows.map(r => r.entity_unit));

    const shouldHaveSnapshots = branchesWithData.rows.filter(r => !snapshotEntityUnits.has(r.entity_unit));

    console.log(`Branches with transaction data: ${dataEntityUnits.size}`);
    console.log(`Branches with snapshots: ${snapshotEntityUnits.size}`);
    
    if (shouldHaveSnapshots.length > 0) {
      console.log(`\nBranches that SHOULD have snapshots but DON'T (${shouldHaveSnapshots.length}):`);
      shouldHaveSnapshots.forEach(branch => {
        console.log(`  ${branch.branch_name} (${branch.entity_unit})`);
      });
    } else {
      console.log('\n✅ All branches with transaction data have snapshots');
    }
    
    // Check for duplicate entity units in branch map
    const branchMap = this.getAllBranches();
    const entityUnits = Array.from(branchMap.values());
    const duplicateUnits = entityUnits.filter((unit, index) => entityUnits.indexOf(unit) !== index);
    
    if (duplicateUnits.length > 0) {
      console.log(`\n⚠️ Duplicate entity units found: ${[...new Set(duplicateUnits)].join(', ')}`);
      
      // Show which branches share entity units
      const unitToBranches = new Map();
      for (const [branchName, unit] of branchMap.entries()) {
        if (!unitToBranches.has(unit)) {
          unitToBranches.set(unit, []);
        }
        unitToBranches.get(unit).push(branchName);
      }
      
      for (const [unit, branches] of unitToBranches.entries()) {
        if (branches.length > 1) {
          console.log(`  Entity ${unit}: ${branches.join(', ')}`);
        }
      }
    }
  }

  getAllBranches() {
    const entityUnitMap = {
      "KAJIADO": 28, "KWALE": 52, "KAKAMEGA": 119, "MALABA": 154, "KISII": 168,
      "NAKURU": 49, "KITALE": 75, "THIKA": 101, "NAIVASHA": 89, "GILGIL": 67,
      "NYAHURURU": 123, "MOLO": 87, "NJORO": 121, "ELDAMA RAVINE": 63, "RUIRU": 147,
      "MWINGI": 79, "NANDI HILLS": 91, "KABARNET": 73, "LITEIN": 77, "MWEA": 93,
      "CHUKA": 59, "KACHIBORA": 71, "SUBUKIA": 149, "RUNYENJES": 145, "KAPSABET": 74,
      "KAPENGURIA": 76, "KAGIO": 72, "RUAI": 146, "Ngong": 122, "KIMILILI": 78,
      "KENOL": 76, "LUANDA": 81, "BUNGOMA": 57, "NYERI": 125, "WEBUYE": 167,
      "KISUMU": 80, "KASARANI": 75, "MIGORI": 86, "MBALE": 83, "KARATINA": 74,
      "MURANGA": 89, "MUMIAS": 90, "ENGINEER": 64, "MARIGAT": 82, "OYUGIS": 127,
      "Maralal": 84, "KIAMBU": 77, "ISIBANIA": 69, "Ugunja": 162, "CHAKA": 58,
      "LIMURU": 80, "BONDO": 56, "OTHAYA": 126, "KEHANCHA": 76, "HOMABAY": 68,
      "SIAYA": 148, "MAU NAROK": 85, "SOTIK": 150, "KILGORIS": 78, "RONGO": 144,
      "MAKINDU": 34, "TALA": 151
    };

    return new Map(Object.entries(entityUnitMap));
  }
}

// Export for use as module or run directly
export { BranchInvestigator };

if (import.meta.url === `file://${process.argv[1]}`) {
  const investigator = new BranchInvestigator();
  investigator.investigate();
}
