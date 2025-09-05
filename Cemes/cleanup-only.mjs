#!/usr/bin/env node
import 'dotenv/config';
import { neon } from '@neondatabase/serverless';

async function count(sql, table) {
  const rows = await sql(`SELECT COUNT(*)::bigint AS count FROM ${table}`);
  return Number(rows?.[0]?.count || 0);
}

async function main() {
  const POSTGRES_URL = process.env.POSTGRES_URL || process.env.DATABASE_URL;
  if (!POSTGRES_URL) {
    console.error('Missing POSTGRES_URL/DATABASE_URL in environment.');
    process.exit(1);
  }

  const sql = neon(POSTGRES_URL);

  const tables = [
    // Delete in safe order (snapshots first, then transactions, then trackers)
    'daily_snapshots',
    'cash_flow_entries',
    'collections',
    'disbursements',
    'withdrawals',
    'sync_tracker'
  ];

  console.log('Preparing to CLEAN tables (destructive):');
  for (const t of tables) {
    try {
      const c = await count(sql, t);
      console.log(`- ${t}: before=${c}`);
    } catch (e) {
      console.log(`- ${t}: (count error: ${e?.message || e})`);
    }
  }

  const confirm = (process.argv.includes('--yes') || process.env.CONFIRM === 'yes');
  if (!confirm) {
    console.log('\nRefusing to proceed without confirmation. Re-run with --yes or set CONFIRM=yes');
    process.exit(2);
  }

  console.log('\nDeleting data...');
  for (const table of tables) {
    try {
      await sql(`DELETE FROM ${table}`);
      const after = await count(sql, table);
      console.log(`✔ ${table}: after=${after}`);
    } catch (e) {
      console.error(`✖ Error cleaning ${table}:`, e?.message || e);
      process.exitCode = 1;
    }
  }

  console.log('\nCleanup complete.');
}

main().catch((e) => { console.error(e); process.exit(1); });
