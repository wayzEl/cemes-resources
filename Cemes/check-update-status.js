#!/usr/bin/env node

import { Pool } from 'pg';
import { promises as fs } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const NEON_DATABASE_URL = "postgresql://neondb_owner:npg_o1OFW4VCmcrj@ep-cool-dust-abcqa7rx-pooler.eu-west-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require";
const TIMESTAMP_FILE = path.join(__dirname, '.last_update_timestamp');

class StatusChecker {
  constructor() {
    this.pool = new Pool({ connectionString: NEON_DATABASE_URL });
  }

  async run() {
    console.log('📊 CEMES Data Update Status Check');
    console.log('═'.repeat(50));
    
    try {
      await this.checkLastUpdateTime();
      await this.checkDataFreshness();
      await this.checkRecentActivity();
      await this.checkSystemHealth();
    } catch (error) {
      console.error('❌ Status check failed:', error);
    } finally {
      await this.cleanup();
    }
  }

  async checkLastUpdateTime() {
    console.log('\n🕐 Last Update Status:');
    
    try {
      const data = await fs.readFile(TIMESTAMP_FILE, 'utf8');
      const lastUpdate = new Date(data.trim());
      const now = new Date();
      const minutesAgo = Math.floor((now - lastUpdate) / (1000 * 60));
      
      console.log(`   Last update: ${lastUpdate.toLocaleString('en-KE', { timeZone: 'Africa/Nairobi' })} EAT`);
      console.log(`   Time ago: ${minutesAgo} minutes`);
      
      if (minutesAgo <= 20) {
        console.log('   Status: ✅ Recently updated');
      } else if (minutesAgo <= 60) {
        console.log('   Status: ⚠️  Update overdue');
      } else {
        console.log('   Status: ❌ Significantly overdue');
      }
    } catch (error) {
      console.log('   Status: ❌ No update timestamp found');
    }
  }

  async checkDataFreshness() {
    console.log('\n📅 Data Freshness:');
    
    const today = new Date().toISOString().split('T')[0];
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString().split('T')[0];
    
    const queries = {
      'Collections (today)': `SELECT COUNT(*) as count FROM collections WHERE trans_time::date = '${today}'`,
      'Collections (yesterday)': `SELECT COUNT(*) as count FROM collections WHERE trans_time::date = '${yesterday}'`,
      'Disbursements (today)': `SELECT COUNT(*) as count FROM disbursements WHERE trans_time::date = '${today}'`,
      'Disbursements (yesterday)': `SELECT COUNT(*) as count FROM disbursements WHERE trans_time::date = '${yesterday}'`,
      'Withdrawals (today)': `SELECT COUNT(*) as count FROM withdrawals WHERE create_date::date = '${today}'`,
      'Daily snapshots (today)': `SELECT COUNT(*) as count FROM daily_snapshots WHERE snapshot_date = '${today}'`
    };

    for (const [label, query] of Object.entries(queries)) {
      try {
        const result = await this.pool.query(query);
        const count = result.rows[0].count;
        console.log(`   ${label}: ${count} records`);
      } catch (error) {
        console.log(`   ${label}: ❌ Error`);
      }
    }
  }

  async checkRecentActivity() {
    console.log('\n📈 Recent Activity (Last 24 hours):');
    
    const query = `
      SELECT 
        DATE(trans_time) as date,
        COUNT(*) as transactions,
        SUM(trans_amount) as total_amount
      FROM collections 
      WHERE trans_time >= NOW() - INTERVAL '24 hours'
      GROUP BY DATE(trans_time)
      ORDER BY date DESC
    `;

    try {
      const result = await this.pool.query(query);
      if (result.rows.length > 0) {
        result.rows.forEach(row => {
          console.log(`   ${row.date}: ${row.transactions} transactions, KES ${Number(row.total_amount).toLocaleString()}`);
        });
      } else {
        console.log('   No recent collection activity');
      }
    } catch (error) {
      console.log('   ❌ Error checking recent activity');
    }
  }

  async checkSystemHealth() {
    console.log('\n🔍 System Health:');
    
    // Check database connectivity
    try {
      await this.pool.query('SELECT 1');
      console.log('   Database connection: ✅ OK');
    } catch (error) {
      console.log('   Database connection: ❌ Failed');
      return;
    }

    // Check table health
    const healthChecks = [
      {
        name: 'Collections table',
        query: 'SELECT COUNT(*) as count, MAX(date_stored) as last_stored FROM collections'
      },
      {
        name: 'Disbursements table',
        query: 'SELECT COUNT(*) as count, MAX(date_stored) as last_stored FROM disbursements'
      },
      {
        name: 'Withdrawals table',
        query: 'SELECT COUNT(*) as count, MAX(date_stored) as last_stored FROM withdrawals'
      },
      {
        name: 'Daily snapshots table',
        query: 'SELECT COUNT(*) as count, MAX(snapshot_date) as last_snapshot FROM daily_snapshots'
      }
    ];

    for (const check of healthChecks) {
      try {
        const result = await this.pool.query(check.query);
        const row = result.rows[0];
        console.log(`   ${check.name}: ${row.count} records, last: ${row.last_stored || row.last_snapshot || 'N/A'}`);
      } catch (error) {
        console.log(`   ${check.name}: ❌ Error`);
      }
    }

    // Check for potential issues
    console.log('\n⚠️  Potential Issues:');
    
    try {
      // Check for missing snapshots today
      const today = new Date().toISOString().split('T')[0];
      const snapshotResult = await this.pool.query(`
        SELECT COUNT(*) as count FROM daily_snapshots WHERE snapshot_date = $1
      `, [today]);
      
      if (snapshotResult.rows[0].count === 0) {
        console.log('   • No daily snapshots for today yet');
      }

      // Check for data gaps
      const gapResult = await this.pool.query(`
        SELECT DATE(trans_time) as date, COUNT(*) as count
        FROM collections 
        WHERE trans_time >= NOW() - INTERVAL '7 days'
        GROUP BY DATE(trans_time)
        HAVING COUNT(*) < 10
        ORDER BY date DESC
      `);

      if (gapResult.rows.length > 0) {
        console.log('   • Days with low transaction counts:');
        gapResult.rows.forEach(row => {
          console.log(`     - ${row.date}: only ${row.count} transactions`);
        });
      }

      if (snapshotResult.rows[0].count > 0 && gapResult.rows.length === 0) {
        console.log('   • No issues detected ✅');
      }

    } catch (error) {
      console.log('   • Error checking for issues');
    }
  }

  async cleanup() {
    await this.pool.end();
  }
}

async function checkStatus() {
  const checker = new StatusChecker();
  await checker.run();
}

// Run if called directly
const isMainModule = import.meta.url.endsWith(process.argv[1]) || 
                     import.meta.url === `file://${process.argv[1]}` ||
                     process.argv[1].endsWith('check-update-status.js');

if (isMainModule) {
  checkStatus().catch(error => {
    console.error('Status check failed:', error);
    process.exit(1);
  });
}

export { checkStatus };