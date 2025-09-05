import { storage } from './dist/server/storage.js';
import { db } from './dist/server/db.js';
import { cashFlowEntries } from './dist/shared/schema.js';
import { sql } from 'drizzle-orm';

const balancesData = `
BISIL,953669.49
BONDO,1739747.37
BUNGOMA,429391.33
CHAKA,1372384.33
CHUKA,337406.40
ELDAMA RAVINE,584040.45
ENGINEER,451720.64
GILGIL,446264.34
HOMABAY,315287.67
ISIBANIA,909802.72
KABARNET,368276.31
KACHIBORA,514459.57
KAGIO,452416.67
KAJIADO,1092446.03
KAKAMEGA,480255.57
KAPENGURIA,323564.38
KAPSABET,261320.91
KARATINA,778347.44
KASARANI,499536.02
KEHANCHA,166828.58
KENOL,518808.60
KIAMBU,269654.20
KIKUYU,135944.85
KILGORIS,531132.00
KIMILILI,212265.51
KISII,551293.33
KISUMU,530197.54
KITALE,478157.14
KWALE,570392.18
LIMURU,329369.32
LITEIN,207196.56
LOITOKTOK,746156.14
LUANDA,199157.51
MACHAKOS,1280434.63
MALABA,377926.83
MARALAL,126624.43
MARIGAT,229936.00
MAU NAROK,151567.00
MAKINDU,724321.69
MBALE,339039.23
MIGORI,384882.73
MLOLONGO,408059.98
MOLO,576571.07
MURANGA,199950.01
MUMIAS,345395.14
MWEA,372401.14
MWINGI,180308.66
NAIVASHA,464518.40
NAKURU,1156576.25
NAMANGA,3445.03
NANDI HILLS,365478.81
NGONG,385208.11
NJORO,167879.54
NYAHURURU,950682.43
NYERI,1015173.98
OYUGIS,775651.52
RONGO,108508.20
RUAI,197873.32
RUIRU,180349.15
RUNYENJES,1870803.67
SAMBURU,230385.59
SIAYA,329423.19
SUBUKIA,943841.96
TALA,412076.14
THIKA,172462.16
UGUNJA,62910.43
WEBUYE,477609.90
`;

async function populateBalances() {
  console.log('🚀 Starting to populate opening balances for July 21, 2025...');
  const effectiveDate = new Date('2025-07-21');
  const dateString = effectiveDate.toISOString().split('T')[0];

  // Delete existing entries for the effective date
  await db.delete(cashFlowEntries).where(sql`DATE(date) = ${dateString}`);
  console.log(`🧹 Deleted existing cash flow entries for ${dateString}`);

  const branches = balancesData.trim().split('\n').map(line => {
    const [name, balance] = line.split(',');
    return { name: name.trim(), balance: parseFloat(balance) };
  });

  for (const branch of branches) {
    try {
      // We use a placeholder entityUnit of 0 for now
      await storage.setOpeningBalance(branch.name, 0, branch.balance, effectiveDate, 'system-script');
      console.log(`✅ Successfully set opening balance for ${branch.name}`);
    } catch (error) {
      console.error(`❌ Failed to process branch ${branch.name}:`, error);
    }
  }

  console.log('🎉 Finished populating opening balances.');
  process.exit(0);
}

populateBalances();