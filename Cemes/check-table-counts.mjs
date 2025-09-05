#!/usr/bin/env node
import 'dotenv/config';
import { neon } from '@neondatabase/serverless';

async function main() {
  const POSTGRES_URL = process.env.POSTGRES_URL || process.env.DATABASE_URL;
  if (!POSTGRES_URL) {
    console.error('Missing POSTGRES_URL/DATABASE_URL in environment.');
    process.exit(1);
  }

  const sql = neon(POSTGRES_URL);

  const tables = [
    'collections',
    'disbursements',
    'withdrawals',
    'cash_flow_entries',
    'daily_snapshots',
    'sync_tracker'
  ];

  console.log('Checking table counts...');
  const results = {};
  for (const table of tables) {
    try {
      const rows = await sql(`SELECT COUNT(*)::bigint AS count FROM ${table}`);
      const count = Number(rows?.[0]?.count || 0);
      results[table] = count;
      console.log(`${table}: ${count}`);
    } catch (e) {
      console.error(`Error querying ${table}:`, e?.message || e);
      results[table] = null;
    }
  }

  // Show non-empty tables summary
  const nonEmpty = Object.entries(results).filter(([, v]) => typeof v === 'number' && v > 0);
  console.log('\nSummary:');
  if (nonEmpty.length === 0) {
    console.log('All checked tables are empty (0 rows).');
  } else {
    console.log('Found data in:');
    for (const [name, count] of nonEmpty) {
      console.log(`- ${name}: ${count}`);
    }
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
