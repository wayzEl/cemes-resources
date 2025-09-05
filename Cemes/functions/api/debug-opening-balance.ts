// Debug endpoint to check opening_balances table
import { neon } from '@neondatabase/serverless';

interface Env {
  DATABASE_URL: string;
  POSTGRES_URL: string;
}

export const onRequestGet = async (context: { request: Request; env: Env }) => {
  try {
    const { searchParams } = new URL(context.request.url);
    const branch = searchParams.get('branch') || 'NAIVASHA';
    const entityUnit = Number(searchParams.get('entityUnit')) || 57;
    const effectiveDate = searchParams.get('effectiveDate') || '2025-08-25';

    const sql = neon(context.env.DATABASE_URL || context.env.POSTGRES_URL);
    
    // Check table structure
    const structure = await sql`
      SELECT column_name, data_type 
      FROM information_schema.columns 
      WHERE table_name = 'opening_balances'
    `;

    // Check all opening_balances records
    const allRecords = await sql`
      SELECT * FROM opening_balances 
      ORDER BY effective_date DESC, created_at DESC
      LIMIT 20
    `;

    // Check records for this branch (various filters)
    const branchRecords = await sql`
      SELECT *, 
             branch_name ILIKE ${`%${branch}%`} as branch_match,
             entity_unit = ${entityUnit} as entity_match
      FROM opening_balances 
      WHERE (branch_name ILIKE ${`%${branch}%`} OR entity_unit = ${entityUnit})
      ORDER BY effective_date DESC, created_at DESC
    `;

    // Check records with date filter
    const dateFilteredRecords = await sql`
      SELECT * FROM opening_balances 
      WHERE (branch_name ILIKE ${`%${branch}%`} OR entity_unit = ${entityUnit})
        AND effective_date <= ${effectiveDate}::date
      ORDER BY effective_date DESC, created_at DESC
    `;

    return new Response(JSON.stringify({
      success: true,
      debug: {
        branch,
        entityUnit,
        effectiveDate,
        tableStructure: structure,
        allRecords: allRecords,
        branchRecords: branchRecords,
        dateFilteredRecords: dateFilteredRecords
      }
    }, null, 2), {
      headers: { 'Content-Type': 'application/json' }
    });

  } catch (error) {
    return new Response(JSON.stringify({ 
      success: false, 
      error: error instanceof Error ? error.message : 'Unknown error',
      stack: error instanceof Error ? error.stack : undefined
    }), { 
      status: 500, 
      headers: { 'Content-Type': 'application/json' } 
    });
  }
};
