const { DatabaseStorage } = require('./dist/server/storage.js');

async function checkKajiadoData() {
  try {
    const storage = new DatabaseStorage();
    
    // Check if snapshot exists for KAJIADO today
    const hasSnapshot = await storage.hasSnapshotRunForDate(new Date('2025-07-20'), 104); // KAJIADO entityUnit
    console.log('KAJIADO snapshot exists for 2025-07-20:', hasSnapshot);
    
    // Check cash flow entries
    const { db } = require('./dist/server/db.js');
    const { cashFlowEntries } = require('./dist/shared/schema.js');
    const { eq, and, sql } = require('drizzle-orm');
    
    const entries = await db.select().from(cashFlowEntries)
      .where(and(
        eq(cashFlowEntries.branchName, 'KAJIADO'),
        sql`DATE(date) = '2025-07-20'`
      ));
    
    console.log('KAJIADO cash flow entries for 2025-07-20:', entries.length);
    if (entries.length > 0) {
      console.log('Sample entry:', JSON.stringify(entries[0], null, 2));
    }
    
    process.exit(0);
  } catch (error) {
    console.error('Error:', error);
    process.exit(1);
  }
}

checkKajiadoData();
