#!/usr/bin/env node
import 'dotenv/config';
import { neon } from '@neondatabase/serverless';
import fs from 'fs/promises';

const ORIGIN = process.env.LOCAL_ORIGIN || process.env.ORIGIN || 'https://mybranch.cemesportal.com';
const EXTERNAL_ORIGIN = process.env.EXTERNAL_ORIGIN || 'https://api.cemesportal.com';
const INVESTOR_ID = process.env.INVESTOR_ID || '33906';

function toISO(d) { return new Date(d).toISOString().split('T')[0]; }
function delay(ms) { return new Promise(r => setTimeout(r, ms)); }

function daysArray(startISO, endISO) {
  const out = [];
  const s = new Date(startISO);
  const e = new Date(endISO);
  for (let d = new Date(s); d <= e; d.setDate(d.getDate() + 1)) {
    out.push(toISO(d));
  }
  return out;
}

function normalizeBranchName(name) {
  return String(name || '').trim().toUpperCase();
}

function withTimeout(promise, ms = 15000, label = '') {
  let t;
  return Promise.race([
    promise,
    new Promise((_, rej) => {
      t = setTimeout(() => rej(new Error(`timeout after ${ms}ms${label ? ` (${label})` : ''}`)), ms);
    })
  ]).finally(() => { if (t) clearTimeout(t); });
}

async function parseJsonWithTimeout(resp, label, timeoutMs = 20000) {
  try {
    console.log(`PARSE start ${label}`);
    const text = await withTimeout(resp.text(), timeoutMs, `read body ${label}`);
    const bytes = text ? Buffer.byteLength(text, 'utf8') : 0;
    console.log(`BODY ${label}: ${bytes} bytes`);
    if (!text) return [];
    try {
      const json = JSON.parse(text);
      if (Array.isArray(json)) return json;
      if (json && Array.isArray(json.data)) return json.data;
      return [];
    } catch (e) {
      console.warn(`JSON parse failed ${label}:`, e?.message || e);
      return [];
    }
  } catch (e) {
    console.warn(`PARSE timeout/error ${label}:`, e?.message || e);
    return [];
  }
}

async function fetchWithRetry(url, options = {}, retries = 2, retryDelayMs = 600) {
  let attempt = 0;
  // eslint-disable-next-line no-constant-condition
  while (true) {
    try {
      const resp = await fetch(url, {
        // default a network timeout if not provided
        signal: AbortSignal.timeout(30000),
        ...options,
      });
      if (resp.ok) return resp;
      const status = resp.status;
      console.warn(`fetchWithRetry: non-OK status ${status} for ${url}`);
      if ((status >= 500 && status < 600) || status === 429) {
        if (attempt < retries) {
          console.warn(`fetchWithRetry: retrying attempt ${attempt + 1} after ${retryDelayMs * Math.pow(2, attempt)}ms`);
          await delay(retryDelayMs * Math.pow(2, attempt));
          attempt++;
          continue;
        }
      }
      return resp;
    } catch (e) {
      if (attempt < retries) {
        console.warn(`fetchWithRetry: network error '${e?.message || e}', retrying attempt ${attempt + 1}`);
        await delay(retryDelayMs * Math.pow(2, attempt));
        attempt++;
        continue;
      }
      throw e;
    }
  }
}

async function fetchBranches() {
  // Use internal endpoint
  try {
    console.log(`Fetching branches from ${ORIGIN}/api/branches/cemes-branches ...`);
    const resp = await fetch(`${ORIGIN}/api/branches/cemes-branches`, { signal: AbortSignal.timeout(15000) });
    if (resp.ok) {
      const data = await resp.json();
      const list = Array.isArray(data?.branches) ? data.branches.map(b => String(b?.name || '')).filter(Boolean) : [];
      const unique = Array.from(new Set(list)).sort();
      console.log(`Fetched ${unique.length} branches`);
      if (unique.length) return unique;
    }
  } catch (e) {
    console.error('Failed to fetch branches:', e?.message || e);
  }
  throw new Error('Failed to fetch branches from /api/branches/cemes-branches');
}

// Fetch canonical mapping of normalized branch name -> entityUnit from internal endpoint
async function fetchBranchUnits() {
  try {
    console.log(`Fetching branch entity units from ${ORIGIN}/api/branches/cemes-branches ...`);
    const resp = await fetch(`${ORIGIN}/api/branches/cemes-branches`, { signal: AbortSignal.timeout(15000) });
    if (resp.ok) {
      const data = await resp.json();
      const list = Array.isArray(data?.branches) ? data.branches : [];
      const map = {};
      for (const b of list) {
        const name = String(b?.name || b?.branchName || '').trim();
        if (!name) continue;
        // only trust explicitly provided entityUnit fields
        const euRaw = b?.entityUnit ?? b?.entity_unit;
        const eu = Number(euRaw);
        if (Number.isFinite(eu) && eu > 0) {
          map[normalizeBranchName(name)] = eu;
        }
      }
      const count = Object.keys(map).length;
      console.log(`Fetched entityUnit for ${count} branches`);
      return map;
    }
  } catch (e) {
    console.warn('Failed to fetch branch entity units:', e?.message || e);
  }
  return {};
}

// Normalize branch and fill entityUnit from canonical map when missing. Warn on mismatches.
function prepareRows(rows, branch, canonicalMap) {
  const normBranch = normalizeBranchName(branch);
  const out = [];
  let warned = false;
  for (const r of Array.isArray(rows) ? rows : []) {
    const rb = normalizeBranchName(r?.branchName || branch);
    const copy = { ...r, branchName: rb };
    const canonicalEU = canonicalMap?.[rb];
    if ((!copy.entityUnit || Number(copy.entityUnit) === 0) && Number.isFinite(canonicalEU)) {
      copy.entityUnit = canonicalEU;
    } else if (Number.isFinite(canonicalEU) && Number(copy.entityUnit) !== canonicalEU && !warned) {
      console.warn(`entityUnit mismatch for branch ${rb}: row=${copy.entityUnit} canonical=${canonicalEU}`);
      warned = true; // only warn once per branch batch to reduce noise
    }
    out.push(copy);
  }
  return out;
}

function progressRenderer(total) {
  let processed = 0;
  const width = 40;
  return {
    tick(label) {
      processed++;
      const ratio = total ? processed / total : 1;
      const filled = Math.round(ratio * width);
      const bar = `[${'#'.repeat(filled)}${'.'.repeat(width - filled)}]`;
      const pct = (ratio * 100).toFixed(1).padStart(5);
      const info = label ? ` ${label}` : '';
      process.stderr.write(`\r${bar} ${pct}% (${processed}/${total})${info}   `);
      if (processed === total) process.stderr.write('\n');
    }
  };
}

async function insertCollections(sql, rows) {
  // Batch insert for speed
  const batchSize = 500;
  let inserted = 0;
  const total = rows.length;
  for (let i = 0; i < total; i += batchSize) {
    const batch = rows.slice(i, i + batchSize).filter(r => r?.branchName && (r?.transAmount || r?.trans_time));
    if (!batch.length) continue;
    const values = [];
    const placeholders = batch.map((r, idx) => {
      const base = idx * 8;
      // Use ISO timestamp string from API for trans_time (DB expects timestamp without time zone)
      const transTimeISO = new Date(r.transTime || r.transDate || r.trans_time || Date.now()).toISOString();
      values.push(
        Number(r.entityUnit || 0),
        r.ro || '',
        normalizeBranchName(r.branchName),
        Number(r.transAmount || 0),
        transTimeISO,
        r.loanId || null,
        new Date().toISOString(),
        `external-api-${Date.now()}-${Math.random().toString(36).slice(2,10)}`
      );
      return `($${base + 1},$${base + 2},$${base + 3},$${base + 4},$${base + 5},$${base + 6},$${base + 7},$${base + 8})`;
    }).join(',');
    const q = `
      INSERT INTO collections (
        entity_unit, ro, branch_name, trans_amount,
        trans_time, loan_id, date_stored, api_sync_id
      ) VALUES ${placeholders}
    `;
    try {
      await withTimeout(sql(q, values), 30000, `bulk insert collections (${batch.length})`);
      inserted += batch.length;
      if (inserted % 100 === 0 || inserted === total) {
        console.log(`insertCollections progress: ${inserted}/${total}`);
      }
    } catch (e) {
      console.error('insertCollections batch error:', e?.message || e);
    }
  }
  return inserted;
}

async function insertDisbursements(sql, rows) {
  // Batch insert for speed
  const batchSize = 500;
  let inserted = 0;
  const total = rows.length;
  for (let i = 0; i < total; i += batchSize) {
    const batch = rows.slice(i, i + batchSize).filter(r => r?.branchName && (r?.disbursedAmount || r?.transAmount));
    if (!batch.length) continue;
    const values = [];
    const placeholders = batch.map((r, idx) => {
      const base = idx * 11;
      // Use ISO timestamp strings for timestamp columns
      const transTimeISO = new Date(r.transTime || r.transDate || r.disbursmentDate || Date.now()).toISOString();
      const disbursedDateISO = r.disbursmentDate ? new Date(r.disbursmentDate).toISOString() : new Date(transTimeISO).toISOString();
      values.push(
        Number(r.entityUnit || 0),
        r.ro || '',
        normalizeBranchName(r.branchName),
        Number(r.transAmount || r.disbursedAmount || 0),
        transTimeISO,
        r.loanId || null,
        Number(r.disbursedAmount || r.transAmount || 0),
        Number(r.mpesaCharges || 0),
        disbursedDateISO,
        new Date().toISOString(),
        `external-api-${Date.now()}-${Math.random().toString(36).slice(2,10)}`
      );
      return `($${base + 1},$${base + 2},$${base + 3},$${base + 4},$${base + 5},$${base + 6},$${base + 7},$${base + 8},$${base + 9},$${base + 10},$${base + 11})`;
    }).join(',');
    const q = `
      INSERT INTO disbursements (
        entity_unit, ro, branch_name, trans_amount, trans_time,
        loan_id, disbursed_amount, mpesa_charges, disbursment_date,
        date_stored, api_sync_id
      ) VALUES ${placeholders}
    `;
    try {
      await withTimeout(sql(q, values), 30000, `bulk insert disbursements (${batch.length})`);
      inserted += batch.length;
      if (inserted % 100 === 0 || inserted === total) {
        console.log(`insertDisbursements progress: ${inserted}/${total}`);
      }
    } catch (e) {
      console.error('insertDisbursements batch error:', e?.message || e);
    }
  }
  return inserted;
}

async function repopulate({ startISO, endISO, branchesFilter }) {
  const POSTGRES_URL = process.env.POSTGRES_URL || process.env.DATABASE_URL;
  if (!POSTGRES_URL) throw new Error('Missing POSTGRES_URL/DATABASE_URL');
  const sql = neon(POSTGRES_URL);

  const branches = branchesFilter && branchesFilter.length ? branchesFilter : await fetchBranches();
  const canonical = await fetchBranchUnits();
  const allDays = daysArray(startISO, endISO);

  const totalSteps = branches.length * allDays.length;
  const progress = progressRenderer(totalSteps);
  console.log(`Starting repopulation for ${branches.length} branches x ${allDays.length} days = ${totalSteps} steps`);

  for (const day of allDays) {
    for (const branch of branches) {
      try {
        const makeUrl = (path) => {
          const u = new URL(`${EXTERNAL_ORIGIN}${path}`);
          u.searchParams.set('startDate', day);
          u.searchParams.set('endDate', day);
          u.searchParams.set('branchName', branch);
          u.searchParams.set('investorId', INVESTOR_ID);
          return u.toString();
        };
        console.log(`FETCH ${day} ${branch}: CollectionsToday & DisbursementsToday`);
        const [colsResp, disbResp] = await Promise.all([
          fetchWithRetry(makeUrl('/api/Franchise/CollectionsToday'), { method: 'POST', body: '', headers: { 'accept': '*/*' } }, 2, 600),
          fetchWithRetry(makeUrl('/api/Franchise/DisbursementsToday'), { method: 'POST', body: '', headers: { 'accept': '*/*' } }, 2, 600)
        ]);
        console.log(`RESP ${day} ${branch}: cols=${colsResp.status} disb=${disbResp.status}`);

        if (colsResp.ok) {
          const cols = await parseJsonWithTimeout(colsResp, `cols ${day} ${branch}`, 20000);
          const colsForBranch = Array.isArray(cols)
            ? cols.filter(r => normalizeBranchName(r?.branchName) === normalizeBranchName(branch))
            : [];
          const preparedCols = prepareRows(colsForBranch, branch, canonical);
          const colsLen = preparedCols.length;
          let insCols = 0;
          if (colsLen) {
            console.log(`INS collections start ${day} ${branch}: ${colsLen} rows (filtered from ${Array.isArray(cols) ? cols.length : 0})`);
            insCols = await insertCollections(sql, preparedCols);
          }
          console.log(`DATA ${day} ${branch}: collections fetched=${Array.isArray(cols) ? cols.length : 0} filtered=${colsLen} inserted=${insCols}`);
        }
        if (disbResp.ok) {
          const disb = await parseJsonWithTimeout(disbResp, `disb ${day} ${branch}`, 60000);
          const disbForBranch = Array.isArray(disb)
            ? disb.filter(r => normalizeBranchName(r?.branchName) === normalizeBranchName(branch))
            : [];
          const preparedDisb = prepareRows(disbForBranch, branch, canonical);
          const disbLen = preparedDisb.length;
          let insDisb = 0;
          if (disbLen) {
            console.log(`INS disbursements start ${day} ${branch}: ${disbLen} rows (filtered from ${Array.isArray(disb) ? disb.length : 0})`);
            insDisb = await insertDisbursements(sql, preparedDisb);
          }
          console.log(`DATA ${day} ${branch}: disbursements fetched=${Array.isArray(disb) ? disb.length : 0} filtered=${disbLen} inserted=${insDisb}`);
        }
      } catch (e) {
        console.error(`Error on ${day} ${branch}:`, e?.message || e);
      } finally {
        progress.tick(`${day} ${branch}`);
        await delay(120);
      }
    }
  }
}

async function main() {
  const startISO = process.env.START_DATE || '2025-08-18';
  const endISO = process.env.END_DATE || toISO(new Date());
  const branchFilter = process.env.BRANCH ? [process.env.BRANCH] : [];

  console.log('Repopulating range:', startISO, 'to', endISO);
  await repopulate({ startISO, endISO, branchesFilter: branchFilter });
  console.log('Repopulation completed.');
}

main().catch((e) => { console.error(e); process.exit(1); });
