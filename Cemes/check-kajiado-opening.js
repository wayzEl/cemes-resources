#!/usr/bin/env node

/**
 * Verify KAJIADO opening balance by cascading from effective date using local backfill JSONs
 * Formula per day:
 *   netCashFlow = collections - disbursements - withdrawals - transactionCharges
 *   charges = mpesa_charges from disbursements + withdrawals
 * Opening balance for next day = previous day's closing balance
 */

const fs = require('fs');
const path = require('path');

const BRANCH_NAME = 'KAJIADO';
const ENTITY_UNIT = 28; // from dynamic API mapping
const EFFECTIVE_DATE = '2025-06-23';
// Admin-set opening balance from scripts/backups for KAJIADO on 2025-06-23
const EFFECTIVE_OPENING_BALANCE = 1092446.03;

const DATA_DIR = path.join(__dirname, 'temp_backfill_data');

function toDateOnly(dateStr) {
  return dateStr.split('T')[0];
}

function* dateRange(start, end) {
  const d = new Date(start);
  const e = new Date(end);
  while (d <= e) {
    yield d.toISOString().split('T')[0];
    d.setDate(d.getDate() + 1);
  }
}

function readJson(filePath) {
  try {
    const content = fs.readFileSync(filePath, 'utf-8');
    return JSON.parse(content);
  } catch (e) {
    return null;
  }
}

function sumCollections(data) {
  if (!data) return 0;
  const items = Array.isArray(data) ? data : data.collections || [];
  return items
    .filter(r => (r.branchName === BRANCH_NAME) || (r.entityUnit === ENTITY_UNIT))
    .reduce((s, r) => s + Number(r.transAmount || 0), 0);
}

function sumDisbursements(data) {
  if (!data) return { disbursed: 0, charges: 0 };
  const items = Array.isArray(data) ? data : data.disbursements || [];
  return items
    .filter(r => (r.branchName === BRANCH_NAME) || (r.entityUnit === ENTITY_UNIT))
    .reduce((acc, r) => {
      acc.disbursed += Number(r.disbursedAmount ?? r.transAmount ?? 0);
      acc.charges += Number(r.mpesaCharges ?? 0);
      return acc;
    }, { disbursed: 0, charges: 0 });
}

function sumWithdrawals(data) {
  if (!data) return { amount: 0, charges: 0 };
  const items = Array.isArray(data) ? data : data.withdrawals || [];
  return items
    .filter(r => (r.branchName === BRANCH_NAME) || (r.entityUnit === ENTITY_UNIT))
    .reduce((acc, r) => {
      acc.amount += Number(r.amount ?? 0);
      acc.charges += Number(r.mpesaCharges ?? 0);
      return acc;
    }, { amount: 0, charges: 0 });
}

function computeDailyNet(filePath) {
  const data = readJson(filePath);
  if (!data) return 0;

  const collections = sumCollections(data);
  const { disbursed, charges: disbCharges } = sumDisbursements(data);
  const { amount: withdrawals, charges: wCharges } = sumWithdrawals(data);
  const charges = disbCharges + wCharges;
  const net = collections - disbursed - withdrawals - charges;
  return {
    collections,
    disbursed,
    withdrawals,
    charges,
    net,
  };
}

function main() {
  // Choose a target date within available local data (we have up to 2025-07-18)
  const TARGET_DATE = process.env.TARGET_DATE || '2025-07-19';

  // We will cascade from EFFECTIVE_DATE opening, applying per-day net from day+1 up to day before TARGET_DATE
  const startCascadeDate = new Date(EFFECTIVE_DATE);
  startCascadeDate.setDate(startCascadeDate.getDate() + 1);
  const endDate = new Date(TARGET_DATE);
  endDate.setDate(endDate.getDate() - 1);

  let balance = EFFECTIVE_OPENING_BALANCE;
  const daily = [];

  for (const ds of dateRange(startCascadeDate, endDate)) {
    const file = path.join(DATA_DIR, `${ds}.json`);
    const r = computeDailyNet(file);
    // If file missing, skip but still log
    if (!fs.existsSync(file)) {
      daily.push({ date: ds, missing: true });
      continue;
    }
    balance += r.net;
    daily.push({ date: ds, ...r, closing: balance });
  }

  console.log(`\nKAJIADO Opening Balance Verification`);
  console.log(`- Effective Date: ${EFFECTIVE_DATE}`);
  console.log(`- Effective Opening Balance: ${EFFECTIVE_OPENING_BALANCE.toFixed(2)}`);
  console.log(`- Target Date: ${TARGET_DATE}`);
  console.log(`- Days cascaded: ${daily.length}`);

  // Print last few days
  const tail = daily.slice(-5);
  if (tail.length > 0) {
    console.log(`\nRecent daily cascade (last ${tail.length} days):`);
    tail.forEach(d => {
      if (d.missing) {
        console.log(`  ${d.date}: MISSING FILE`);
      } else {
        console.log(`  ${d.date}: net=${d.net.toFixed(2)} | closing=${d.closing.toFixed(2)} (col=${d.collections.toFixed(2)} disb=${d.disbursed.toFixed(2)} wdr=${d.withdrawals.toFixed(2)} chg=${d.charges.toFixed(2)})`);
      }
    });
  }

  console.log(`\nComputed Opening Balance for ${TARGET_DATE}: ${balance.toFixed(2)}`);
  console.log(`Note: This should match the dynamic opening balance used for ${TARGET_DATE}.`);
}

main();



















