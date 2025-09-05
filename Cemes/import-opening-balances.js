#!/usr/bin/env node

import { neon } from '@neondatabase/serverless';
import dotenv from 'dotenv';
dotenv.config();

class OpeningBalanceImporter {
  constructor() {
    const POSTGRES_URL = process.env.POSTGRES_URL || process.env.DATABASE_URL;
    if (!POSTGRES_URL) {
      throw new Error('POSTGRES_URL or DATABASE_URL environment variable is required');
    }
    this.sql = neon(POSTGRES_URL);
  }

  async getCurrentCemesEntityUnits() {
    const response = await fetch('https://api.cemesportal.com/api/Franchise/GetBranchesWithEntity', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({})
    });

    const branches = await response.json();
    const entityUnits = new Map();
    branches.forEach(b => entityUnits.set(b.unitTitle, b.unitId));
    return entityUnits;
  }

  async importOpeningBalances(openingBalanceData) {
    console.log('🔄 Importing opening balance data...\n');

    const entityUnits = await this.getCurrentCemesEntityUnits();
    let imported = 0;
    let skipped = 0;
    let errors = 0;

    for (const entry of openingBalanceData) {
      try {
        const { branchName, amount, effectiveDate } = entry;
        const entityUnit = entityUnits.get(branchName);

        if (!entityUnit) {
          console.log(`⚠️  Skipping ${branchName}: No entity unit found`);
          skipped++;
          continue;
        }

        // Insert opening balance (generate unique ID)
        const id = `${branchName}_${effectiveDate}_${Date.now()}`;
        await this.sql(`
          INSERT INTO opening_balances (id, branch_name, entity_unit, amount, effective_date, created_by)
          VALUES ($1, $2, $3, $4, $5, 'admin_import')
        `, [id, branchName, entityUnit, parseFloat(amount), effectiveDate]);

        console.log(`✅ ${branchName}: ${amount} (${effectiveDate})`);
        imported++;

      } catch (error) {
        console.log(`❌ Error importing ${entry.branchName}: ${error.message}`);
        errors++;
      }
    }

    console.log(`\n📊 Import Summary:`);
    console.log(`   Imported: ${imported}`);
    console.log(`   Skipped: ${skipped}`);
    console.log(`   Errors: ${errors}`);

    return imported;
  }

  async recalculateOpeningBalances() {
    console.log('\n🔄 Recalculating opening balances for daily snapshots...\n');

    // Get all opening balances
    const openingBalances = await this.sql(`
      SELECT branch_name, entity_unit, amount, effective_date
      FROM opening_balances
      ORDER BY branch_name, effective_date
    `);

    console.log(`Found ${openingBalances.length} opening balance records`);

    // Update daily snapshots with opening balances
    let updated = 0;
    for (const ob of openingBalances) {
      const result = await this.sql(`
        UPDATE daily_snapshots 
        SET opening_balance = $1
        WHERE branch_name = $2 
          AND entity_unit = $3
          AND snapshot_date::date >= $4
          AND opening_balance = 0
      `, [ob.amount, ob.branch_name, ob.entity_unit, ob.effective_date]);

      if (result.count > 0) {
        console.log(`✅ Updated ${result.count} records for ${ob.branch_name} (${ob.amount})`);
        updated += result.count;
      }
    }

    console.log(`\n📊 Updated ${updated} daily snapshot records with opening balances`);
    return updated;
  }

  async checkCoverageImprovement() {
    console.log('\n📊 Checking opening balance coverage improvement...\n');

    const coverage = await this.sql(`
      SELECT 
        COUNT(*) FILTER (WHERE opening_balance > 0) as with_opening_balance,
        COUNT(*) as total_records,
        ROUND(
          (COUNT(*) FILTER (WHERE opening_balance > 0)::decimal / COUNT(*)) * 100, 
          1
        ) as coverage_percentage
      FROM daily_snapshots 
      WHERE snapshot_date::date >= '2025-08-01'
    `);

    const cov = coverage[0];
    console.log(`✅ New opening balance coverage: ${cov.coverage_percentage}% (${cov.with_opening_balance}/${cov.total_records})`);

    return parseFloat(cov.coverage_percentage);
  }

  async run() {
    try {
      console.log('🚀 Opening Balance Import Tool\n');
      console.log('=' .repeat(40));

      // Actual opening balance data from admin interface
      const actualData = [
        { branchName: 'BISIL', amount: 1591684.87, effectiveDate: '2025-08-01' },
        { branchName: 'BONDO', amount: 1949601.39, effectiveDate: '2025-08-01' },
        { branchName: 'BUNGOMA', amount: 308136.35, effectiveDate: '2025-08-01' },
        { branchName: 'CHAKA', amount: 1554100.58, effectiveDate: '2025-08-01' },
        { branchName: 'CHUKA', amount: 427580.65, effectiveDate: '2025-08-01' },
        { branchName: 'ELDAMA RAVINE', amount: 377884.60, effectiveDate: '2025-08-01' },
        { branchName: 'ENGINEER', amount: 309022.29, effectiveDate: '2025-08-01' },
        { branchName: 'GILGIL', amount: 378154.50, effectiveDate: '2025-08-01' },
        { branchName: 'HOMABAY', amount: 320021.54, effectiveDate: '2025-08-01' },
        { branchName: 'ISIBANIA', amount: 773567.16, effectiveDate: '2025-08-01' },
        { branchName: 'KABARNET', amount: 324226.99, effectiveDate: '2025-08-01' },
        { branchName: 'KACHIBORA', amount: 283087.90, effectiveDate: '2025-08-01' },
        { branchName: 'KAGIO', amount: 323625.41, effectiveDate: '2025-08-01' },
        { branchName: 'KAJIADO', amount: 256723.17, effectiveDate: '2025-08-01' },
        { branchName: 'KAKAMEGA', amount: 425012.13, effectiveDate: '2025-08-01' },
        { branchName: 'KAPENGURIA', amount: 315079.25, effectiveDate: '2025-08-01' },
        { branchName: 'KAPSABET', amount: 175770.34, effectiveDate: '2025-08-01' },
        { branchName: 'KARATINA', amount: 598100.78, effectiveDate: '2025-08-01' },
        { branchName: 'KASARANI', amount: 201271.12, effectiveDate: '2025-08-01' },
        { branchName: 'KEHANCHA', amount: 143271.05, effectiveDate: '2025-08-01' },
        { branchName: 'KENOL', amount: 389800.00, effectiveDate: '2025-08-01' },
        { branchName: 'KIAMBU', amount: 194285.14, effectiveDate: '2025-08-01' },
        { branchName: 'KIKUYU', amount: 211707.49, effectiveDate: '2025-08-01' },
        { branchName: 'KILGORIS', amount: 555157.00, effectiveDate: '2025-08-01' },
        { branchName: 'KIMILILI', amount: 155058.15, effectiveDate: '2025-08-01' },
        { branchName: 'KISII', amount: 327004.38, effectiveDate: '2025-08-01' },
        { branchName: 'KISUMU', amount: 285869.80, effectiveDate: '2025-08-01' },
        { branchName: 'KITALE', amount: 312071.60, effectiveDate: '2025-08-01' },
        { branchName: 'KWALE', amount: 495917.93, effectiveDate: '2025-08-01' },
        { branchName: 'LIMURU', amount: 164353.54, effectiveDate: '2025-08-01' },
        { branchName: 'LITEIN', amount: 125893.47, effectiveDate: '2025-08-01' },
        { branchName: 'LOITOKTOK', amount: 426978.29, effectiveDate: '2025-08-01' },
        { branchName: 'LUANDA', amount: 112759.79, effectiveDate: '2025-08-01' },
        { branchName: 'MACHAKOS', amount: 1267394.41, effectiveDate: '2025-08-01' },
        { branchName: 'MALABA', amount: 320672.06, effectiveDate: '2025-08-01' },
        { branchName: 'MARALAL', amount: 139447.24, effectiveDate: '2025-08-01' },
        { branchName: 'MARIGAT', amount: 213845.46, effectiveDate: '2025-08-01' },
        { branchName: 'MAU NAROK', amount: 126560.91, effectiveDate: '2025-08-01' },
        { branchName: 'MAKINDU', amount: 602129.07, effectiveDate: '2025-08-01' },
        { branchName: 'MBALE', amount: 287855.97, effectiveDate: '2025-08-01' },
        { branchName: 'MIGORI', amount: 270507.37, effectiveDate: '2025-08-01' },
        { branchName: 'MLOLONGO', amount: 401377.95, effectiveDate: '2025-08-01' },
        { branchName: 'MOLO', amount: 558161.98, effectiveDate: '2025-08-01' },
        { branchName: 'MURANGA', amount: 163837.03, effectiveDate: '2025-08-01' },
        { branchName: 'MUMIAS', amount: 404542.64, effectiveDate: '2025-08-01' },
        { branchName: 'MWEA', amount: 245794.10, effectiveDate: '2025-08-01' },
        { branchName: 'MWINGI', amount: 332558.83, effectiveDate: '2025-08-01' },
        { branchName: 'NAIVASHA', amount: 437918.99, effectiveDate: '2025-08-01' },
        { branchName: 'NAKURU', amount: 1606375.63, effectiveDate: '2025-08-01' },
        { branchName: 'NAMANGA', amount: 3445.03, effectiveDate: '2025-08-01' },
        { branchName: 'NANDI HILLS', amount: 176129.37, effectiveDate: '2025-08-01' },
        { branchName: 'NGONG', amount: 230215.63, effectiveDate: '2025-08-01' },
        { branchName: 'NJORO', amount: 139664.44, effectiveDate: '2025-08-01' },
        { branchName: 'NYAHURURU', amount: 968639.70, effectiveDate: '2025-08-01' },
        { branchName: 'NYERI', amount: 1319252.97, effectiveDate: '2025-08-01' },
        { branchName: 'OYUGIS', amount: 601771.92, effectiveDate: '2025-08-01' },
        { branchName: 'RONGO', amount: 87796.77, effectiveDate: '2025-08-01' },
        { branchName: 'RUAI', amount: 248031.65, effectiveDate: '2025-08-01' },
        { branchName: 'RUIRU', amount: 159444.43, effectiveDate: '2025-08-01' },
        { branchName: 'RUNYENJES', amount: 1668255.02, effectiveDate: '2025-08-01' },
        { branchName: 'SAMBURU', amount: 150393.47, effectiveDate: '2025-08-01' },
        { branchName: 'SIAYA', amount: 223750.86, effectiveDate: '2025-08-01' },
        { branchName: 'SUBUKIA', amount: 1083486.53, effectiveDate: '2025-08-01' },
        { branchName: 'TALA', amount: 1115030.57, effectiveDate: '2025-08-01' },
        { branchName: 'THIKA', amount: 157157.66, effectiveDate: '2025-08-01' },
        { branchName: 'UGUNJA', amount: 55721.07, effectiveDate: '2025-08-01' },
        { branchName: 'WEBUYE', amount: 281706.98, effectiveDate: '2025-08-01' }
      ];

      console.log('🎯 Importing actual opening balance data from admin interface...\n');

      // Import the opening balances
      const imported = await this.importOpeningBalances(actualData);

      if (imported > 0) {
        // Recalculate opening balances in daily snapshots
        await this.recalculateOpeningBalances();

        // Check coverage improvement
        const newCoverage = await this.checkCoverageImprovement();

        console.log('\n' + '=' .repeat(40));
        if (newCoverage >= 60) {
          console.log('🎉 SUCCESS: Opening balance coverage target achieved!');
          console.log(`✅ Coverage: ${newCoverage}% (target: 60%)`);
        } else {
          console.log(`📈 PROGRESS: Coverage improved to ${newCoverage}%`);
          console.log('💡 Need more opening balance data to reach 60% target');
        }
      }

    } catch (error) {
      console.error('❌ Import error:', error);
      process.exit(1);
    }
  }
}

const importer = new OpeningBalanceImporter();
importer.run();
