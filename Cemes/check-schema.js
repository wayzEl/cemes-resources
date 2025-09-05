#!/usr/bin/env node
import { Pool } from 'pg';

const NEON_DATABASE_URL = "postgresql://neondb_owner:npg_o1OFW4VCmcrj@ep-cool-dust-abcqa7rx-pooler.eu-west-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require";

async function checkSchema() {
  const pool = new Pool({ connectionString: NEON_DATABASE_URL });
  
  try {
    // Check collections table schema
    console.log('📋 Checking collections table schema...');
    const collectionsSchemaQuery = `
      SELECT column_name, data_type, is_nullable 
      FROM information_schema.columns 
      WHERE table_name = 'collections'
      ORDER BY ordinal_position;
    `;
    
    const collectionsResult = await pool.query(collectionsSchemaQuery);
    console.log('Columns in collections table:');
    collectionsResult.rows.forEach(row => {
      console.log(`  - ${row.column_name} (${row.data_type})`);
    });
    
    console.log('');
    
    // Check disbursements table schema
    console.log('📋 Checking disbursements table schema...');
    const disbursementsSchemaQuery = `
      SELECT column_name, data_type, is_nullable 
      FROM information_schema.columns 
      WHERE table_name = 'disbursements'
      ORDER BY ordinal_position;
    `;
    
    const disbursementsResult = await pool.query(disbursementsSchemaQuery);
    console.log('Columns in disbursements table:');
    disbursementsResult.rows.forEach(row => {
      console.log(`  - ${row.column_name} (${row.data_type})`);
    });
    
  } catch (error) {
    console.error('Error:', error);
  } finally {
    await pool.end();
  }
}

checkSchema();










