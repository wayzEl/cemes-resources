#!/usr/bin/env tsx
import 'dotenv/config';
import { PostgresStorage } from './functions/_shared/storage.js';

function parseArgs(argv: string[]) {
  const args: Record<string, string> = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const val = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : 'true';
      args[key] = val;
    }
  }
  return args as { branch: string; date: string };
}

function toISO(date: string): string { return new Date(date).toISOString().split('T')[0]; }

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.branch || !args.date) {
    console.error('Usage: rebuild-snapshot --branch KAJIADO --date 2025-08-05');
    process.exit(1);
  }
  const branch = args.branch.trim().toUpperCase();
  const dateISO = toISO(args.date);
  const storage = new PostgresStorage(process.env as any);
  if (!(storage as any).sql) {
    console.error('Postgres SQL not available');
    process.exit(1);
  }
  const sql = (storage as any).sql;

  // Resolve entity unit
  let entityUnit = 0;
  try {
    const info = await (storage as any).getBranchByName?.(branch);
    if (info?.entityUnit != null) entityUnit = Number(info.entityUnit);
  } catch {}

  // Sum from raw tables with Africa/Nairobi day
  const cols = await sql(
    `SELECT COALESCE(SUM(trans_amount),0) AS total
     FROM collections
     WHERE (trans_time AT TIME ZONE 'Africa/Nairobi')::date = $1
       AND upper(trim(branch_name)) = upper(trim($2))`, [dateISO, branch]
  );
  const disb = await sql(
    `SELECT COALESCE(SUM(disbursed_amount),0) AS total, COALESCE(SUM(mpesa_charges),0) AS charges
     FROM disbursements
     WHERE (trans_time AT TIME ZONE 'Africa/Nairobi')::date = $1
       AND upper(trim(branch_name)) = upper(trim($2))`, [dateISO, branch]
  );
  const w = await sql(
    `SELECT COALESCE(SUM(amount),0) AS total, COALESCE(SUM(mpesa_charges),0) AS charges
     FROM withdrawals
     WHERE (create_date AT TIME ZONE 'Africa/Nairobi')::date = $1
       AND upper(trim(branch_name)) = upper(trim($2))`, [dateISO, branch]
  );

  const collections = Number(cols?.[0]?.total || 0);
  const disbursements = Number(disb?.[0]?.total || 0);
  const withdrawals = Number(w?.[0]?.total || 0);
  const transactionCharges = Number(disb?.[0]?.charges || 0) + Number(w?.[0]?.charges || 0);

  const opening = entityUnit ? await storage.calculateDynamicOpeningBalance(branch, entityUnit, new Date(dateISO)) : 0;
  const net = collections - disbursements - withdrawals - transactionCharges;
  const closing = opening + net;

  // Upsert into daily_snapshots
  await sql(`DELETE FROM daily_snapshots WHERE branch_name = $1 AND snapshot_date = $2`, [branch, dateISO]);
  await sql(
    `INSERT INTO daily_snapshots (
      snapshot_date, branch_name, entity_unit, opening_balance, collections, disbursements,
      withdrawals, transaction_charges, net_cash_flow, closing_balance, created_at
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,NOW())`,
    [dateISO, branch, entityUnit || null, opening, collections, disbursements, withdrawals, transactionCharges, net, closing]
  );

  console.log(`Snapshot rebuilt for ${branch} ${dateISO}: coll=${collections}, disb=${disbursements}, w=${withdrawals}, charges=${transactionCharges}, opening=${opening}, closing=${closing}`);
}

main().catch(e=>{ console.error(e); process.exit(1); });




