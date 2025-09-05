import { neon } from '@neondatabase/serverless';
import { resolveEntityUnit } from './functions/_shared/cashflow';

const sql = neon(process.env.DATABASE_URL || process.env.POSTGRES_URL || '');

async function debugAdminOB() {
  const branch = 'NAIVASHA';
  const requestedDate = '2025-08-28'; // dashboard rolling balance start date
  
  console.log(`🔍 Debugging admin OB for ${branch} on/before ${requestedDate}`);
  
  // 1. Resolve entity unit
  const entityUnit = await resolveEntityUnit(branch, sql);
  console.log(`📍 Entity unit resolved: ${entityUnit}`);
  
  // 2. Check all opening balances for this branch
  console.log('\n📊 All opening balances for NAIVASHA:');
  const allRows = await sql`
    SELECT branch_name, entity_unit, amount, effective_date::date as effective_date, created_at
    FROM opening_balances 
    WHERE UPPER(branch_name) = 'NAIVASHA' OR entity_unit = ${entityUnit}
    ORDER BY effective_date DESC, created_at DESC
  `;
  
  if (allRows.length === 0) {
    console.log('❌ No opening balances found for NAIVASHA');
  } else {
    allRows.forEach((row: any) => {
      console.log(`  ${row.effective_date} | ${row.amount} | entity_unit: ${row.entity_unit} | branch: ${row.branch_name}`);
    });
  }
  
  // 3. Check specific query used by getAdminOpeningBalance
  console.log(`\n🎯 Specific query for ${branch} (entityUnit: ${entityUnit}) <= ${requestedDate}:`);
  const specificRows = await sql`
    SELECT amount, effective_date::date as effective_date
    FROM opening_balances 
    WHERE (UPPER(branch_name) = ${branch.toUpperCase()} OR entity_unit = ${entityUnit})
      AND effective_date::date <= ${requestedDate}::date
    ORDER BY effective_date::date DESC, created_at DESC
    LIMIT 1
  `;
  
  if (specificRows.length === 0) {
    console.log('❌ No matching opening balance found');
  } else {
    const result = specificRows[0];
    console.log(`✅ Found: ${result.amount} (effective from ${result.effective_date})`);
  }
  
  // 4. Check if there's data for Aug 25th specifically
  console.log('\n📅 Check Aug 25th specifically:');
  const aug25Rows = await sql`
    SELECT branch_name, entity_unit, amount, effective_date::date as effective_date
    FROM opening_balances 
    WHERE (UPPER(branch_name) = 'NAIVASHA' OR entity_unit = ${entityUnit})
      AND effective_date::date = '2025-08-25'::date
  `;
  
  if (aug25Rows.length === 0) {
    console.log('❌ No opening balance set for Aug 25th');
  } else {
    aug25Rows.forEach((row: any) => {
      console.log(`✅ Aug 25th: ${row.amount} | entity_unit: ${row.entity_unit} | branch: ${row.branch_name}`);
    });
  }
}

debugAdminOB().catch(console.error);
