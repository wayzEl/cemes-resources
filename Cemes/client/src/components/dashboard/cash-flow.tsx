import React from "react";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Card, CardContent } from "../ui/card.js";
import { Button } from "../ui/button.js";
import { Badge } from "../ui/badge.js";
import { LoadingOverlay } from "../ui/loading-dots.js";
import { ArrowUp, ArrowDown, TrendingUp, TrendingDown, AlertTriangle, AlertCircle, CheckCircle, Calendar, BarChart3, LineChart as LineChartIcon } from "lucide-react";
import { LineChart, Line, XAxis, YAxis, CartesianGrid, ResponsiveContainer, Tooltip, BarChart, Bar, AreaChart, Area, Legend } from "recharts";
import LiveTransactionsTable from "./live-transactions-table.js";
import { useBranch } from "../../lib/branch-context.js";

// --- Type Definitions ---

interface CashFlowData {
  date: string;
  collections: number;
  disbursements: number;
  netCashFlow: number;
  closingBalance: number;
  // Optional fields used in processing historical+live combined data
  withdrawals?: number;
  transactionCharges?: number;
  openingBalance?: number;
}

interface LiveKPIs {
  collectionsToday: number;
  disbursementsToday: number;
  withdrawalsToday: number;
  transactionCharges: number;
  openingBalance: number;
  closingBalance: number;
  netCashFlow: number;
  branchName?: string;
  timestamp?: string;
  formula?: {
    description: string;
    calculation: string;
  };
}

// --- Helper Functions (moved outside component to avoid hoisting issues) ---

const toYYYYMMDD = (d: Date) => {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const toYYYYMM = (d: Date) => {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
};

const getISOWeek = (date: Date) => {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  d.setDate(d.getDate() + 4 - ((d.getDay() || 7)));
  const yearStart = new Date(d.getFullYear(), 0, 1);
  const diffDays = Math.floor((d.getTime() - yearStart.getTime()) / 86400000) + 1;
  const weekNo = Math.ceil(diffDays / 7);
  return { year: d.getFullYear(), week: weekNo };
};

const toYYYYW = (d: Date) => {
  const { year, week } = getISOWeek(d);
  return `${year}-W${week}`;
};

const weekStartISODate = (date: Date) => {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = d.getDay() || 7;
  if (day !== 1) d.setDate(d.getDate() - (day - 1));
  return toYYYYMMDD(d);
};

// --- Main Component ---

export default function CashFlow() {
  const [selectedPeriod, setSelectedPeriod] = useState('Daily');
  const [chartType, setChartType] = useState<'line' | 'bar' | 'area'>('line');
  const { selectedBranch } = useBranch();
  
  // --- Data Fetching using React Query ---

  const apiBaseUrl = (import.meta as any).env?.VITE_API_BASE_URL ?? '';
  const USE_MOCK_DATA = false; // Using real data from Neon database

  // Define date range and branch variables first
  const branchId = selectedBranch?.entityUnit;
  const computeRange = () => {
    const end = new Date();
    const start = new Date(end);
    if (selectedPeriod === 'Daily') start.setDate(end.getDate() - 6);
    else if (selectedPeriod === 'Weekly') start.setDate(end.getDate() - 28);
    else start.setDate(end.getDate() - 90);
    const fmt = (d: Date) => d.toISOString().slice(0, 10);
    return { startDate: fmt(start), endDate: fmt(end) };
  };
  const { startDate, endDate } = computeRange();

  const liveKpisUrl = USE_MOCK_DATA 
    ? `${apiBaseUrl}/api/cashflow/mock-live-kpis`
    : selectedBranch 
      ? `${apiBaseUrl}/api/cashflow/live-kpis?branch=${encodeURIComponent(selectedBranch.name)}`
      : `${apiBaseUrl}/api/cashflow/live-kpis`;
    
  const historicalUrl = USE_MOCK_DATA
    ? `${apiBaseUrl}/api/cashflow/mock-historical`
    : selectedBranch 
      ? `${apiBaseUrl}/api/cashflow/historical?period=${selectedPeriod.toLowerCase()}&branch=${encodeURIComponent(selectedBranch.name)}`
      : `${apiBaseUrl}/api/cashflow/historical?period=${selectedPeriod.toLowerCase()}`;

  const { data: liveKPIs, isLoading: isLoadingKPIs } = useQuery<LiveKPIs>({
    queryKey: ['live-kpis', selectedBranch?.name],
    queryFn: async () => {
      const response = await fetch(liveKpisUrl);
      if (!response.ok) {
        throw new Error(`Failed to fetch live KPIs: ${response.status}`);
      }
      return response.json();
    },
    refetchInterval: 30000,
    staleTime: 0,
  });

  // Withdrawals (external) for M-Pesa charges calculation - filtered by branch
  const { data: externalWithdrawals, isLoading: isLoadingWithdrawals } = useQuery<any[]>({
    queryKey: ['external-withdrawals', branchId],
    enabled: !!branchId,
    queryFn: async () => {
      const resp = await fetch(`${apiBaseUrl}/api/cemes/withdrawals-hybrid`);
      if (!resp.ok) throw new Error('Failed to fetch withdrawals');
      const allWithdrawals = await resp.json();
      
      // Filter to current branch only
      if (!Array.isArray(allWithdrawals)) return [];
      return allWithdrawals.filter((w: any) => {
        const wBranch = String(w?.branchName || '').trim().toUpperCase();
        const targetBranch = String(selectedBranch?.name || '').trim().toUpperCase();
        return wBranch === targetBranch;
      });
    },
    refetchInterval: 60000,
    staleTime: 0,
  });

  // Disbursements (external) — mirror Collections setup using DisbursementsToday proxy
  const { data: externalDisbursements, isLoading: isLoadingDisb, isFetching: isFetchingDisb } = useQuery<any[]>({
    queryKey: ['external-disbursements', branchId, startDate, endDate, selectedPeriod],
    enabled: !!branchId,
    queryFn: async () => {
      const group = selectedPeriod.toLowerCase(); // daily | weekly | monthly
      const url = `${apiBaseUrl}/api/cemes/disbursements-today?investorId=33906&branch=${branchId}&startDate=${startDate}&endDate=${endDate}&group=${group}`;
      const resp = await fetch(url, { method: 'GET' });
      if (!resp.ok) throw new Error('Failed to fetch external DisbursementsToday');
      const json = await resp.json();
      if (Array.isArray((json as any)?.series)) {
        const series = (json as any).series as Array<{ period: string; total: number }>;
        console.debug('[DisbursementsToday] grouped fetched', { branchId, startDate, endDate, group, size: series.length });
        return series;
      }
      const arr = Array.isArray(json)
        ? json
        : (Array.isArray((json as any)?.data) ? (json as any).data
          : (Array.isArray((json as any)?.result) ? (json as any).result : []));
      console.debug('[DisbursementsToday] raw fetched', { branchId, startDate, endDate, size: arr.length });
      return arr;
    },
    refetchInterval: 60000,
    staleTime: 0,
  });

  const { data: historicalData, isLoading: isLoadingHistorical } = useQuery<CashFlowData[]>({
    queryKey: ['historical-data', selectedPeriod, selectedBranch?.name],
    queryFn: async () => {
      const response = await fetch(historicalUrl);
      if (!response.ok) {
        throw new Error(`Failed to fetch historical data: ${response.status}`);
      }
      return response.json();
    },
    refetchInterval: 60000,
    staleTime: 0,
  });

  // Rolling balance using endpoints-only calculation from admin effective date
  const { data: rollingBalance, isLoading: isLoadingRollingBalance, error: rollingBalanceError } = useQuery({
    queryKey: ['rolling-balance', selectedBranch?.name, selectedBranch?.entityUnit, new Date().toDateString()],
    enabled: !!selectedBranch?.name && !!selectedBranch?.entityUnit,
    queryFn: async () => {
      // Dynamic date range to get accurate admin-based calculations
      const today = new Date();
      const yesterday = new Date(today);
      yesterday.setDate(today.getDate() - 1);
      
      // Use 2 days before yesterday to ensure we get the right rolling calculation
      const twoDaysAgo = new Date(yesterday);
      twoDaysAgo.setDate(yesterday.getDate() - 1);
      
      const rbStartDate = twoDaysAgo.toISOString().slice(0, 10); // 2 days ago
      const rbEndDate = yesterday.toISOString().slice(0, 10); // Yesterday
      
      console.log('🔄 Fetching dynamic rolling balance for:', {
        branch: selectedBranch!.name,
        entityUnit: selectedBranch!.entityUnit,
        startDate: rbStartDate,
        endDate: rbEndDate,
        todayIs: today.toISOString().slice(0, 10)
      });
      const params = new URLSearchParams({
        branch: selectedBranch!.name,
        entityUnit: String(selectedBranch!.entityUnit),
        startDate: rbStartDate,
        endDate: rbEndDate,
        useAdminEffective: 'true',
        baseUrl: 'https://mybranch.cemesportal.com'
      });
      const response = await fetch(`${apiBaseUrl}/api/cashflow/rolling-balance?${params}`);
      if (!response.ok) {
        throw new Error(`Failed to fetch rolling balance: ${response.status}`);
      }
      return response.json();
    },
    refetchInterval: 30000, // More frequent updates to pick up admin changes
    staleTime: 0,
  });

  // Debug branch context and rolling balance query
  console.log('🏛️ Branch context:', {
    selectedBranchName: selectedBranch?.name,
    selectedBranchEntityUnit: selectedBranch?.entityUnit,
    queryEnabled: !!selectedBranch?.name && !!selectedBranch?.entityUnit,
    isLoadingRollingBalance,
    rollingBalanceError: rollingBalanceError?.message,
    hasRollingBalanceData: !!rollingBalance
  });

  // --- External Collections (CEMES Franchise CollectionsToday) ---
  // Dynamic date range: align with selectedPeriod window

  const { data: externalCollections, isLoading: isLoadingExternal, isFetching: isFetchingExternal } = useQuery<any[]>({
    queryKey: ['external-collections', branchId, startDate, endDate, selectedPeriod],
    enabled: !!branchId,
    queryFn: async () => {
      const group = selectedPeriod.toLowerCase(); // daily | weekly | monthly
      const url = `${apiBaseUrl}/api/cemes/collections-today?investorId=33906&branch=${branchId}&startDate=${startDate}&endDate=${endDate}&group=${group}`;
      const resp = await fetch(url, { method: 'GET' });
      if (!resp.ok) throw new Error('Failed to fetch external CollectionsToday');
      const json = await resp.json();
      // If server returned aggregated series
      if (Array.isArray((json as any)?.series)) {
        const series = (json as any).series as Array<{ period: string; total: number }>;
        console.debug('[CollectionsToday] grouped fetched', { branchId, startDate, endDate, group, size: series.length });
        return series;
      }
      // Fallback: normalize to array of raw items
      const arr = Array.isArray(json)
        ? json
        : (Array.isArray((json as any)?.data) ? (json as any).data
          : (Array.isArray((json as any)?.result) ? (json as any).result : []));
      console.debug('[CollectionsToday] raw fetched', { branchId, startDate, endDate, size: arr.length });
      return arr;
    },
    refetchInterval: 60000,
    staleTime: 0,
  });

  // --- Data Processing ---

  const totalDisbursements = liveKPIs?.disbursementsToday || 0;
  const totalCollections = liveKPIs?.collectionsToday || 0;
  const totalExpenses = liveKPIs?.transactionCharges || 0;
  
  // Use rolling balance data if available, otherwise fall back to live KPIs
  // Today's OB = 27th  // Opening balance: Use yesterday's closing balance (667,091.5) as today's opening balance
  const openingBalance = rollingBalance?.success && rollingBalance.data?.days?.length 
    ? rollingBalance.data.days[rollingBalance.data.days.length - 1].cb  // Last day's CB = Today's OB (667,091.5)
    : (liveKPIs?.openingBalance || 0);
  
  // Today's CB = Today's OB + Today's live net transactions
  const todaysNetTransactions = (liveKPIs?.collectionsToday || 0) - 
                                (liveKPIs?.disbursementsToday || 0) - 
                                (liveKPIs?.withdrawalsToday || 0) - 
                                (liveKPIs?.transactionCharges || 0);
  
  const closingBalance = openingBalance + todaysNetTransactions;  // 667,091.5 + today's net

  // Debug logging
  if (rollingBalance?.success) {
    console.log('🎯 Rolling balance calculation:', {
      branch: rollingBalance.data?.branch,
      entityUnit: rollingBalance.data?.entityUnit,
      historicalFinalCb: rollingBalance.data?.finalCb, // 27th CB: 667,091.5
      todaysOb: openingBalance, // Same as historicalFinalCb
      todaysCollections: liveKPIs?.collectionsToday || 0,
      todaysDisbursements: liveKPIs?.disbursementsToday || 0,
      todaysWithdrawals: liveKPIs?.withdrawalsToday || 0,
      todaysCharges: liveKPIs?.transactionCharges || 0,
      todaysNetTransactions,
      finalClosingBalance: closingBalance
    });
  }

  // Show a loading skeleton on the initial load
  const isLoading = isLoadingKPIs || isLoadingHistorical;

  // Determine API connection status for the UI
  const hasAPIData = !!liveKPIs;
  const apiError = !liveKPIs && !isLoading;
  const noDataMessage = apiError ? "Cemes API is currently unavailable. Live data cannot be displayed." : null;

  const cashFlowData = historicalData || [];

  // Formatted current date for UI labels
  const formattedToday = React.useMemo(() => {
    try {
      return new Date().toLocaleDateString('en-US', {
        weekday: 'short', month: 'short', day: '2-digit', year: 'numeric',
      });
    } catch {
      return '';
    }
  }, []);

  // Helper: detect date key format used by historical data for the current period
  const detectKeyFormat = React.useCallback(() => {
    const sample = (cashFlowData && cashFlowData.length > 0) ? String(cashFlowData[0].date) : '';
    // Patterns
    const isYYYYMMDD = /^\d{4}-\d{2}-\d{2}$/.test(sample);
    const isYYYYMM = /^\d{4}-\d{2}$/.test(sample);
    const isYYYYW = /^\d{4}-W\d{1,2}$/.test(sample);
    return { isYYYYMMDD, isYYYYMM, isYYYYW, sample };
  }, [cashFlowData]);

  // Build a map of external collections summed per key matching current selectedPeriod & detected format
  const externalCollectionsByKey: Record<string, number> = React.useMemo(() => {
    const map: Record<string, number> = {};
    const items = Array.isArray(externalCollections) ? externalCollections : [];
    // If we already have grouped series [{period,total}], just hydrate the map directly
    if (items.length > 0 && 'period' in (items[0] as any) && 'total' in (items[0] as any)) {
      for (const s of items as any[]) {
        const period = String((s as any).period);
        const total = Number((s as any).total) || 0;
        map[period] = (map[period] || 0) + total;
      }
      return map;
    }

    const { isYYYYMMDD, isYYYYMM, isYYYYW } = detectKeyFormat();
    for (const it of items) {
      const rawT = it?.transTime ?? it?.transactionTime ?? it?.dateTime ?? it?.date ?? it?.createdAt;
      const amt = Number(
        it?.transAmount ?? it?.transactionAmount ?? it?.amountCollected ?? it?.amount ?? it?.value ?? 0
      );
      if (!rawT || !Number.isFinite(amt)) continue;
      const dt = new Date(rawT);
      let key: string;
      if (selectedPeriod === 'Daily') key = toYYYYMMDD(dt);
      else if (selectedPeriod === 'Weekly') key = isYYYYW ? toYYYYW(dt) : weekStartISODate(dt);
      else key = isYYYYMM ? toYYYYMM(dt) : toYYYYMM(dt);
      map[key] = (map[key] || 0) + amt;
    }
    return map;
  }, [externalCollections, selectedPeriod, detectKeyFormat]);

  const externalDisbursementsByKey: Record<string, number> = React.useMemo(() => {
    const map: Record<string, number> = {};
    const items = Array.isArray(externalDisbursements) ? externalDisbursements : [];
    // If grouped series already
    if (items.length > 0 && 'period' in (items[0] as any) && 'total' in (items[0] as any)) {
      for (const s of items as any[]) {
        const period = String((s as any).period);
        const total = Number((s as any).total) || 0;
        map[period] = (map[period] || 0) + total;
      }
      return map;
    }
    const { isYYYYMMDD, isYYYYMM, isYYYYW } = detectKeyFormat();
    for (const it of items) {
      const rawT = it?.disbursmentDate ?? it?.disbursementDate ?? it?.dateTime ?? it?.date ?? it?.createdAt;
      const amt = Number(it?.disbursedAmount ?? it?.amount ?? it?.value ?? 0);
      if (!rawT || !Number.isFinite(amt)) continue;
      const dt = new Date(rawT);
      let key: string;
      if (selectedPeriod === 'Daily') key = toYYYYMMDD(dt);
      else if (selectedPeriod === 'Weekly') key = isYYYYW ? toYYYYW(dt) : weekStartISODate(dt);
      else key = isYYYYMM ? toYYYYMM(dt) : toYYYYMM(dt);
      map[key] = (map[key] || 0) + amt;
    }
    return map;
  }, [externalDisbursements, selectedPeriod, detectKeyFormat]);

  // Build domain keys solely from selected timeframe (not internal historical)
  const domainKeys: string[] = React.useMemo(() => {
    const keys: string[] = [];
    const today = new Date();
    if (selectedPeriod === 'Daily') {
      // last 7 days (inclusive today)
      for (let i = 6; i >= 0; i--) {
        const d = new Date(today);
        d.setDate(today.getDate() - i);
        keys.push(toYYYYMMDD(d));
      }
    } else if (selectedPeriod === 'Weekly') {
      // last 4 ISO weeks
      for (let i = 3; i >= 0; i--) {
        const d = new Date(today);
        d.setDate(today.getDate() - i * 7);
        keys.push(toYYYYW(d));
      }
    } else {
      // Monthly: last 3 months
      for (let i = 2; i >= 0; i--) {
        const d = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - i, 1));
        keys.push(toYYYYMM(d));
      }
    }
    return keys;
  }, [selectedPeriod]);

  // Chart series: Collections and Disbursements combined, keyed to domain
  const cashSeries = React.useMemo(() => {
    return domainKeys.map(key => ({
      date: key,
      collections: externalCollectionsByKey[key] || 0,
      disbursements: externalDisbursementsByKey[key] || 0,
    }));
  }, [domainKeys, externalCollectionsByKey, externalDisbursementsByKey]);

  // External collections today for widget
  const externalCollectionsToday = React.useMemo(() => {
    const todayKey = toYYYYMMDD(new Date());
    return externalCollectionsByKey[todayKey] || 0;
  }, [externalCollectionsByKey]);

  // External transactional expenses today (M-Pesa charges from withdrawals)
  const externalTransactionalExpensesToday = React.useMemo(() => {
    const todayKey = toYYYYMMDD(new Date());
    const items = Array.isArray(externalWithdrawals) ? externalWithdrawals : [];
    let sum = 0;
    for (const it of items) {
      const rawT = it?.createDate ?? it?.dateTime ?? it?.date ?? it?.createdAt;
      const charges = Number(it?.mpesaCharges ?? 0);
      if (!rawT || !Number.isFinite(charges)) continue;
      const k = toYYYYMMDD(new Date(rawT));
      if (k === todayKey) sum += charges;
    }
    return sum;
  }, [externalWithdrawals]);

  // Fetch closing balance trend data
  const { data: trendData, isLoading: isTrendLoading } = useQuery({
    queryKey: ['closing-balance-trend', selectedBranch?.name, selectedBranch?.entityUnit],
    queryFn: async () => {
      if (!selectedBranch?.name || !selectedBranch?.entityUnit) return null;
      
      const params = new URLSearchParams({
        branch: selectedBranch.name,
        entityUnit: selectedBranch.entityUnit.toString(),
        days: '7' // Show last 7 days from admin effective date
      });
      
      const response = await fetch(`/api/cashflow/closing-balance-trend?${params}`);
      if (!response.ok) throw new Error('Failed to fetch trend data');
      return response.json();
    },
    enabled: !!selectedBranch?.name && !!selectedBranch?.entityUnit,
    refetchInterval: 30000, // Refresh every 30 seconds
  });

  const closingBalanceChartData = React.useMemo(() => {
    if (!trendData?.success || !trendData?.data?.trend) return [];
    
    console.log('📊 Processing closing balance trend data');
    
    return trendData.data.trend.map((entry: any) => ({
      date: new Date(entry.date).toLocaleDateString('en-US', { 
        month: 'short', 
        day: 'numeric' 
      }),
      collections: entry.collections,
      disbursements: entry.disbursements,
      withdrawals: entry.withdrawals,
      transactionCharges: entry.charges,
      netCashFlow: entry.netFlow,
      closingBalance: entry.closingBalance,
      openingBalance: entry.openingBalance,
    }));
  }, [trendData]);
  
  if (isLoading && !historicalData) {
    return <LoadingOverlay message="Loading cash flow data..." />;
  }

  return (
    <div className="space-y-6">
      {/* Dashboard Header */}
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Cash Flow Analysis</h2>
      </div>

      

      {/* Top-Level KPIs */}
      {liveKPIs && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 lg:gap-4">
          {/* Opening Balance */}
          <Card>
            <CardContent className="p-4">
              <div className="flex items-center space-x-2 mb-2">
                <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center">
                  <Calendar className="w-4 h-4 text-gray-600" />
                </div>
                <div className="flex-1">
                  <p className="text-xs text-gray-600">Opening Balance</p>
                  <p className="text-sm font-bold text-gray-900">KES</p>
                </div>
              </div>
              <div className="text-right">
                <p className="text-lg font-bold text-gray-900">
                  {openingBalance.toLocaleString()}
                </p>
                <p className="text-xs text-gray-600">
                  {rollingBalance?.success && rollingBalance.data ? 
                    `From ${rollingBalance.data.effectiveDateUsed?.slice(0,10)} CB (Live calc)` :
                    selectedBranch ? `${selectedBranch.name} Branch` : 'All Branches'
                  }
                </p>
              </div>
            </CardContent>
          </Card>

          {/* Disbursements (Red) */}
          <Card>
            <div className="p-4">
              <div className="flex items-center space-x-2 mb-2">
                <div className="w-8 h-8 bg-red-100 rounded-lg flex items-center justify-center">
                  <TrendingDown className="w-4 h-4 text-red-600" />
                </div>
                <div className="flex-1">
                  <p className="text-xs text-gray-600">Disbursements Today</p>
                  <p className="text-sm font-bold text-red-600">KES</p>
                </div>
                <div className="flex items-center text-xs text-red-600">
                  <div className="w-2 h-2 bg-red-500 rounded-full mr-1 animate-pulse"></div>
                  Live
                </div>
              </div>
              <div className="text-right">
                <p className="text-lg font-bold text-red-600">{(externalDisbursementsByKey[toYYYYMMDD(new Date())] || 0).toLocaleString()}</p>
              </div>
            </div>
          </Card>

          {/* Withdrawals */}
          <Card>
            <CardContent className="p-4">
              <div className="flex items-center space-x-2 mb-2">
                <div className="w-8 h-8 bg-purple-100 rounded-lg flex items-center justify-center">
                  <ArrowDown className="w-4 h-4 text-purple-600" />
                </div>
                <div className="flex-1">
                  <p className="text-xs text-gray-600">Withdrawals Today</p>
                  <p className="text-sm font-bold text-purple-600">KES</p>
                </div>
                <div className="flex items-center text-xs text-purple-600">
                  <div className="w-2 h-2 bg-purple-500 rounded-full mr-1 animate-pulse"></div>
                  Live
                </div>
              </div>
              <div className="text-right">
                <p className="text-lg font-bold text-purple-600">
                  {liveKPIs.withdrawalsToday?.toLocaleString() || '0'}
                </p>
                <p className="text-xs text-purple-600">Investor funds</p>
              </div>
            </CardContent>
          </Card>

          {/* Expenses */}
          <Card>
            <CardContent className="p-4">
              <div className="flex items-center space-x-2 mb-2">
                <div className="w-8 h-8 bg-orange-100 rounded-lg flex items-center justify-center">
                  <AlertTriangle className="w-4 h-4 text-orange-600" />
                </div>
                <div className="flex-1">
                  <p className="text-xs text-gray-600">Transactional Expenses</p>
                  <p className="text-sm font-bold text-orange-600">KES</p>
                </div>
                <div className="flex items-center text-xs text-orange-600">
                  <div className="w-2 h-2 bg-orange-500 rounded-full mr-1 animate-pulse"></div>
                  Live
                </div>
              </div>
              <div className="text-right">
                <p className="text-lg font-bold text-orange-600">
                  {externalTransactionalExpensesToday.toLocaleString()}
                </p>
                <p className="text-xs text-orange-600">M-Pesa charges</p>
              </div>
            </CardContent>
          </Card>

          {/* Collections */}
          <Card>
            <CardContent className="p-4">
              <div className="flex items-center space-x-2 mb-2">
                <div className="w-8 h-8 bg-green-100 rounded-lg flex items-center justify-center">
                  <TrendingUp className="w-4 h-4 text-green-600" />
                </div>
                <div className="flex-1">
                  <p className="text-xs text-gray-600">Collections Today</p>
                  <p className="text-sm font-bold text-green-600">KES</p>
                </div>
                <div className="flex items-center text-xs text-green-600">
                  <div className="w-2 h-2 bg-green-500 rounded-full mr-1 animate-pulse"></div>
                  Live
                </div>
              </div>
              <div className="text-right">
                <p className="text-lg font-bold text-green-600">{externalCollectionsToday.toLocaleString()}</p>
              </div>
            </CardContent>
          </Card>

          {/* Closing Balance */}
          <Card>
            <CardContent className="p-4">
              <div className="flex items-center space-x-2 mb-2">
                <div className="w-8 h-8 bg-teal-100 rounded-lg flex items-center justify-center">
                  <CheckCircle className="w-4 h-4 text-teal-600" />
                </div>
                <div className="flex-1">
                  <p className="text-xs text-gray-600">Closing Balance</p>
                  <p className="text-sm font-bold text-teal-600">KES</p>
                </div>
                <div className={`flex items-center text-xs ${
                  liveKPIs.closingBalance >= 0 ? 'text-green-600' : 'text-red-600'
                }`}>
                  {liveKPIs.closingBalance >= 0 ? (
                    <ArrowUp className="w-3 h-3 mr-1" />
                  ) : (
                    <ArrowDown className="w-3 h-3 mr-1" />
                  )}
                  {liveKPIs.closingBalance >= 0 ? 'Positive' : 'Negative'}
                </div>
              </div>
              <div className="text-right">
                <p className={`text-lg font-bold ${
                  closingBalance >= 0 ? 'text-green-600' : 'text-red-600'
                }`}>
                  {closingBalance >= 0 ? '+' : ''}{closingBalance.toLocaleString()}
                </p>
                {rollingBalance?.success && (
                  <p className="text-xs text-gray-500">
                    Endpoints-only calc
                  </p>
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      

      {/* Main Cash Flow Chart */}
      <Card>
        <CardContent className="p-6">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h3 className="text-lg font-semibold">
                Cash Flow & Liquidity {selectedBranch && `- ${selectedBranch.name} Branch`}
              </h3>
              <p className="text-sm text-gray-500">
                {selectedBranch 
                  ? `Showing filtered data for ${selectedBranch.name} branch`
                  : 'Showing combined data for all branches'
                }
              </p>
            </div>
            <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3 sm:gap-2">
              {/* Time Period Controls */}
              <div className="flex items-center space-x-1 bg-gray-100 rounded-lg p-1">
                <Button 
                  size="sm" 
                  variant={selectedPeriod === 'Daily' ? 'default' : 'ghost'}
                  className="text-xs px-2 py-1 h-7"
                  onClick={() => setSelectedPeriod('Daily')}
                >
                  <Calendar className="w-3 h-3 sm:mr-1" />
                  <span className="hidden sm:inline">Daily</span>
                </Button>
                <Button 
                  size="sm" 
                  variant={selectedPeriod === 'Weekly' ? 'default' : 'ghost'}
                  className="text-xs px-2 py-1 h-7"
                  onClick={() => setSelectedPeriod('Weekly')}
                >
                  <Calendar className="w-3 h-3 sm:mr-1" />
                  <span className="hidden sm:inline">Weekly</span>
                </Button>
                <Button 
                  size="sm" 
                  variant={selectedPeriod === 'Monthly' ? 'default' : 'ghost'}
                  className="text-xs px-2 py-1 h-7"
                  onClick={() => setSelectedPeriod('Monthly')}
                >
                  <Calendar className="w-3 h-3 sm:mr-1" />
                  <span className="hidden sm:inline">Monthly</span>
                </Button>
              </div>
              
              {/* Chart Type Controls */}
              <div className="flex items-center space-x-1 bg-gray-100 rounded-lg p-1">
                <Button 
                  size="sm" 
                  variant={chartType === 'line' ? 'default' : 'ghost'}
                  className="text-xs px-2 py-1 h-7"
                  onClick={() => setChartType('line')}
                >
                  <LineChartIcon className="w-3 h-3 sm:mr-1" />
                  <span className="hidden sm:inline">Line</span>
                </Button>
                <Button 
                  size="sm" 
                  variant={chartType === 'bar' ? 'default' : 'ghost'}
                  className="text-xs px-2 py-1 h-7"
                  onClick={() => setChartType('bar')}
                >
                  <BarChart3 className="w-3 h-3 sm:mr-1" />
                  <span className="hidden sm:inline">Bar</span>
                </Button>
                <Button 
                  size="sm" 
                  variant={chartType === 'area' ? 'default' : 'ghost'}
                  className="text-xs px-2 py-1 h-7"
                  onClick={() => setChartType('area')}
                >
                  <TrendingUp className="w-3 h-3 sm:mr-1" />
                  <span className="hidden sm:inline">Area</span>
                </Button>
              </div>
              
              <span className="text-xs text-gray-400 mt-1 sm:mt-0">
                {selectedPeriod === 'Daily' ? 'Last 7 days' : selectedPeriod === 'Weekly' ? 'Last 4 weeks' : 'Last 3 months'}
                {formattedToday ? ` • As of ${formattedToday}` : ''}
              </span>
            </div>
          </div>

          <div className="relative h-80 mb-6">
            {(isLoadingExternal || isFetchingExternal) && (
              <div className="absolute inset-0 z-10 flex items-center justify-center bg-white/60">
                <div className="flex items-center space-x-2 text-sm text-gray-600">
                  <div className="w-3 h-3 rounded-full border-2 border-green-500 border-t-transparent animate-spin"></div>
                  <span>Fetching data</span>
                </div>
              </div>
            )}
            <ResponsiveContainer width="100%" height="100%">
              {chartType === 'line' ? (
                <LineChart data={cashSeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                  <XAxis 
                    dataKey="date" 
                    tick={{ fontSize: 12 }}
                    tickLine={{ stroke: '#e0e0e0' }}
                  />
                  <YAxis 
                    tickFormatter={(value) => {
                      if (value >= 1000000) return `${(value / 1000000).toFixed(1)}M`;
                      if (value >= 1000) return `${(value / 1000).toFixed(0)}K`;
                      return value.toString();
                    }}
                    tick={{ fontSize: 12 }}
                    tickLine={{ stroke: '#e0e0e0' }}
                  />
                  <Tooltip 
                    formatter={(value: number, name: string, item: any) => {
                      const key = String(item?.dataKey || '').toLowerCase();
                      const isCollections = key === 'collections';
                      const base = isCollections ? 'Collections' : 'Disbursements';
                      const prefix = selectedPeriod === 'Weekly' ? 'Weekly ' : (selectedPeriod === 'Monthly' ? 'Monthly ' : '');
                      const label = prefix ? `${prefix}${base} Total` : base;
                      return [`KES ${Number(value).toLocaleString()}`, label];
                    }}
                    labelFormatter={(label) => {
                      if (selectedPeriod === 'Weekly') return `Week: ${label}`;
                      if (selectedPeriod === 'Monthly') return `Month: ${label}`;
                      return `Date: ${label}`;
                    }}
                    contentStyle={{ backgroundColor: 'rgba(255, 255, 255, 0.95)', border: '1px solid #e0e0e0' }}
                  />
                  <Legend 
                    verticalAlign="top" 
                    height={36}
                    iconType="line"
                    wrapperStyle={{
                      paddingBottom: '10px',
                      fontSize: '14px',
                      fontWeight: '500'
                    }}
                  />
                  <Line 
                    type="monotone" 
                    dataKey="collections" 
                    stroke="#10B981" 
                    strokeWidth={3}
                    dot={{ fill: '#10B981', strokeWidth: 2, r: 4 }}
                    activeDot={{ r: 6 }}
                    name="Collections"
                  />
                  <Line 
                    type="monotone" 
                    dataKey="disbursements" 
                    stroke="#EF4444" 
                    strokeWidth={3}
                    dot={{ fill: '#EF4444', strokeWidth: 2, r: 4 }}
                    activeDot={{ r: 6 }}
                    name="Disbursements"
                  />

                </LineChart>
              ) : chartType === 'bar' ? (
                <BarChart data={cashSeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                  <XAxis 
                    dataKey="date" 
                    tick={{ fontSize: 12 }}
                    tickLine={{ stroke: '#e0e0e0' }}
                  />
                  <YAxis 
                    tickFormatter={(value) => {
                      if (value >= 1000000) return `${(value / 1000000).toFixed(1)}M`;
                      if (value >= 1000) return `${(value / 1000).toFixed(0)}K`;
                      return value.toString();
                    }}
                    tick={{ fontSize: 12 }}
                    tickLine={{ stroke: '#e0e0e0' }}
                  />
                  <Tooltip 
                    formatter={(value: number, name: string, item: any) => {
                      const key = String(item?.dataKey || '').toLowerCase();
                      const isCollections = key === 'collections';
                      const base = isCollections ? 'Collections' : 'Disbursements';
                      const prefix = selectedPeriod === 'Weekly' ? 'Weekly ' : (selectedPeriod === 'Monthly' ? 'Monthly ' : '');
                      const label = prefix ? `${prefix}${base} Total` : base;
                      return [`KES ${Number(value).toLocaleString()}`, label];
                    }}
                    labelFormatter={(label) => {
                      if (selectedPeriod === 'Weekly') return `Week: ${label}`;
                      if (selectedPeriod === 'Monthly') return `Month: ${label}`;
                      return `Date: ${label}`;
                    }}
                    contentStyle={{ backgroundColor: 'rgba(255, 255, 255, 0.95)', border: '1px solid #e0e0e0' }}
                  />
                  <Legend 
                    verticalAlign="top" 
                    height={36}
                    iconType="rect"
                    wrapperStyle={{
                      paddingBottom: '10px',
                      fontSize: '14px',
                      fontWeight: '500'
                    }}
                  />
                  <Bar dataKey="collections" fill="#10B981" name="Collections" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="disbursements" fill="#EF4444" name="Disbursements" radius={[4, 4, 0, 0]} />
                </BarChart>
              ) : (
                <AreaChart data={cashSeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                  <XAxis 
                    dataKey="date" 
                    tick={{ fontSize: 12 }}
                    tickLine={{ stroke: '#e0e0e0' }}
                  />
                  <YAxis 
                    tickFormatter={(value) => {
                      if (value >= 1000000) return `${(value / 1000000).toFixed(1)}M`;
                      if (value >= 1000) return `${(value / 1000).toFixed(0)}K`;
                      return value.toString();
                    }}
                    tick={{ fontSize: 12 }}
                    tickLine={{ stroke: '#e0e0e0' }}
                  />
                  <Tooltip 
                    formatter={(value: number, name: string, item: any) => {
                      const key = String(item?.dataKey || '').toLowerCase();
                      const isCollections = key === 'collections';
                      const base = isCollections ? 'Collections' : 'Disbursements';
                      const prefix = selectedPeriod === 'Weekly' ? 'Weekly ' : (selectedPeriod === 'Monthly' ? 'Monthly ' : '');
                      const label = prefix ? `${prefix}${base} Total` : base;
                      return [`KES ${Number(value).toLocaleString()}`, label];
                    }}
                    labelFormatter={(label) => {
                      if (selectedPeriod === 'Weekly') return `Week: ${label}`;
                      if (selectedPeriod === 'Monthly') return `Month: ${label}`;
                      return `Date: ${label}`;
                    }}
                    contentStyle={{ backgroundColor: 'rgba(255, 255, 255, 0.95)', border: '1px solid #e0e0e0' }}
                  />
                  <Legend 
                    verticalAlign="top" 
                    height={36}
                    iconType="rect"
                    wrapperStyle={{
                      paddingBottom: '10px',
                      fontSize: '14px',
                      fontWeight: '500'
                    }}
                  />
                  <Area 
                    type="monotone" 
                    dataKey="collections" 
                    stroke="#10B981" 
                    fill="#10B981" 
                    fillOpacity={0.6}
                    name="Collections"
                  />
                  <Area 
                    type="monotone" 
                    dataKey="disbursements" 
                    stroke="#EF4444" 
                    fill="#EF4444" 
                    fillOpacity={0.3}
                    name="Disbursements"
                  />
                </AreaChart>
              )}
            </ResponsiveContainer>
          </div>
        </CardContent>
      </Card>

      {/* Closing Balance Chart */}
      <Card>
        <CardContent className="p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-semibold">Closing Balance Trend</h3>
            <div className="flex items-center space-x-2">
              <div className="w-2 h-2 bg-blue-500 rounded-full"></div>
              <span className="text-sm text-gray-600">
                {selectedPeriod === 'Daily' ? 'Last 7 days' : selectedPeriod === 'Weekly' ? 'Last 4 weeks' : 'Last 3 months'}
              </span>
            </div>
          </div>

          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={closingBalanceChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                <XAxis 
                  dataKey="date" 
                  tick={{ fontSize: 12 }}
                  tickLine={{ stroke: '#e0e0e0' }}
                />
                <YAxis 
                  tickFormatter={(value) => {
                    if (value >= 1000000) return `${(value / 1000000).toFixed(1)}M`;
                    if (value >= 1000) return `${(value / 1000).toFixed(0)}K`;
                    return value.toString();
                  }}
                  tick={{ fontSize: 12 }}
                  tickLine={{ stroke: '#e0e0e0' }}
                />
                <Tooltip 
                  formatter={(value: number, name: string) => [
                    `KES ${value.toLocaleString()}`,
                    'Closing Balance'
                  ]}
                  contentStyle={{ backgroundColor: 'rgba(255, 255, 255, 0.95)', border: '1px solid #e0e0e0' }}
                />
                <Legend 
                  verticalAlign="top" 
                  height={36}
                  iconType="line"
                  wrapperStyle={{
                    paddingBottom: '10px',
                    fontSize: '14px',
                    fontWeight: '500'
                  }}
                />
                <Line 
                  type="monotone" 
                  dataKey="closingBalance" 
                  stroke="#3B82F6" 
                  strokeWidth={4}
                  dot={{ fill: '#3B82F6', strokeWidth: 2, r: 5 }}
                  activeDot={{ r: 7 }}
                  name="Closing Balance"
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </CardContent>
      </Card>

      {/* Live Transactions Table */}
      <Card>
        <CardContent className="p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-semibold">Live Transactions</h3>
            <div className="flex items-center space-x-2">
              <div className="w-2 h-2 bg-green-500 rounded-full animate-pulse"></div>
              <span className="text-sm text-gray-600">Updates every 30 seconds</span>
            </div>
          </div>
          <LiveTransactionsTable />
        </CardContent>
      </Card>
    </div>
  );
}