import { db } from './dist/server/db.js';
import { openingBalances } from './dist/shared/schema.js';
import { eq, and } from 'drizzle-orm';
import { randomUUID } from 'crypto';

// August 1st closing balances data (converted to opening balances for Aug 1st)
const balancesData = `
BISIL,1030257.49
BONDO,1912018.27
BUNGOMA,364615.33
CHAKA,1408994.98
CHUKA,371265.75
ELDAMA RAVINE,375840.45
ENGINEER,316827.64
GILGIL,549849.34
HOMABAY,279930.67
ISIBANIA,925826.82
KABARNET,369318.31
KACHIBORA,295007.57
KAGIO,757792.67
KAJIADO,335657.83
KAKAMEGA,367450.67
KAPENGURIA,275092.38
KAPSABET,208829.41
KARATINA,1225738.09
KASARANI,431222.52
KEHANCHA,208968.58
KENOL,423617.60
KIAMBU,205629.20
KIKUYU,136140.85
KILGORIS,566159.00
KIMILILI,105334.51
KISII,305538.33
KISUMU,236050.84
KITALE,453625.44
KWALE,401280.53
LIMURU,206771.32
LITEIN,159884.56
LOITOKTOK,664919.29
LUANDA,152004.51
MACHAKOS,1346652.63
MALABA,269412.83
MARALAL,283423.43
MARIGAT,247941.00
MAU NAROK,85751.00
MAKINDU,691136.19
MBALE,384196.23
MIGORI,200808.43
MLOLONGO,422364.48
MOLO,443753.07
MURANGA,127738.31
MUMIAS,352691.14
MWEA,470676.14
MWINGI,234137.66
NAIVASHA,615095.30
NAKURU,1453144.15
NAMANGA,3445.03
NANDI HILLS,203206.81
NGONG,255735.11
NJORO,183388.54
NYAHURURU,1278953.23
NYERI,1268007.23
OYUGIS,606328.52
RONGO,134746.20
RUAI,235461.82
RUIRU,271810.15
RUNYENJES,1407360.37
SAMBURU,189833.88
SIAYA,215718.19
SUBUKIA,1072838.96
TALA,660266.94
THIKA,170469.16
UGUNJA,323387.43
WEBUYE,397218.90
`;

async function updateOpeningBalances() {
  console.log('Starting to add August 1st opening balances...');
  const effectiveDate = new Date('2025-08-01');
  const branches = balancesData.trim().split('\n').map(line => {
    const [name, balance] = line.split(',');
    return { name: name.trim(), balance: parseFloat(balance.replace(/,/g, '')) };
  });

  console.log(`Processing ${branches.length} branches...`);

  let updated = 0;
  let created = 0;
  let errors = 0;

  for (const branch of branches) {
    try {
      console.log(`Processing ${branch.name}: ${branch.balance.toLocaleString()}`);
      
      // Check if an opening balance already exists for this branch with August 1st date
      const existingBalance = await db.select().from(openingBalances).where(
        and(
          eq(openingBalances.branchName, branch.name),
          eq(openingBalances.entityUnit, 0),
          eq(openingBalances.effectiveDate, Math.floor(effectiveDate.getTime() / 1000))
        )
      ).limit(1);

      if (existingBalance.length > 0) {
        // Update existing balance
        await db.update(openingBalances)
          .set({
            amount: branch.balance,
            createdAt: Math.floor(new Date().getTime() / 1000),
            createdBy: 'system-aug1-update',
          })
          .where(eq(openingBalances.id, existingBalance[0].id));
        console.log(`✓ Updated opening balance for ${branch.name}`);
        updated++;
      } else {
        // Create new balance entry
        await db.insert(openingBalances).values({
          id: randomUUID(),
          branchName: branch.name,
          entityUnit: 0, // Default entity unit
          amount: branch.balance,
          effectiveDate: Math.floor(effectiveDate.getTime() / 1000),
          createdAt: Math.floor(new Date().getTime() / 1000),
          createdBy: 'system-aug1-update',
        });
        console.log(`✓ Created new opening balance for ${branch.name}`);
        created++;
      }
    } catch (error) {
      console.error(`✗ Failed to process branch ${branch.name}:`, error);
      errors++;
    }
  }

  console.log('\n=== SUMMARY ===');
  console.log(`Updated: ${updated}`);
  console.log(`Created: ${created}`);
  console.log(`Errors: ${errors}`);
  console.log(`Total processed: ${updated + created + errors}`);
  console.log(`Expected total: ${branches.length}`);
  
  // Calculate total balance
  const totalBalance = branches.reduce((sum, branch) => sum + branch.balance, 0);
  console.log(`\nTotal August 1st opening balances: ${totalBalance.toLocaleString()}`);
  console.log('Expected total from source: 32,534,559.21');
  
  console.log('\nFinished updating August 1st opening balances.');
  process.exit(0);
}

updateOpeningBalances().catch((error) => {
  console.error('Script failed:', error);
  process.exit(1);
});