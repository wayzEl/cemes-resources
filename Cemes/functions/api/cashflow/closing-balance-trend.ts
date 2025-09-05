// Closing Balance Trend API endpoint for mybranch dashboard charts
import { neon } from '@neondatabase/serverless';
import { 
  resolveEntityUnit, 
  getProxyCollectionsData, 
  getProxyDisbursementsData, 
  getWithdrawalsData,
  groupTransactionsByDate,
  getAdminOpeningBalance,
  getAdminClosingBalance 
} from '../../_shared/cashflow';

interface Env {
  DATABASE_URL: string;
  POSTGRES_URL: string;
}

interface TrendDataPoint {
  date: string;
  closingBalance: number;
  openingBalance: number;
  collections: number;
  disbursements: number;
  withdrawals: number;
  charges: number;
  netFlow: number;
}

interface TrendResponse {
  success: boolean;
  data?: {
    branch: string;
    entityUnit: number;
    dateRange: {
      startDate: string;
      endDate: string;
    };
    trend: TrendDataPoint[];
    summary: {
      totalDays: number;
      startingBalance: number;
      endingBalance: number;
      totalNetFlow: number;
    };
  };
  error?: string;
}

export const onRequestGet = async (context: { request: Request; env: Env }) => {
  try {
    const { searchParams } = new URL(context.request.url);
    const branch = searchParams.get('branch');
    const startDate = searchParams.get('startDate');
    const endDate = searchParams.get('endDate');
    const days = searchParams.get('days'); // Alternative: last N days
    const baseUrl = searchParams.get('baseUrl') || 'https://mybranch.cemesportal.com';

    if (!branch) {
      return new Response(JSON.stringify({ 
        success: false, 
        error: 'Missing required parameter: branch' 
      }), { 
        status: 400, 
        headers: { 'Content-Type': 'application/json' } 
      });
    }

    const sql = neon(context.env.DATABASE_URL || context.env.POSTGRES_URL);
    
    // Resolve entityUnit
    const entityOverride = searchParams.get('entityUnit');
    const entityUnit = await resolveEntityUnit(branch, sql, baseUrl, entityOverride || undefined);
    
    // Determine trend date range first to get correct baseline date
    let calculatedStartDate: string;
    let calculatedEndDate: string;

    if (startDate && endDate) {
      calculatedStartDate = startDate;
      calculatedEndDate = endDate;
    } else if (days) {
      const numDays = parseInt(days, 10);
      const today = new Date();
      const start = new Date(today);
      start.setDate(today.getDate() - numDays + 1);
      calculatedStartDate = start.toISOString().slice(0, 10);
      calculatedEndDate = today.toISOString().slice(0, 10);
    } else {
      // Default: show trend from yesterday to today
      const today = new Date();
      const yesterday = new Date(today);
      yesterday.setDate(today.getDate() - 1);
      calculatedStartDate = yesterday.toISOString().slice(0, 10);
      calculatedEndDate = today.toISOString().slice(0, 10);
    }

    // For trend start date, we need the opening balance (previous day's closing balance)
    const prevDate = new Date(calculatedStartDate);
    prevDate.setDate(prevDate.getDate() - 1);
    const prevDateStr = prevDate.toISOString().slice(0, 10);
    
    let baselineOb = 0;
    let effectiveDateUsed = prevDateStr;
    
    // Get admin closing balance for the day before trend start - this becomes our opening balance
    const adminCbResult = await getAdminClosingBalance(branch, entityUnit, prevDateStr, sql);
    baselineOb = adminCbResult.amount;
    effectiveDateUsed = adminCbResult.effectiveDate;


    const startingOb = baselineOb;

    // Fetch transaction data
    const [collections, disbursements, withdrawals] = await Promise.all([
      getProxyCollectionsData(entityUnit, calculatedStartDate, calculatedEndDate, baseUrl),
      getProxyDisbursementsData(entityUnit, calculatedStartDate, calculatedEndDate, baseUrl),
      getWithdrawalsData(entityUnit, branch, calculatedStartDate, calculatedEndDate, sql, baseUrl)
    ]);

    // Group by date
    const grouped = groupTransactionsByDate(collections, disbursements, withdrawals);

    // Generate date range
    const start = new Date(calculatedStartDate);
    const end = new Date(calculatedEndDate);
    const dates: string[] = [];
    for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
      dates.push(d.toISOString().slice(0, 10));
    }

    // Compute trend data with proper rolling balance logic
    const trend: TrendDataPoint[] = [];
    let runningBalance = startingOb;

    for (let i = 0; i < dates.length; i++) {
      const date = dates[i];
      const dayData = grouped[date] || { 
        collections: 0, 
        disbursements: 0, 
        disbCharges: 0, 
        withdrawals: 0, 
        wdCharges: 0 
      };
      
      const charges = dayData.disbCharges + dayData.wdCharges;
      const netFlow = dayData.collections - dayData.disbursements - dayData.withdrawals - charges;
      
      // Opening balance: use previous day's closing balance or initial admin OB
      const openingBalance = i === 0 ? startingOb : trend[i - 1].closingBalance;
      const closingBalance = openingBalance + netFlow;

      trend.push({
        date,
        openingBalance,
        closingBalance,
        collections: dayData.collections,
        disbursements: dayData.disbursements,
        withdrawals: dayData.withdrawals,
        charges,
        netFlow
      });

      runningBalance = closingBalance; // Track for summary
    }

    const response: TrendResponse = {
      success: true,
      data: {
        branch,
        entityUnit,
        dateRange: {
          startDate: calculatedStartDate,
          endDate: calculatedEndDate
        },
        trend,
        summary: {
          totalDays: trend.length,
          startingBalance: startingOb,
          endingBalance: runningBalance,
          totalNetFlow: trend.reduce((sum, day) => sum + day.netFlow, 0)
        }
      }
    };

    return new Response(JSON.stringify(response), {
      headers: { 
        'Content-Type': 'application/json',
        'Cache-Control': 'max-age=300', // 5 minute cache
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type'
      }
    });

  } catch (error) {
    console.error('Closing balance trend API error:', error);
    return new Response(JSON.stringify({ 
      success: false, 
      error: error instanceof Error ? error.message : 'Internal server error' 
    }), { 
      status: 500, 
      headers: { 'Content-Type': 'application/json' } 
    });
  }
};
