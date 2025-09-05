import fs from 'fs';
import { exec } from 'child_process';
import { promisify } from 'util';

const execAsync = promisify(exec);

async function testBackfill() {
  console.log('🧪 Testing backfill with July 10th data...');
  
  const fileName = `temp_backfill_data/2025-07-10.json`;
  const databaseName = 'cemes'; // Use database name from wrangler.toml
  
  try {
    const rawData = fs.readFileSync(fileName, 'utf8');
    const jsonData = JSON.parse(rawData);
    
    console.log('📊 Data structure preview:');
    console.log('Collections sample:', jsonData.collections ? jsonData.collections[0] : 'Not found');
    console.log('Disbursements sample:', jsonData.disbursements ? jsonData.disbursements[0] : 'Not found');
    
    // Test with one collection record
    if (jsonData.collections && jsonData.collections.length > 0) {
      const c = jsonData.collections[0];
      const ro = (c.ro || '').replace(/'/g, "''");
      const branchName = (c.branchName || '').replace(/'/g, "''");
      const apiSyncId = `test_${c.entityUnit}_${Date.parse(c.transTime)}_${c.transAmount}`;
      
      // Convert ISO date string to Unix timestamp
      const transTimeUnix = Date.parse(c.transTime);
      
      const testSQL = `INSERT OR IGNORE INTO collections (entity_unit, ro, branch_name, trans_amount, trans_time, loan_id, date_stored, api_sync_id) VALUES (${c.entityUnit}, '${ro}', '${branchName}', ${c.transAmount}, ${transTimeUnix}, ${c.loanId || 0}, ${Date.now()}, '${apiSyncId}')`;
      
      console.log('🔍 Test SQL:', testSQL.substring(0, 200) + '...');
      console.log('📅 Original date:', c.transTime, '→ Unix:', transTimeUnix);
      
      try {
        const result = await execAsync(`wrangler d1 execute ${databaseName} --command "${testSQL}" --remote`);
        console.log('✅ Test collection insert successful!');
        console.log('📝 Output:', result.stdout);
      } catch (error) {
        console.error('❌ Test collection insert failed:', error.message);
      }
    }
    
    // Test with one disbursement record
    if (jsonData.disbursements && jsonData.disbursements.length > 0) {
      const d = jsonData.disbursements[0];
      const ro = (d.ro || '').replace(/'/g, "''");
      const branchName = (d.branchName || '').replace(/'/g, "''");
      
      // Use disbursmentDate for trans_time
      const transTimeUnix = Date.parse(d.disbursmentDate);
      const disbursmentDateUnix = Date.parse(d.disbursmentDate);
      const apiSyncId = `test_disb_${d.entityUnit}_${transTimeUnix}_${d.disbursedAmount}`;
      
      const testSQL = `INSERT OR IGNORE INTO disbursements (entity_unit, ro, branch_name, trans_amount, trans_time, loan_id, disbursed_amount, mpesa_charges, disbursment_date, date_stored, api_sync_id) VALUES (${d.entityUnit}, '${ro}', '${branchName}', ${d.disbursedAmount}, ${transTimeUnix}, ${d.loanId || 0}, ${d.disbursedAmount}, ${d.mpesaCharges || 0}, ${disbursmentDateUnix}, ${Date.now()}, '${apiSyncId}')`;
      
      console.log('🔍 Test disbursement SQL:', testSQL.substring(0, 200) + '...');
      
      try {
        const result = await execAsync(`wrangler d1 execute ${databaseName} --command "${testSQL}" --remote`);
        console.log('✅ Test disbursement insert successful!');
        console.log('📝 Output:', result.stdout);
      } catch (error) {
        console.error('❌ Test disbursement insert failed:', error.message);
      }
    }
    
  } catch (error) {
    console.error('❌ Error:', error.message);
  }
}

testBackfill(); 