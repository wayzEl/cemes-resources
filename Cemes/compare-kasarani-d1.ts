#!/usr/bin/env tsx

/*
  Compare KASARANI using D1 (production database) vs CEMES API
  This gives us the TRUE status using the same database the live app uses
*/

import 'dotenv/config';

if (typeof fetch === 'undefined') {
  const nodeFetch = await import('node-fetch');
  (global as any).fetch = (nodeFetch as any).default;
}

import { cemesApi } from './functions/_shared/cemes-api.js';
import { execSync } from 'child_process';

function queryD1(sql: string): any {
  try {
    const result = execSync(`wrangler d1 execute cemes --command "${sql}" --remote --json`, { encoding: 'utf8' });
    const parsed = JSON.parse(result);
    return parsed[0]?.results || [];
  } catch (error) {
    console.error('❌ D1 query failed:', error instanceof Error ? error.message : error);
    return [];
  }
}

async function compareKasaraniD1() {
  console.log('🏢 KASARANI D1 vs CEMES API COMPARISON');
  console.log('═'.repeat(60));
  console.log('🗄️ Using D1 (actual production database)');
  console.log('📅 Focus: July 28th (our fix target)\n');

  // Authenticate CEMES API
  console.log('🔐 Authenticating CEMES API...');
  const login = await cemesApi.login({ username: 'TestInvestor', password: '@Cemes2030.' });
  if (!login.success) {
    console.error('❌ CEMES API login failed:', login.error);
    process.exit(1);
  }
  console.log('✅ Authenticated');

  try {
    const date = '2025-07-28';
    const dayUTCNoon = new Date(`${date}T12:00:00Z`);

    // Get D1 data
    console.log('\n📊 Querying D1 database...');
    
    const d1Collections = queryD1(`
      SELECT COUNT(*) as count, COALESCE(SUM(trans_amount), 0) as total 
      FROM collections 
      WHERE branch_name = 'KASARANI' 
        AND date(trans_time/1000, 'unixepoch') = '${date}'
    `);

    const d1Disbursements = queryD1(`
      SELECT COUNT(*) as count, COALESCE(SUM(disbursed_amount), 0) as total 
      FROM disbursements 
      WHERE branch_name = 'KASARANI' 
        AND date(trans_time/1000, 'unixepoch') = '${date}'
    `);

    const d1CollectionsData = d1Collections[0] || { count: 0, total: 0 };
    const d1DisbursementsData = d1Disbursements[0] || { count: 0, total: 0 };

    console.log(`✅ D1 Collections: ${d1CollectionsData.count} records = KES ${Number(d1CollectionsData.total).toLocaleString()}`);
    console.log(`✅ D1 Disbursements: ${d1DisbursementsData.count} records = KES ${Number(d1DisbursementsData.total).toLocaleString()}`);

    // Get CEMES API data
    console.log('\n📡 Fetching CEMES API data...');
    
    const [collectionsRes, disbursementsRes] = await Promise.all([
      cemesApi.getCollectionsToday('KASARANI', dayUTCNoon, dayUTCNoon),
      cemesApi.getDisbursementsToday('KASARANI', dayUTCNoon, dayUTCNoon)
    ]);

    const cemesCollections = collectionsRes.success && Array.isArray(collectionsRes.data) ? collectionsRes.data : [];
    const cemesDisbursements = disbursementsRes.success && Array.isArray(disbursementsRes.data) ? disbursementsRes.data : [];

    const cemesCollectionsTotal = cemesCollections.reduce((sum, r) => sum + Number(r.transAmount || 0), 0);
    const cemesDisbursementsTotal = cemesDisbursements.reduce((sum, r) => sum + Number(r.disbursedAmount || r.transAmount || 0), 0);

    console.log(`✅ CEMES Collections: ${cemesCollections.length} records = KES ${cemesCollectionsTotal.toLocaleString()}`);
    console.log(`✅ CEMES Disbursements: ${cemesDisbursements.length} records = KES ${cemesDisbursementsTotal.toLocaleString()}`);

    // Calculate gaps
    const collectionsGap = cemesCollectionsTotal - d1CollectionsData.total;
    const disbursementsGap = cemesDisbursementsTotal - d1DisbursementsData.total;
    const collectionsGapPct = cemesCollectionsTotal > 0 ? (Math.abs(collectionsGap) / cemesCollectionsTotal) * 100 : 0;
    const disbursementsGapPct = cemesDisbursementsTotal > 0 ? (Math.abs(disbursementsGap) / cemesDisbursementsTotal) * 100 : 0;

    console.log('\n📊 COMPARISON RESULTS (D1 vs CEMES API)');
    console.log('═'.repeat(50));
    console.log(`📅 ${date} - KASARANI Branch:`);
    console.log(`   Collections: ${collectionsGapPct <= 5 ? '✅ PASS' : '❌ FAIL'} (${collectionsGapPct.toFixed(2)}% gap)`);
    console.log(`   Disbursements: ${disbursementsGapPct <= 5 ? '✅ PASS' : '❌ FAIL'} (${disbursementsGapPct.toFixed(2)}% gap)`);

    if (disbursementsGapPct <= 5) {
      console.log('\n🎉 KASARANI DISBURSEMENTS FIXED! Gap within tolerance.');
    } else {
      console.log(`\n⚠️  Still ${disbursementsGapPct.toFixed(1)}% gap (KES ${disbursementsGap.toLocaleString()} missing)`);
    }

    // Show actual vs target
    console.log('\n🎯 FIX IMPACT:');
    console.log(`   Before: KES 0`);  
    console.log(`   After: KES ${Number(d1DisbursementsData.total).toLocaleString()}`);
    console.log(`   Target: KES ${cemesDisbursementsTotal.toLocaleString()}`);
    console.log(`   Progress: ${d1DisbursementsData.total > 0 ? ((d1DisbursementsData.total / cemesDisbursementsTotal) * 100).toFixed(1) : 0}%`);

  } catch (error) {
    console.error('❌ Comparison failed:', error);
  }
}

compareKasaraniD1();
