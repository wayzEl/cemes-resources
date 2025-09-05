import { drizzle as drizzleNode } from 'drizzle-orm/node-postgres';
import { drizzle as drizzleD1 } from 'drizzle-orm/d1';
import { Pool } from 'pg';
import * as schema from '../../shared/schema.js';
import type { EventContext } from "@cloudflare/workers-types";

const NEON_DATABASE_URL = "postgresql://neondb_owner:npg_mcGsN09CUzTa@ep-odd-frog-a6gfkggr.us-west-2.aws.neon.tech/neondb?sslmode=require";

export async function onRequestGet(context: EventContext<any, any, any>): Promise<Response> {
  try {
    console.log("Starting data migration...");

    // 1. Connect to Neon (PostgreSQL)
    console.log("Connecting to source database (Neon)...");
    const pool = new Pool({ connectionString: NEON_DATABASE_URL });
    const neonDb = drizzleNode(pool);

    // 2. Connect to D1
    console.log("Connecting to destination database (D1)...");
    const d1Db = drizzleD1(context.env.DB);

    // 3. Migrate each table
    await migrateTable(neonDb, d1Db, 'users', schema.users);
    await migrateTable(neonDb, d1Db, 'loans', schema.loans);
    await migrateTable(neonDb, d1Db, 'collections', schema.collections);
    await migrateTable(neonDb, d1Db, 'disbursements', schema.disbursements);
    await migrateTable(neonDb, d1Db, 'withdrawals', schema.withdrawals);
    await migrateTable(neonDb, d1Db, 'opening_balances', schema.openingBalances);
    await migrateTable(neonDb, d1Db, 'sync_tracker', schema.syncTracker);
    await migrateTable(neonDb, d1Db, 'cash_flow_entries', schema.cashFlowEntries);
    await migrateTable(neonDb, d1Db, 'call_logs', schema.callLogs);
    await migrateTable(neonDb, d1Db, 'agents', schema.agents);
    await migrateTable(neonDb, d1Db, 'ai_insights', schema.aiInsights);
    await migrateTable(neonDb, d1Db, 'daily_snapshot_log', schema.dailySnapshotLog);

    console.log("Data migration completed successfully!");
    pool.end();

    return new Response("Migration completed successfully!", { status: 200 });
  } catch (error: any) {
    console.error("Migration failed:", error);
    return new Response(`Migration failed: ${error.message}`, { status: 500 });
  }
}

async function migrateTable(sourceDb: any, destDb: any, tableName: string, tableSchema: any) {
  console.log(`  Migrating table: ${tableName}...`);
  
  const data = await sourceDb.select().from(tableSchema);
  console.log(`    Found ${data.length} rows to migrate.`);

  if (data.length === 0) {
    console.log(`    Skipping ${tableName} as it has no data.`);
    return;
  }

  const chunkSize = 50;
  for (let i = 0; i < data.length; i += chunkSize) {
    const chunk = data.slice(i, i + chunkSize);
    
    const transformedChunk = chunk.map((row: any) => {
        const newRow: any = {};
        for (const key in row) {
            if (key === 'transTime' || key === 'dueDate' || key === 'createdAt' || key === 'disbursmentDate' || key === 'createDate' || key === 'effectiveDate' || key === 'syncedAt' || key === 'date' || key === 'time' || key === 'generatedAt' || key === 'expiresAt' || key === 'dateStored') {
                if (row[key] instanceof Date) {
                    newRow[key] = row[key].getTime();
                } else if (typeof row[key] === 'string' && !isNaN(Date.parse(row[key]))) {
                    newRow[key] = new Date(row[key]).getTime();
                } else if (typeof row[key] === 'string' && /^\d+$/.test(row[key])) {
                    newRow[key] = parseInt(row[key], 10);
                } else {
                    newRow[key] = row[key];
                }
            } else if (typeof row[key] === 'object' && row[key] !== null) {
                newRow[key] = JSON.stringify(row[key]);
            } else {
                newRow[key] = row[key];
            }
        }
        return newRow;
    });

    await destDb.insert(tableSchema).values(transformedChunk);
  }
  
  console.log(`  ✅ Finished migrating ${tableName}.`);
}
