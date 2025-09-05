// Shared cashflow utilities for proxy endpoint calculations
import { neon } from '@neondatabase/serverless';

// Normalize branch names for matching
function normalizeName(s: string | null | undefined): string {
  return String(s || '')
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .replace(/[^A-Z0-9 ]/g, '')
    .trim();
}

// Best-effort CSV parsing for branches endpoint fallback
// Expected headers may include: name, branch, branch_name, entityUnit, entity_unit, unit, entity
function parseBranchesCSV(text: string): Array<{ name: string; entityUnit: number }> {
  if (!text) return [];
  const lines = text.split(/\r?\n/).filter(l => l.trim().length > 0);
  if (lines.length < 2) return [];
  const header = lines[0].split(',').map(h => h.trim().replace(/^"|"$/g, '').toLowerCase());
  const nameIdx = [
    header.indexOf('name'),
    header.indexOf('branch'),
    header.indexOf('branch_name'),
  ].find(i => i >= 0) ?? -1;
  const unitIdx = [
    header.indexOf('entityunit'),
    header.indexOf('entity_unit'),
    header.indexOf('unit'),
    header.indexOf('entity'),
  ].find(i => i >= 0) ?? -1;
  if (nameIdx < 0 || unitIdx < 0) return [];
  const out: Array<{ name: string; entityUnit: number }> = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(',').map(c => c.trim().replace(/^"|"$/g, ''));
    const nm = cols[nameIdx];
    const un = Number(cols[unitIdx]);
    if (nm && Number.isFinite(un)) out.push({ name: nm, entityUnit: un });
  }
  return out;
}

// Safely convert various date-like inputs to YYYY-MM-DD or return null if invalid
function toISODate(input: any): string | null {
  const d = new Date(input);
  if (!(d instanceof Date) || isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
}

// Resolve entityUnit for a branch using DB first, then proxy branches endpoint
export async function resolveEntityUnit(
  branchName: string, 
  sql: any, 
  baseUrl = 'https://mybranch.cemesportal.com',
  envOverride?: string
): Promise<number> {
  // Check for environment override first
  if (envOverride && Number.isFinite(Number(envOverride))) {
    return Number(envOverride);
  }
  
  const target = normalizeName(branchName);

  // Try DB with multiple strategies
  try {
    const rows = await sql`SELECT name, entity_unit FROM branches`;
    if (Array.isArray(rows) && rows.length) {
      const enhanced = rows.map((r: any) => ({ 
        name: r.name, 
        unit: Number(r.entity_unit), 
        norm: normalizeName(r.name) 
      })).filter(r => Number.isFinite(r.unit));
      
      let hit = enhanced.find(r => r.norm === target) ||
                enhanced.find(r => r.norm.startsWith(target)) ||
                enhanced.find(r => target.startsWith(r.norm)) ||
                enhanced.find(r => r.norm.includes(target)) ||
                enhanced.find(r => target.includes(r.norm));
      if (hit) return hit.unit;
    }
  } catch (_) {
    // ignore and try HTTP fallback
  }

  // HTTP fallback
  try {
    const resp = await fetch(`${baseUrl}/api/branches/cemes-branches`, {
      headers: { Accept: 'application/json, text/csv;q=0.9, */*;q=0.8' },
      signal: AbortSignal.timeout(30000)
    });
    if (resp.ok) {
      const contentType = String(resp.headers.get('content-type') || '').toLowerCase();
      const bodyText = await resp.text();
      let rawList: any[] = [];
      try {
        const parsed = bodyText ? JSON.parse(bodyText) : null;
        rawList = Array.isArray(parsed)
          ? parsed
          : (parsed && Array.isArray((parsed as any).branches))
            ? (parsed as any).branches
            : [];
      } catch {
        // Not JSON — try CSV
        if (contentType.includes('csv') || /\n/.test(bodyText)) {
          rawList = parseBranchesCSV(bodyText);
        }
      }

      if (Array.isArray(rawList) && rawList.length) {
        const enhanced = rawList.map((b: any) => ({
          name: b.name ?? b.branch ?? b.branch_name,
          unit: Number(b.entityUnit ?? b.entity_unit ?? b.unit ?? b.entity),
          norm: normalizeName(b.name ?? b.branch ?? b.branch_name)
        })).filter(b => b.name && Number.isFinite(b.unit));

        let hit = enhanced.find(r => r.norm === target) ||
                  enhanced.find(r => r.norm.startsWith(target)) ||
                  enhanced.find(r => target.startsWith(r.norm)) ||
                  enhanced.find(r => r.norm.includes(target)) ||
                  enhanced.find(r => target.includes(r.norm));
        if (hit) return hit.unit;
      }
    }
  } catch (_) {}

  console.warn(`⚠️ Unable to resolve entityUnit for branch ${branchName}, returning 0`);
  return 0;
}

// Proxy collections via the same endpoint used by charts
export async function getProxyCollectionsData(
  entityUnit: number, 
  startDate: string, 
  endDate: string, 
  baseUrl = 'https://mybranch.cemesportal.com',
  investorId = '33906'
): Promise<any[]> {
  const qs = new URLSearchParams({
    investorId: String(investorId),
    branch: String(entityUnit),
    startDate,
    endDate,
  });
  const url = `${baseUrl}/api/cemes/collections-today?${qs.toString()}`;
  const res = await fetch(url, { method: 'GET', signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`Proxy collections failed: ${res.status}`);
  const data = await res.json();
  return Array.isArray(data) ? data : Array.isArray(data?.data) ? data.data : Array.isArray(data?.result) ? data.result : [];
}

// Proxy disbursements via the same endpoint used by charts
export async function getProxyDisbursementsData(
  entityUnit: number, 
  startDate: string, 
  endDate: string, 
  baseUrl = 'https://mybranch.cemesportal.com'
): Promise<any[]> {
  const qs = new URLSearchParams({
    investorId: '33906',
    branch: String(entityUnit),
    startDate,
    endDate,
  });
  const url = `${baseUrl}/api/cemes/disbursements-today?${qs.toString()}`;
  const res = await fetch(url, { method: 'GET', signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`Proxy disbursements failed: ${res.status}`);
  const data = await res.json();
  return Array.isArray(data) ? data : Array.isArray(data?.data) ? data.data : Array.isArray(data?.result) ? data.result : [];
}

// Withdrawals: try proxy, then DB for historical windows
export async function getWithdrawalsData(
  entityUnit: number, 
  branchName: string, 
  startDate: string, 
  endDate: string, 
  sql: any, 
  baseUrl = 'https://mybranch.cemesportal.com'
): Promise<any[]> {
  try {
    const url = `${baseUrl}/api/cemes/withdrawals-hybrid`;
    const res = await fetch(url, { signal: AbortSignal.timeout(30000) });
    if (res.ok) {
      const data = await res.json();
      const list = Array.isArray(data) ? data : Array.isArray(data?.data) ? data.data : Array.isArray(data?.result) ? data.result : [];
      // Filter by date range and entityUnit/branchName
      return list.filter((w: any) => {
        const wDate = new Date(w?.createDate || w?.dateTime || w?.date || w?.createdAt);
        if (!(wDate instanceof Date) || isNaN(wDate.getTime())) return false;
        const iso = wDate.toISOString().slice(0,10);
        if (iso < startDate || iso > endDate) return false;
        const unit = Number(w?.entityUnit);
        const bname = String(w?.branchName || '').toUpperCase();
        return (Number.isFinite(unit) && unit === Number(entityUnit)) || (bname === String(branchName).toUpperCase());
      });
    }
  } catch (_) {}
  
  // DB fallback
  try {
    const rows = await sql`
      SELECT 
        create_date::date as date,
        amount,
        mpesa_charges as charges
      FROM withdrawals
      WHERE entity_unit = ${entityUnit}
        AND create_date::date >= ${startDate}::date
        AND create_date::date <= ${endDate}::date
    `;
    return rows || [];
  } catch (_) {
    return [];
  }
}

// Group transactions by date and compute daily totals
export function groupTransactionsByDate(
  collections: any[], 
  disbursements: any[], 
  withdrawals: any[]
): Record<string, { collections: number; disbursements: number; disbCharges: number; withdrawals: number; wdCharges: number }> {
  const grouped: Record<string, any> = {};

  // Prefer explicit YYYY-MM-DD strings from payloads to avoid timezone shifts.
  // Falls back to toISODate parsing only when necessary.
  function extractDate(obj: any, candidates: string[]): string | null {
    for (const key of candidates) {
      const v = (obj as any)?.[key];
      if (typeof v === 'string' && /\d{4}-\d{2}-\d{2}/.test(v)) {
        // Use the first 10 chars which represent YYYY-MM-DD
        return v.slice(0, 10);
      }
    }
    // Fallback: try parsing known fields as Date objects
    for (const key of candidates) {
      const v = (obj as any)?.[key];
      if (v) {
        const iso = toISODate(v);
        if (iso) return iso;
      }
    }
    return null;
  }

  // Process collections
  collections.forEach((t: any) => {
    const date = extractDate(t, ['date', 'transDate', 'dateTime', 'transTime', 'createdAt']);
    if (!date) return; // skip invalid dates
    if (!grouped[date]) grouped[date] = { collections: 0, disbursements: 0, disbCharges: 0, withdrawals: 0, wdCharges: 0 };
    const amt = Number(t?.transAmount || t?.transactionAmount || t?.amountCollected || t?.amount || t?.value || 0);
    if (Number.isFinite(amt)) grouped[date].collections += amt;
  });

  // Process disbursements
  disbursements.forEach((d: any) => {
    const date = extractDate(d, ['disbursmentDate', 'disbursementDate', 'date', 'dateTime', 'transTime', 'createdAt']);
    if (!date) return; // skip invalid dates
    if (!grouped[date]) grouped[date] = { collections: 0, disbursements: 0, disbCharges: 0, withdrawals: 0, wdCharges: 0 };
    const amt = Number(d?.disbursedAmount || d?.transAmount || d?.amount || d?.value || 0);
    const ch = Number(d?.mpesaCharges || d?.charges || d?.transactionCharges || 0);
    if (Number.isFinite(amt)) grouped[date].disbursements += amt;
    if (Number.isFinite(ch)) grouped[date].disbCharges += ch;
  });

  // Process withdrawals
  withdrawals.forEach((w: any) => {
    const date = extractDate(w, ['createDate', 'date', 'dateTime', 'createdAt']);
    if (!date) return; // skip invalid dates
    if (!grouped[date]) grouped[date] = { collections: 0, disbursements: 0, disbCharges: 0, withdrawals: 0, wdCharges: 0 };
    const amt = Number(w?.amount || 0);
    const ch = Number(w?.mpesa_charges || w?.mpesaCharges || w?.charges || w?.transactionCharges || 0);
    if (Number.isFinite(amt)) grouped[date].withdrawals += amt;
    if (Number.isFinite(ch)) grouped[date].wdCharges += ch;
  });

  return grouped;
}

// Get admin closing balance for a branch - finds closest effective date <= requested date
// Admin sets "closing balance" for a specific date, which becomes next day's opening balance
export async function getAdminClosingBalance(
  branchName: string, 
  entityUnit: number, 
  requestedDate: string, 
  sql: any
): Promise<{ amount: number; effectiveDate: string }> {
  try {
    // Find the most recent closing balance where effective_date <= requestedDate
    // Admin sets "CB for 2025-08-25" which becomes "OB for 2025-08-26"
    const rows = await sql`
      SELECT amount, effective_date::date as effective_date
      FROM opening_balances 
      WHERE (UPPER(branch_name) = ${branchName.toUpperCase()} OR entity_unit = ${entityUnit})
        AND effective_date::date <= ${requestedDate}::date
      ORDER BY effective_date::date DESC, created_at DESC
      LIMIT 1
    `;
    
    if (rows && rows.length > 0) {
      const amount = Number(rows[0].amount) || 0;
      const effectiveDate = new Date(rows[0].effective_date).toISOString().slice(0, 10);
      console.log(`🎯 Found admin CB for ${branchName}: ${amount} (effective from ${effectiveDate})`);
      return { amount, effectiveDate };
    }
    
    console.warn(`⚠️ No admin closing balance found for ${branchName} (entityUnit: ${entityUnit}) <= ${requestedDate}`);
    return { amount: 0, effectiveDate: requestedDate };
  } catch (error) {
    console.error('❌ getAdminClosingBalance error:', error);
    return { amount: 0, effectiveDate: requestedDate };
  }
}

// Legacy function for backward compatibility - now redirects to closing balance logic
export async function getAdminOpeningBalance(
  branchName: string, 
  entityUnit: number, 
  requestedDate: string, 
  sql: any
): Promise<{ amount: number; effectiveDate: string }> {
  // For opening balance requests, we need the previous day's closing balance
  const prevDate = new Date(requestedDate);
  prevDate.setDate(prevDate.getDate() - 1);
  const prevDateStr = prevDate.toISOString().slice(0, 10);
  
  return getAdminClosingBalance(branchName, entityUnit, prevDateStr, sql);
}
