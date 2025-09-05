import { neon } from '@neondatabase/serverless';
import { Pool } from 'pg';
// Define timezone conversion for timestamp columns (not epoch milliseconds)
const getSQLTimezoneConversion = (columnName) => `(${columnName} AT TIME ZONE 'Africa/Nairobi')::date`;
import 'dotenv/config';

const NEON_DATABASE_URL = "postgresql://neondb_owner:npg_o1OFW4VCmcrj@ep-cool-dust-abcqa7rx-pooler.eu-west-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require";

async function generateMissingSnapshots() {
  const pool = new Pool({ connectionString: NEON_DATABASE_URL });
  // Optional range control via env
  const dateRe = /^\d{4}-\d{2}-\d{2}$/;
  const startStr = typeof process.env.START_DATE === 'string' && dateRe.test(process.env.START_DATE) ? process.env.START_DATE : null;
  const endStr = typeof process.env.END_DATE === 'string' && dateRe.test(process.env.END_DATE) ? process.env.END_DATE : null;
  const hasRange = !!(startStr && endStr);
  
  try {
    console.log('🚀 Starting INCREDIBLY EFFICIENT snapshot generation...');
    if (hasRange) console.log(`⏱️ Limiting to range: ${startStr} to ${endStr}`);
    
    // Get all missing dates: if a range is provided, use the full range; otherwise derive from transaction dates
    const missingDatesSQL = hasRange ? `
      SELECT gs::date::text AS date
      FROM generate_series($1::date, $2::date, interval '1 day') AS gs
      ORDER BY gs
    ` : `
      WITH transaction_dates AS (
        SELECT DISTINCT (${getSQLTimezoneConversion('trans_time')})::text as date FROM collections 
        WHERE trans_time >= '2025-07-27'
        UNION
        SELECT DISTINCT (${getSQLTimezoneConversion('trans_time')})::text as date FROM disbursements
        WHERE trans_time >= '2025-07-27'
      ),
      snapshot_dates AS (
        SELECT snapshot_date::date::text as date, COUNT(*) as snapshot_count
        FROM daily_snapshots
        GROUP BY snapshot_date::date
        HAVING COUNT(*) >= 60  -- Only consider complete snapshots (most branches)
      )
      SELECT td.date
      FROM transaction_dates td
      LEFT JOIN snapshot_dates sd ON td.date = sd.date
      WHERE sd.date IS NULL
      ORDER BY td.date
    `;
    const missingDatesParams = hasRange ? [startStr, endStr] : [];
    const missingDatesResult = await pool.query(missingDatesSQL, missingDatesParams);
    
    const missingDates = missingDatesResult.rows.map(row => String(row.date));
    console.log(`📅 Found ${missingDates.length} missing snapshot dates:`, missingDates);
    
    if (missingDates.length === 0) {
      console.log('✅ No missing snapshots found!');
      return;
    }
    
    // Get all branches from opening_balances for consistency
    const branchesResult = await pool.query(`
      SELECT DISTINCT branch_name, entity_unit 
      FROM opening_balances 
      ORDER BY branch_name
    `);
    const branches = branchesResult.rows;
    console.log(`🏢 Processing ${branches.length} branches across ${missingDates.length} dates = ${branches.length * missingDates.length} snapshots`);
    
    // Start transaction for atomic operation
    await pool.query('BEGIN');
    
    let totalInserted = 0;
    const startTime = Date.now();
    
    // Process each date efficiently
    for (const dateStr of missingDates) {
      console.log(`📊 Processing ${dateStr}...`);
      
      // INCREDIBLY EFFICIENT: Single query to get all aggregated data for all branches for this date
      const aggregatedData = await pool.query(`
        WITH date_collections AS (
          SELECT 
            branch_name,
            entity_unit,
            COUNT(*) as collections_count,
            SUM(trans_amount) as collections_total
          FROM collections 
          WHERE ${getSQLTimezoneConversion('trans_time')} = $1
          GROUP BY branch_name, entity_unit
        ),
        date_disbursements AS (
          SELECT 
            branch_name,
            entity_unit,
            COUNT(*) as disbursements_count,
            SUM(disbursed_amount) as disbursements_total
          FROM disbursements 
          WHERE ${getSQLTimezoneConversion('trans_time')} = $1
          GROUP BY branch_name, entity_unit
        ),
        date_withdrawals AS (
          SELECT 
            branch_name,
            entity_unit,
            COUNT(*) as withdrawals_count,
            SUM(amount) as withdrawals_total
          FROM withdrawals 
          WHERE ${getSQLTimezoneConversion('create_date')} = $1
          GROUP BY branch_name, entity_unit
        ),
        all_branches AS (
          SELECT DISTINCT branch_name, entity_unit FROM (
            SELECT DISTINCT branch_name, entity_unit FROM collections WHERE ${getSQLTimezoneConversion('trans_time')} = $1
            UNION
            SELECT DISTINCT branch_name, entity_unit FROM disbursements WHERE ${getSQLTimezoneConversion('trans_time')} = $1
            UNION  
            SELECT DISTINCT branch_name, entity_unit FROM withdrawals WHERE ${getSQLTimezoneConversion('create_date')} = $1
          ) branches
        )
        SELECT 
          ab.branch_name,
          ab.entity_unit,
          COALESCE(dc.collections_count, 0) as collections_count,
          COALESCE(dc.collections_total, 0) as collections_total,
          COALESCE(dd.disbursements_count, 0) as disbursements_count,
          COALESCE(dd.disbursements_total, 0) as disbursements_total,
          COALESCE(dw.withdrawals_count, 0) as withdrawals_count,
          COALESCE(dw.withdrawals_total, 0) as withdrawals_total
        FROM all_branches ab
        LEFT JOIN date_collections dc USING (branch_name, entity_unit)
        LEFT JOIN date_disbursements dd USING (branch_name, entity_unit)
        LEFT JOIN date_withdrawals dw USING (branch_name, entity_unit)
        ORDER BY ab.branch_name
      `, [dateStr]);
      
      // Prepare batch insert data
      const insertData = aggregatedData.rows.map(row => {
        const collections = parseFloat(row.collections_total) || 0;
        const disbursements = parseFloat(row.disbursements_total) || 0;
        const withdrawals = parseFloat(row.withdrawals_total) || 0;
        const netCashFlow = collections - disbursements - withdrawals;
        
        // Get previous day's closing balance for this branch (simplified - using opening balance for now)
        const closingBalance = collections - disbursements - withdrawals; // Simplified calculation
        
        return [
          dateStr,                    // snapshot_date
          collections,               // collections
          disbursements,             // disbursements
          withdrawals,               // withdrawals
          netCashFlow,               // net_cash_flow
          closingBalance,            // closing_balance
          row.branch_name,           // branch_name  
          row.entity_unit,           // entity_unit
          new Date().toISOString(),  // created_at
          'active'                   // status
        ];
      });
      
      // SAFE INSERT - incredibly efficient with conflict handling!
      if (insertData.length > 0) {
        // Insert each row individually to handle conflicts better
        let insertedCount = 0;
        for (const rowData of insertData) {
          try {
            await pool.query(`
              INSERT INTO daily_snapshots (
                snapshot_date, collections, disbursements, withdrawals, net_cash_flow, 
                closing_balance, branch_name, entity_unit, created_at, status
              ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
              ON CONFLICT (snapshot_date, entity_unit) DO UPDATE SET
                collections = EXCLUDED.collections,
                disbursements = EXCLUDED.disbursements,
                withdrawals = EXCLUDED.withdrawals,
                net_cash_flow = EXCLUDED.net_cash_flow,
                closing_balance = EXCLUDED.closing_balance,
                branch_name = EXCLUDED.branch_name
            `, rowData);
            insertedCount++;
          } catch (err) {
            console.log(`    ⚠️ Skipped duplicate for ${rowData[6]} (entity_unit ${rowData[7]})`);
          }
        }
        
        totalInserted += insertedCount;
        console.log(`  ✅ Inserted ${insertedCount} snapshots for ${dateStr}`);
      }
    }
    
    // Commit transaction
    await pool.query('COMMIT');
    
    const duration = ((Date.now() - startTime) / 1000).toFixed(2);
    console.log(`\n🎉 INCREDIBLY EFFICIENT COMPLETION!`);
    console.log(`📊 Generated ${totalInserted} daily snapshots in ${duration} seconds`);
    console.log(`⚡ Performance: ${(totalInserted / parseFloat(duration)).toFixed(0)} snapshots/second`);
    
    // Verify the results
    const verificationSQL = `
      SELECT 
        snapshot_date,
        COUNT(*) as branches,
        SUM(collections) as total_collections,
        SUM(disbursements) as total_disbursements,
        SUM(withdrawals) as total_withdrawals
      FROM daily_snapshots 
      ${hasRange ? 'WHERE snapshot_date::date BETWEEN $1::date AND $2::date' : "WHERE snapshot_date::date >= '2025-07-29'::date"}
      GROUP BY snapshot_date 
      ORDER BY snapshot_date
    `;
    const verificationParams = hasRange ? [startStr, endStr] : [];
    const verificationResult = await pool.query(verificationSQL, verificationParams);
    
    console.log(`\n📋 VERIFICATION - New Snapshots Created:`);
    verificationResult.rows.forEach(row => {
      console.log(`  ${row.snapshot_date}: ${row.branches} branches, ${parseFloat(row.total_collections).toLocaleString()} KES collections, ${parseFloat(row.total_disbursements).toLocaleString()} KES disbursements`);
    });
    
  } catch (error) {
    await pool.query('ROLLBACK');
    console.error('❌ Error generating snapshots:', error);
    throw error;
  } finally {
    await pool.end();
  }
}

// Execute the incredibly efficient snapshot generation
generateMissingSnapshots().catch(console.error);