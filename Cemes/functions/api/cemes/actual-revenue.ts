import type { EventContext } from "@cloudflare/workers-types";

interface ROIncomeRecord {
  agentName: string;
  mtd: number;
  unitTitle: string;
  entityUnit: number;
}

// --- Dynamic branch resolution helpers ---
interface BranchItem { id: string; name: string; entityUnit: number; entity?: number }

async function fetchCanonicalBranches(origin: string): Promise<BranchItem[]> {
  const apiUrl = `${origin}/api/branches/cemes-branches`;
  const resp = await fetch(apiUrl, { signal: AbortSignal.timeout(30000) });
  if (!resp.ok) throw new Error(`Failed to load branches: ${resp.status}`);
  const data = await resp.json();
  return Array.isArray(data?.branches) ? data.branches : [];
}

function normalizeName(name: string) {
  return (name || "").trim().toLowerCase().replace(/\s+/g, " ");
}

function resolveBranchIdByName(branches: BranchItem[], branchName: string): number | null {
  const map = new Map(branches.map(b => [normalizeName(b.name), b.entityUnit]));
  return map.get(normalizeName(branchName)) ?? null;
}

// --- Helpers: robust numeric parsing for amounts from external API ---
function parseAmount(value: any): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (typeof value === 'string') {
    // Remove currency symbols and thousand separators, keep digits, minus and dot
    const cleaned = value.replace(/[^0-9.-]/g, '');
    const num = Number(cleaned);
    return Number.isFinite(num) ? num : 0;
  }
  return 0;
}

export async function onRequestGet({ request }: EventContext<any, any, any>): Promise<Response> {
  try {
    console.log('💰 Fetching RO month-to-date income data...');
    
    // Get branch filter from URL parameters
    const url = new URL(request.url);
    const branchFilter = url.searchParams.get('branch');
    const branchIdParam = url.searchParams.get('branchId');
    
    let roIncomeRecords: ROIncomeRecord[] = [];
    
    // Load canonical branches once
    const branches = await fetchCanonicalBranches(url.origin);

    // Priority 1: explicit branchId param
    if (branchIdParam) {
      const idNum = Number(branchIdParam);
      if (!Number.isFinite(idNum)) throw new Error('Invalid branchId');
      console.log(`📅 Fetching RO income for branchId=${idNum}`);
      const response = await fetch(`https://api.cemesportal.com/api/Cemes/GetFRANCHISEMonthToDateIncomePerBranchRO?BranchId=${idNum}`, {
        method: 'POST',
        headers: { 'Accept': 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
        signal: AbortSignal.timeout(60000),
      });
      if (!response.ok) throw new Error(`CEMES RO API failed: ${response.status} ${response.statusText}`);
      roIncomeRecords = await response.json();
      console.log(`📊 Received ${roIncomeRecords.length} RO income records for branchId=${idNum}`);
    }
    // Priority 2: branch name -> id via canonical list
    else if (branchFilter) {
      const resolvedId = resolveBranchIdByName(branches, branchFilter);
      if (!resolvedId) throw new Error(`Unknown branch name: ${branchFilter}`);
      console.log(`📅 Fetching RO income for branch: ${branchFilter} (ID: ${resolvedId})`);
      const response = await fetch(`https://api.cemesportal.com/api/Cemes/GetFRANCHISEMonthToDateIncomePerBranchRO?BranchId=${resolvedId}`, {
        method: 'POST',
        headers: { 'Accept': 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
        signal: AbortSignal.timeout(60000),
      });
      if (!response.ok) throw new Error(`CEMES RO API failed: ${response.status} ${response.statusText}`);
      roIncomeRecords = await response.json();
      console.log(`📊 Received ${roIncomeRecords.length} RO income records for ${branchFilter}`);
    }
    // Priority 3: no filter -> aggregate across ALL branches from canonical list
    else {
      console.log('📅 No specific branch selected - fetching data for ALL branches from canonical list');
      const branchIds = branches.map(b => b.entityUnit).filter((v, i, a) => Number.isFinite(v) && a.indexOf(v) === i);
      const promises = branchIds.map(async (entityUnit) => {
        try {
          const response = await fetch(`https://api.cemesportal.com/api/Cemes/GetFRANCHISEMonthToDateIncomePerBranchRO?BranchId=${entityUnit}` , {
            method: 'POST',
            headers: { 'Accept': 'application/json', 'Content-Type': 'application/json' },
            body: JSON.stringify({}),
            signal: AbortSignal.timeout(60000),
          });
          if (response.ok) {
            const data = await response.json();
            console.log(`✅ Fetched ${Array.isArray(data) ? data.length : 0} RO records for branch ${entityUnit}`);
            return Array.isArray(data) ? data : [];
          } else {
            console.warn(`⚠️ Failed to fetch data for branch ${entityUnit}: ${response.status}`);
            return [] as ROIncomeRecord[];
          }
        } catch (error) {
          console.warn(`⚠️ Error fetching data for branch ${entityUnit}:`, error);
          return [] as ROIncomeRecord[];
        }
      });
      const allBranchData = await Promise.all(promises);
      roIncomeRecords = allBranchData.flat();
      console.log(`📊 Aggregated ${roIncomeRecords.length} total RO income records from all branches`);
    }
    
    // --- Normalize response shape & fields ---
    const requestedId = Number(url.searchParams.get('branchId') || '');
    const asArray = Array.isArray(roIncomeRecords) ? roIncomeRecords : (roIncomeRecords ? [roIncomeRecords] : []);
    const normalized: ROIncomeRecord[] = asArray.map((r: any) => {
      // Common keys seen from external API variants
      const name = r.agentName ?? r.roName ?? r.name ?? r.AgentName ?? r.RO ?? '';
      const branchName = r.unitTitle ?? r.branchName ?? r.UnitTitle ?? r.Branch ?? '';
      const unitSource = (r.entityUnit ?? r.EntityUnit ?? (Number.isFinite(requestedId) ? requestedId : undefined));
      const unit = Number(unitSource ?? 0) || 0;
      const mtdValRaw = r.mtd ?? r.MTD ?? r.amount ?? r.Amount ?? r.total ?? r.Total ?? r.mtdAmount ?? 0;
      const mtdNum = parseAmount(mtdValRaw);
      return { agentName: String(name), unitTitle: String(branchName), entityUnit: unit, mtd: mtdNum } as ROIncomeRecord;
    });
    roIncomeRecords = normalized;

    // Calculate totals from all ROs
    const totalActualRevenue = roIncomeRecords.reduce((sum, record) => sum + (record.mtd || 0), 0);
    const uniqueBranches = new Set(roIncomeRecords.map(r => r.unitTitle)).size;
    const uniqueROs = roIncomeRecords.length;
    const monthlyAverage = totalActualRevenue / Math.max(1, new Date().getDate()); // MTD average

    // Group by branch for analysis
    const branchBreakdown = roIncomeRecords.reduce((acc, record) => {
      const branch = record.unitTitle;
      if (!acc[branch]) {
        acc[branch] = {
          branchName: branch,
          totalRevenue: 0,
          roCount: 0,
          entityUnit: record.entityUnit
        };
      }
      acc[branch].totalRevenue += record.mtd || 0;
      acc[branch].roCount++;
      return acc;
    }, {} as Record<string, any>);

    // Map RO performance directly from API response
    const roPerformance = roIncomeRecords.map((record, index) => ({
      id: index + 1,
      ro: record.agentName,
      totalRevenue: record.mtd || 0,
      branchName: record.unitTitle,
      entityUnit: record.entityUnit
    })).sort((a, b) => b.totalRevenue - a.totalRevenue);

    const dashboardData = {
      summary: {
        totalActualRevenue,
        totalRecords: roIncomeRecords.length,
        uniqueBranches,
        uniqueROs,
        monthlyAverage,
        period: branchFilter ? `Month-to-date (${branchFilter})` : 'Month-to-date (All Branches)',
        branchFilter: branchFilter || 'All Branches'
      },
      branchBreakdown: Object.values(branchBreakdown).sort((a: any, b: any) => b.totalRevenue - a.totalRevenue),
      roPerformance: roPerformance.slice(0, 10), // Top 10 ROs
      rawRecords: roIncomeRecords // Include all RO records
    };

    return new Response(JSON.stringify(dashboardData), {
      headers: { 
        "Content-Type": "application/json",
        "Cache-Control": "public, max-age=300" // Cache for 5 minutes
      },
    });

  } catch (error: any) {
    console.error('❌ Actual revenue error:', error);
    return new Response(JSON.stringify({ 
      error: "Failed to fetch actual revenue",
      message: error.message 
    }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}
