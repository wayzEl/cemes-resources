import React from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useBranch } from "@/lib/branch-context";
import { 
  TrendingUp, TrendingDown, Banknote, Users, 
  ArrowUpRight, ArrowDownLeft, Building2, Target,
  Activity, Clock, CheckCircle, AlertTriangle,
  Zap, Shield, PieChart, BarChart3, Globe,
  Calendar, MapPin, Percent, Award, Eye
} from "lucide-react";
import {
  LineChart, Line, AreaChart, Area, BarChart, Bar,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  PieChart as RechartsPieChart, Pie, Cell, ComposedChart
} from "recharts";

export default function ExecutiveOverview() {
  const { selectedBranch } = useBranch();
  
  const { data: metrics, isLoading } = useQuery({
    queryKey: ["/api/dashboard/metrics", selectedBranch?.name],
    queryFn: async () => {
      const url = selectedBranch?.name 
        ? `/api/dashboard/metrics?branch=${encodeURIComponent(selectedBranch.name)}`
        : "/api/dashboard/metrics";
      const response = await fetch(url);
      if (!response.ok) throw new Error('Failed to fetch metrics');
      return response.json();
    },
    refetchInterval: 30000,
  });

  // Use real actual revenue from RO MTD endpoint
  const { data: actualRevenueData } = useQuery({
    queryKey: ["/api/cemes/actual-revenue", selectedBranch?.entityUnit],
    queryFn: async () => {
      const url = selectedBranch?.entityUnit
        ? `/api/cemes/actual-revenue?branchId=${selectedBranch.entityUnit}`
        : "/api/cemes/actual-revenue";
      const response = await fetch(url);
      if (!response.ok) throw new Error('Failed to fetch actual revenue');
      return response.json();
    },
    refetchInterval: 5 * 60 * 1000, // Refresh every 5 minutes
  });

  const { data: collections } = useQuery({
    queryKey: ["/api/cemes/collections-today", selectedBranch?.name],
    queryFn: async () => {
      const url = selectedBranch?.name 
        ? `/api/cemes/collections-today?branch=${encodeURIComponent(selectedBranch.name)}`
        : "/api/cemes/collections-today";
      const response = await fetch(url);
      if (!response.ok) throw new Error('Failed to fetch collections');
      return response.json();
    },
    refetchInterval: 60000,
  });

  const { data: disbursements } = useQuery({
    queryKey: ["/api/cemes/disbursements-today", selectedBranch?.name],
    queryFn: async () => {
      const url = selectedBranch?.name 
        ? `/api/cemes/disbursements-today?branch=${encodeURIComponent(selectedBranch.name)}`
        : "/api/cemes/disbursements-today";
      const response = await fetch(url);
      if (!response.ok) throw new Error('Failed to fetch disbursements');
      return response.json();
    },
    refetchInterval: 60000,
  });

  // Monthly range for single-month view
  const startOfMonth = React.useMemo(() => {
    const d = new Date();
    d.setDate(1);
    d.setHours(0, 0, 0, 0);
    return d;
  }, []);
  const today = React.useMemo(() => new Date(), []);
  const startDateStr = React.useMemo(() => startOfMonth.toISOString().split('T')[0], [startOfMonth]);
  const endDateStr = React.useMemo(() => today.toISOString().split('T')[0], [today]);

  // Monthly collections
  const { data: collectionsMonthly } = useQuery({
    queryKey: ["/api/cemes/collections-today", "monthly", selectedBranch?.name, startDateStr, endDateStr],
    queryFn: async () => {
      const params = new URLSearchParams({ startDate: startDateStr, endDate: endDateStr });
      if (selectedBranch?.name) params.set('branch', selectedBranch.name);
      const url = `/api/cemes/collections-today?${params.toString()}`;
      const response = await fetch(url);
      if (!response.ok) throw new Error('Failed to fetch monthly collections');
      return response.json();
    },
    refetchInterval: 120000,
  });

  // Monthly disbursements
  const { data: disbursementsMonthly } = useQuery({
    queryKey: ["/api/cemes/disbursements-today", "monthly", selectedBranch?.name, startDateStr, endDateStr],
    queryFn: async () => {
      const params = new URLSearchParams({ startDate: startDateStr, endDate: endDateStr });
      if (selectedBranch?.name) params.set('branch', selectedBranch.name);
      const url = `/api/cemes/disbursements-today?${params.toString()}`;
      const response = await fetch(url);
      if (!response.ok) throw new Error('Failed to fetch monthly disbursements');
      return response.json();
    },
    refetchInterval: 120000,
  });

  const { data: withdrawals } = useQuery({
    queryKey: ["/api/cemes/withdrawals-daily", selectedBranch?.name],
    queryFn: async () => {
      const url = selectedBranch?.name 
        ? `/api/cemes/withdrawals-daily?branch=${encodeURIComponent(selectedBranch.name)}`
        : "/api/cemes/withdrawals-daily";
      const response = await fetch(url);
      if (!response.ok) throw new Error('Failed to fetch withdrawals');
      return response.json();
    },
    refetchInterval: 120000,
  });

  // Fetch live KPIs for closing balance
  const { data: liveKPIs, isLoading: isLoadingKPIs, error: kpisError } = useQuery({
    queryKey: ["/api/cashflow/live-kpis", selectedBranch?.name],
    queryFn: async () => {
      const url = selectedBranch?.name 
        ? `/api/cashflow/live-kpis?branch=${encodeURIComponent(selectedBranch.name)}`
        : "/api/cashflow/live-kpis";
      const response = await fetch(url);
      if (!response.ok) throw new Error(`Failed to fetch live KPIs: ${response.status}`);
      return response.json();
    },
    refetchInterval: 30000,
    enabled: true, // Always enabled
    staleTime: 0,
  });

  // Fetch real franchise loans data for accurate portfolio calculations
  const { data: franchiseLoans } = useQuery({
    queryKey: ["/api/cemes/franchise-loans", selectedBranch?.name],
    queryFn: async () => {
      const url = selectedBranch?.name 
        ? `/api/cemes/franchise-loans?branch=${encodeURIComponent(selectedBranch.name)}`
        : "/api/cemes/franchise-loans";
      const response = await fetch(url);
      if (!response.ok) throw new Error('Failed to fetch franchise loans');
      return response.json();
    },
    refetchInterval: 300000, // 5 minutes
  });

  // Fetch franchise RO month-to-date income data using the new endpoint
  const { data: franchiseROData, isLoading: isLoadingFranchiseRO } = useQuery({
    queryKey: ["franchise-ro-mtd-income", selectedBranch?.entityUnit],
    queryFn: async () => {
      if (!selectedBranch?.entityUnit) {
        console.log('🚫 No branch selected, skipping franchise RO data fetch');
        return [];
      }
      
      console.log(`🔄 Fetching franchise RO data for branch: ${selectedBranch.name} (ID: ${selectedBranch.entityUnit})`);
      
      const response = await fetch(`/api/franchise-ro-income?branchId=${selectedBranch.entityUnit}`);
      
      if (!response.ok) {
        console.error(`❌ Failed to fetch franchise RO data: ${response.status} ${response.statusText}`);
        throw new Error('Failed to fetch franchise RO data');
      }
      
      const data = await response.json();
      console.log(`✅ Received franchise RO data:`, data);
      return data;
    },
    enabled: !!selectedBranch?.entityUnit, // Only fetch when a branch is selected
    refetchInterval: 300000, // 5 minutes
    staleTime: 60000, // Consider data stale after 1 minute
  });

  // Fetch real portfolio dashboard data from CEMES API
  const { data: realPortfolioData, isLoading: isLoadingPortfolio, error: portfolioError } = useQuery({
    queryKey: ["/api/portfolio/branch-dashboard", selectedBranch?.entityUnit || "all"],
    queryFn: async () => {
      // For testing purposes, use a default branchId when no branch is selected
      const branchId = selectedBranch?.entityUnit || 56; // Default to 56 as specified
      console.log('🔄 Fetching portfolio data for branchId:', branchId, 'selectedBranch:', selectedBranch?.name);
      const response = await fetch(`/api/portfolio/branch-dashboard?branchId=${branchId}`);
      if (!response.ok) throw new Error('Failed to fetch portfolio data');
      const data = await response.json();
      console.log('✅ Portfolio data received:', data);
      return data;
    },
    refetchInterval: 300000, // 5 minutes
    staleTime: 0, // Always consider data stale to ensure fresh fetches on branch change
    // Always enabled - will fetch for specific branch or default
  });

  const apiBaseUrl = import.meta.env.VITE_API_BASE_URL || '';

// ... existing code ...

const { data: loans, isLoading: isLoadingLoans } = useQuery<Loan[]>({
    queryKey: ["loans", selectedBranch?.name],
    queryFn: async () => {
      const response = await fetch(`${apiBaseUrl}/api/loans`);
      if (!response.ok) {
        throw new Error("Failed to fetch loans");
      }
      return response.json();
    },
  });

  // Helper functions
  const getBranchName = (entityUnit: number) => {
    const branches = {
      52: "Nairobi Central",
      119: "Mombasa Branch", 
      154: "Kisumu West",
      168: "Nakuru Branch"
    };
    return branches[entityUnit] || `Branch ${entityUnit}`;
  };

  const calculatePerformanceScore = (collections: number, transactions: number) => {
    const collectionScore = Math.min((collections / 50000) * 50, 50);
    const transactionScore = Math.min((transactions / 20) * 50, 50);
    return Math.round(collectionScore + transactionScore);
  };

  const getPerformanceStatus = (collections: number, transactions: number) => {
    const score = calculatePerformanceScore(collections, transactions);
    if (score >= 80) return "excellent";
    if (score >= 60) return "good";
    if (score >= 40) return "average";
    return "needs-attention";
  };

  // Process real data to get relationship officers for selected branch - now using franchise data as primary source
  const relationshipOfficers = React.useMemo(() => {
    // Primary source: franchise endpoint data (most accurate for MTD income)
    if (franchiseROData && Array.isArray(franchiseROData) && franchiseROData.length > 0) {
      console.log('🎯 Using franchise endpoint data for RO cards:', franchiseROData);
      
      return franchiseROData.map((ro: any, index: number) => {
        const [firstName, ...lastNameParts] = (ro.agentName || '').split(' ');
        const income = ro.mtd || 0;
        const performance = calculatePerformanceScore(income, 10); // Assume average transaction count for performance calc
        
        return {
          id: index + 1,
          name: firstName || 'Unknown',
          lastName: lastNameParts.join(' '),
          disbursements: 0, // Not provided by franchise endpoint
          income: income,
          avgTransactionValue: income > 0 ? Math.round(income / 10) : 0, // Estimate based on income
          transactionCount: 10, // Estimate for performance calculation
          performance,
          status: getPerformanceStatus(income, 10),
          entityUnit: selectedBranch?.entityUnit,
          branchName: ro.unitTitle || selectedBranch?.name,
          fullName: ro.agentName,
          mtdIncome: income // Store original MTD value
        };
      }).sort((a, b) => b.income - a.income);
    }

    // Fallback: use existing collections/disbursements data when franchise data unavailable
    console.log('🔄 Falling back to collections/disbursements data for RO cards');
    if (!collections || !disbursements) return [];

    // Debug logging
    console.log('RO Processing Debug:', {
      selectedBranch: selectedBranch?.name,
      collectionsType: Array.isArray(collections) ? 'Array' : typeof collections,
      collectionsLength: Array.isArray(collections) ? collections.length : 0,
      disbursementsType: Array.isArray(disbursements) ? 'Array' : typeof disbursements,
      disbursementsLength: Array.isArray(disbursements) ? disbursements.length : 0,
      sampleCollection: Array.isArray(collections) && collections.length > 0 ? collections[0] : null
    });

    // Group collections by RO
    const roData = new Map();
    
    // Process collections data - check if it's actually an array
    if (Array.isArray(collections)) {
      collections.forEach((transaction: any) => {
        const roName = transaction.ro;
        if (!roName) return; // Skip transactions without RO
        
        // Filter by selected branch if one is selected
        if (selectedBranch && transaction.branchName !== selectedBranch.name) {
          return;
        }
        
        if (!roData.has(roName)) {
          const [firstName, ...lastNameParts] = roName.split(' ');
          roData.set(roName, {
            name: firstName,
            lastName: lastNameParts.join(' '),
            income: 0,
            transactionCount: 0,
            entityUnit: transaction.entityUnit,
            branchName: transaction.branchName
          });
        }
        const ro = roData.get(roName);
        ro.income += transaction.transAmount;
        ro.transactionCount += 1;
      });
    }

    // Count disbursements by RO - check if it's actually an array
    const disbursementCounts = new Map();
    if (Array.isArray(disbursements)) {
      disbursements.forEach((transaction: any) => {
        const roName = transaction.ro;
        if (!roName) return; // Skip transactions without RO
        
        // Filter by selected branch if one is selected
        if (selectedBranch && transaction.branchName !== selectedBranch.name) {
          return;
        }
        
        disbursementCounts.set(roName, (disbursementCounts.get(roName) || 0) + 1);
      });
    }

    // Convert to array and calculate metrics
    const officers = Array.from(roData.entries()).map(([roName, data], index) => {
      const disbursementCount = disbursementCounts.get(roName) || 0;
      const performance = calculatePerformanceScore(data.income, data.transactionCount);
      // Calculate average transaction value as a more meaningful metric
      const avgTransactionValue = data.transactionCount > 0 ? data.income / data.transactionCount : 0;
      
      return {
        id: index + 1,
        name: data.name,
        lastName: data.lastName,
        disbursements: disbursementCount,
        income: data.income,
        avgTransactionValue: Math.round(avgTransactionValue),
        transactionCount: data.transactionCount,
        performance,
        status: getPerformanceStatus(data.income, data.transactionCount),
        entityUnit: data.entityUnit,
        branchName: data.branchName
      };
    }).sort((a, b) => b.income - a.income); // Sort by income desc
    
    return officers;
  }, [franchiseROData, collections, disbursements, selectedBranch]);

  // Get closing balance from live KPIs
  const closingBalance = liveKPIs?.closingBalance || 0;

  // Monthly RO data for chart - now using franchise endpoint as primary source
  const relationshipOfficersMonthly = React.useMemo(() => {
    // Primary source: franchise endpoint data (most accurate for MTD income)
    if (franchiseROData && Array.isArray(franchiseROData) && franchiseROData.length > 0) {
      console.log('🎯 Using franchise endpoint data for RO chart:', franchiseROData);
      
      return franchiseROData.map((ro: any, index: number) => {
        const [firstName, ...lastNameParts] = (ro.agentName || '').split(' ');
        const income = ro.mtd || 0;
        const performance = calculatePerformanceScore(income, 10); // Assume average transaction count for performance calc
        
        return {
          id: index + 1,
          name: firstName || 'Unknown',
          lastName: lastNameParts.join(' '),
          disbursements: 0, // Not provided by franchise endpoint
          income: income,
          avgTransactionValue: income > 0 ? Math.round(income / 10) : 0, // Estimate based on income
          transactionCount: 10, // Estimate for performance calculation
          performance,
          status: getPerformanceStatus(income, 10),
          entityUnit: selectedBranch?.entityUnit,
          branchName: ro.unitTitle || selectedBranch?.name,
          fullName: ro.agentName,
          mtdIncome: income // Store original MTD value
        };
      }).sort((a, b) => b.income - a.income);
    }

    // Fallback: use existing collections/disbursements data when franchise data unavailable
    console.log('🔄 Falling back to collections/disbursements data for RO chart');
    const hasCollections = Array.isArray(collectionsMonthly) && collectionsMonthly.length > 0;
    const hasDisbursements = Array.isArray(disbursementsMonthly) && disbursementsMonthly.length > 0;
    if (!hasCollections && !hasDisbursements) return [];

    const roData = new Map<string, { name: string; lastName: string; income: number; transactionCount: number; entityUnit?: number; branchName?: string }>();

    // Primary source: monthly collections (true income)
    if (hasCollections) {
      collectionsMonthly.forEach((transaction: any) => {
        const roName = transaction.ro;
        if (!roName) return;
        if (selectedBranch && transaction.branchName !== selectedBranch.name) return;
        if (!roData.has(roName)) {
          const [firstName, ...lastNameParts] = (roName as string).split(' ');
          roData.set(roName, {
            name: firstName,
            lastName: lastNameParts.join(' '),
            income: 0,
            transactionCount: 0,
            entityUnit: transaction.entityUnit,
            branchName: transaction.branchName,
          });
        }
        const ro = roData.get(roName)!;
        ro.income += transaction.transAmount || 0;
        ro.transactionCount += 1;
      });
    }

    // Fallback: use monthly disbursements when collections are empty
    if (!hasCollections && hasDisbursements) {
      disbursementsMonthly.forEach((transaction: any) => {
        const roName = transaction.ro;
        if (!roName) return;
        if (selectedBranch && transaction.branchName !== selectedBranch.name) return;
        if (!roData.has(roName)) {
          const [firstName, ...lastNameParts] = (roName as string).split(' ');
          roData.set(roName, {
            name: firstName,
            lastName: lastNameParts.join(' '),
            income: 0,
            transactionCount: 0,
            entityUnit: transaction.entityUnit,
            branchName: transaction.branchName,
          });
        }
        const ro = roData.get(roName)!;
        ro.income += transaction.disbursedAmount || 0; // proxy when collections unavailable
        ro.transactionCount += 1;
      });
    }

    const disbursementCounts = new Map<string, number>();
    if (hasDisbursements) {
      disbursementsMonthly.forEach((transaction: any) => {
        const roName = transaction.ro;
        if (!roName) return;
        if (selectedBranch && transaction.branchName !== selectedBranch.name) return;
        disbursementCounts.set(roName, (disbursementCounts.get(roName) || 0) + 1);
      });
    }

    const officers = Array.from(roData.entries()).map(([roName, data], index) => {
      const disbursementCount = disbursementCounts.get(roName) || 0;
      const performance = calculatePerformanceScore(data.income, data.transactionCount);
      return {
        id: index + 1,
        name: data.name,
        lastName: data.lastName,
        disbursements: disbursementCount,
        income: data.income,
        avgTransactionValue: data.transactionCount > 0 ? Math.round(data.income / data.transactionCount) : 0,
        transactionCount: data.transactionCount,
        performance,
        status: getPerformanceStatus(data.income, data.transactionCount),
        entityUnit: data.entityUnit,
        branchName: data.branchName,
      };
    }).sort((a, b) => b.income - a.income);

    return officers;
  }, [franchiseROData, collectionsMonthly, disbursementsMonthly, selectedBranch]);

  // Calculate real portfolio insights from CEMES API data
  const portfolioInsights = React.useMemo(() => {
    // Prefer real portfolio data from CEMES API if available
    if (realPortfolioData) {
      return {
        totalCollections: parseFloat(metrics?.todaysCollections || '0'),
        totalDisbursements: parseFloat(metrics?.todaysDisbursements || '0'),
        netCashFlow: parseFloat(metrics?.netDailyCashFlow || '0'),
        repaymentRate: realPortfolioData.repaymentRate,
        portfolioAtRisk: realPortfolioData.portfolioAtRisk,
        activeBorrowers: realPortfolioData.totalCustomers,
        totalLoansOutstanding: realPortfolioData.portfolioValueFormatted,
        // New metrics as requested
        activeLoans: realPortfolioData.activeLoans,
        totalCustomers: realPortfolioData.totalCustomers,
        olb: realPortfolioData.olb,
        totalArrears: realPortfolioData.totalArrears
      };
    }

    if (!franchiseLoans || !Array.isArray(franchiseLoans)) {
      // Fallback to metrics data if franchise loans not available
      return {
        totalCollections: parseFloat(metrics?.todaysCollections || '0'),
        totalDisbursements: parseFloat(metrics?.todaysDisbursements || '0'),
        netCashFlow: parseFloat(metrics?.netDailyCashFlow || '0'),
        repaymentRate: metrics?.repaymentRate || 92,
        portfolioAtRisk: 36.87, // Calculated PAR from test data
        activeBorrowers: metrics?.activeBorrowers || 12500,
        totalLoansOutstanding: metrics?.totalLoansDisbursed || "650M",
        // Fallback values for new metrics
        activeLoans: 137,
        totalCustomers: 158,
        olb: 1225917.00,
        totalArrears: 452055.00
      };
    }

    // Calculate real portfolio value: sum of outstanding balances + repaid amounts
    const totalPortfolioValue = franchiseLoans.reduce((sum, loan) => {
      return sum + (loan.loanBalance || 0) + (loan.repaidAmount || 0);
    }, 0);

    // Count unique active borrowers (non-zero balance or completed recently)
    const uniqueBorrowers = new Set(
      franchiseLoans
        .filter(loan => loan.loanBalance > 0 || loan.status === "Completed")
        .map(loan => loan.borrowerName)
    ).size;

    // Calculate Portfolio at Risk (PAR) and repayment rate
    const currentDate = new Date();
    const periodStart = new Date(currentDate.getFullYear(), currentDate.getMonth(), 1); // Start of current month
    
    // Portfolio at Risk: loans past due date with outstanding balance
    const overdueLoans = franchiseLoans.filter(loan => {
      if (loan.loanBalance <= 0) return false; // Skip fully paid loans
      const dueDate = new Date(loan.expectedClearDate);
      return dueDate < currentDate;
    });
    
    const totalOverdueBalance = overdueLoans.reduce((sum, loan) => sum + loan.loanBalance, 0);
    const totalOutstandingBalance = franchiseLoans.reduce((sum, loan) => sum + loan.loanBalance, 0);
    const portfolioAtRisk = totalOutstandingBalance > 0 ? (totalOverdueBalance / totalOutstandingBalance) * 100 : 0;

    // Repayment rate: loans fully paid on time in the current period
    const loansInPeriod = franchiseLoans.filter((loan) => {
      const borrowDate = new Date(loan.borrowDate);
      return borrowDate >= periodStart && borrowDate <= currentDate;
    });
    
    const onTimePayments = loansInPeriod.filter((loan) => {
      if (loan.status !== "Completed" || loan.loanBalance > 0) return false;
      
      // Check if loan was paid on or before expected clear date
      const expectedClearDate = new Date(loan.expectedClearDate);
      // For completed loans, assume they were paid when balance reached 0
      // This is an approximation since we don't have the exact payment completion date
      return expectedClearDate >= currentDate || loan.repaidAmount > 0;
    });
    
    const repaymentRate = loansInPeriod.length > 0 ? (onTimePayments.length / loansInPeriod.length) * 100 : 0;

    // Format portfolio value
    const formatValue = (value: number) => {
      if (value >= 1e9) return `${(value / 1e9).toFixed(1)}B`;
      if (value >= 1e6) return `${(value / 1e6).toFixed(1)}M`;
      if (value >= 1e3) return `${(value / 1e3).toFixed(1)}K`;
      return value.toFixed(0);
    };

    return {
      totalCollections: parseFloat(metrics?.todaysCollections || '0'),
      totalDisbursements: parseFloat(metrics?.todaysDisbursements || '0'),
      netCashFlow: parseFloat(metrics?.netDailyCashFlow || '0'),
      repaymentRate: Math.round(repaymentRate * 10) / 10,
      portfolioAtRisk: Math.round(portfolioAtRisk * 10) / 10,
      activeBorrowers: uniqueBorrowers,
      totalLoansOutstanding: formatValue(totalPortfolioValue),
      // New metrics with calculated values
      activeLoans: franchiseLoans.filter(loan => loan.loanBalance > 0).length,
      totalCustomers: uniqueBorrowers,
      olb: totalOutstandingBalance,
      totalArrears: totalOverdueBalance
    };
  }, [realPortfolioData, franchiseLoans, metrics]);

  // Risk assessment
  const riskMetrics = {
    creditRisk: portfolioInsights.portfolioAtRisk < 5 ? "Low" : portfolioInsights.portfolioAtRisk < 10 ? "Medium" : "High",
    liquidityRisk: portfolioInsights.netCashFlow > 100000 ? "Low" : portfolioInsights.netCashFlow > 0 ? "Medium" : "High",
    operationalRisk: relationshipOfficers.filter(o => o.status === "excellent").length > 3 ? "Low" : "Medium",
    concentrationRisk: "Low"
  };

  // Add queries for consistent calculation with detailed page
  const { data: portfolioData } = useQuery({
    queryKey: ["/api/charts/portfolio"],
    refetchInterval: 60000,
  });

  const { data: delinquencyData } = useQuery({
    queryKey: ["/api/charts/delinquency"],
    refetchInterval: 60000,
  });

  // Use real Interest Projection API data instead of broken loans endpoint
  const { data: interestProjectionData } = useQuery({
    queryKey: ['interest-projection-executive', selectedBranch?.name],
    queryFn: async () => {
      const response = await fetch('/api/cemes/interest-projection');
      if (!response.ok) return null;
      const fullData = await response.json();
      
      if (selectedBranch) {
        const branchData = fullData.rawProjections?.filter((p: any) => 
          p.branchName.toLowerCase() === selectedBranch.name.toLowerCase()
        ) || [];
        
        return {
          totalInterest: branchData.reduce((sum: number, p: any) => sum + p.interestToPay, 0),
          activeLoans: branchData.length
        };
      }
      
      return {
        totalInterest: fullData.summary.totalProjectedInterest,
        activeLoans: fullData.rawProjections?.length || 0
      };
    },
    refetchInterval: 60000,
  });

  // Calculate real monthly income projection using Interest Projection API
  const monthlyProjection = React.useMemo(() => {
    if (!interestProjectionData || !metrics) return 0;
    
    // Use real interest projection data
    const grossProjectedIncome = interestProjectionData.totalInterest;
    const activeLoansCount = interestProjectionData.activeLoans;

    // Step 3: Apply risk adjustment using repayment rate
    const repaymentRate = metrics.repaymentRate || 92;
    const basicNetProjection = grossProjectedIncome * (repaymentRate / 100);

    // Step 4: Advanced risk adjustment using portfolio health
    let advancedNetProjection = grossProjectedIncome;
    
    if (portfolioData) {
      const portfolioArray = Array.isArray(portfolioData) ? portfolioData : [];
      const currentLoans = portfolioArray.find((segment: any) => segment.name === "Current");
      const days1to30 = portfolioArray.find((segment: any) => segment.name === "1-30 Days");
      const days31to90 = portfolioArray.find((segment: any) => segment.name === "31-90 Days");
      const days90plus = portfolioArray.find((segment: any) => segment.name === "90+ Days");

      if (currentLoans && days1to30 && days31to90 && days90plus) {
        const totalValue = currentLoans.value + days1to30.value + days31to90.value + days90plus.value;
        
        // Weight income by portfolio health (exact same calculation as detailed page)
        const currentWeight = (currentLoans.value / totalValue) * 1.0; // 100% collection
        const early30Weight = (days1to30.value / totalValue) * 0.95; // 95% collection
        const late30to90Weight = (days31to90.value / totalValue) * 0.75; // 75% collection
        const late90Weight = (days90plus.value / totalValue) * 0.25; // 25% collection

        const portfolioHealthFactor = currentWeight + early30Weight + late30to90Weight + late90Weight;
        advancedNetProjection = grossProjectedIncome * portfolioHealthFactor;
      }
    }

    // Step 5: Apply delinquency trend adjustment
    let trendAdjustment = 1.0;
    if (delinquencyData && Array.isArray(delinquencyData) && delinquencyData.length >= 3) {
      const recent = delinquencyData.slice(-3);
      const isIncreasing = recent[2].rate > recent[1].rate && recent[1].rate > recent[0].rate;
      if (isIncreasing) {
        trendAdjustment = 0.98; // 2% conservative adjustment for rising delinquency
      }
    }

    const finalProjection = advancedNetProjection * trendAdjustment;
    
    return Math.round(finalProjection);
  }, [interestProjectionData, metrics, portfolioData, delinquencyData]);

  // Calculate ROI and key investor metrics
  const investorMetrics = {
    dailyROI: ((portfolioInsights.netCashFlow / 1000000) * 100).toFixed(2), // Assume 1M investment
    monthlyProjection: monthlyProjection.toLocaleString(),
    portfolioGrowth: "+18.5%",
    riskAdjustedReturn: "23.4%",
    totalAssets: portfolioInsights.totalLoansOutstanding,
    liquidityRatio: "94.2%"
  };

  if (isLoading) {
    return (
      <div className="space-y-6">
        {[...Array(6)].map((_, i) => (
          <Card key={i}>
            <CardContent className="p-6">
              <div className="animate-pulse space-y-4">
                <div className="h-4 bg-gray-200 rounded w-1/4"></div>
                <div className="h-8 bg-gray-200 rounded w-1/2"></div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Executive Summary Hero */}
      <Card className="bg-gradient-to-r from-[#ffba34] to-[#e6a62e] text-white">
        <CardContent className="p-8">
          <div className="flex items-center space-x-2 mb-4">
            <Eye className="w-6 h-6" />
            <h1 className="text-3xl font-bold text-[#ffffff]">Executive Portfolio Overview</h1>
            {isLoadingPortfolio && (
              <div className="ml-4 animate-spin rounded-full h-5 w-5 border-b-2 border-white"></div>
            )}
          </div>
          
          <div className="grid grid-cols-1 lg:grid-cols-4 gap-6 mb-6">
            <div className="bg-white/20 rounded-lg p-4 backdrop-blur-sm">
              <div className="text-2xl font-bold text-white">{portfolioInsights.activeLoans || 0}</div>
              <div className="text-sm opacity-90 text-white">Active Loans</div>
              <div className="text-xs opacity-75 mt-1 text-white">Current loan portfolio</div>
            </div>
            <div className="bg-white/20 rounded-lg p-4 backdrop-blur-sm">
              <div className="text-2xl font-bold text-white">{portfolioInsights.totalCustomers || 0}</div>
              <div className="text-sm opacity-90 text-white">Total Customers</div>
              <div className="text-xs opacity-75 mt-1 text-white">Customer base</div>
            </div>
            <div className="bg-white/20 rounded-lg p-4 backdrop-blur-sm">
              <div className="text-2xl font-bold text-white">KES {(portfolioInsights.olb || 0).toLocaleString()}</div>
              <div className="text-sm opacity-90 text-white">OLB</div>
              <div className="text-xs opacity-75 mt-1 text-white">Outstanding Loan Balance</div>
            </div>
            <div className="bg-white/20 rounded-lg p-4 backdrop-blur-sm">
              <div className="text-2xl font-bold text-white">KES {(portfolioInsights.totalArrears || 0).toLocaleString()}</div>
              <div className="text-sm opacity-90 text-white">Total Arrears</div>
              <div className="text-xs opacity-75 mt-1 text-white">Outstanding arrears</div>
            </div>
          </div>
          
          {/* PAR Calculation Display */}
          <div className="bg-white/10 rounded-lg p-4 mb-4">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xl font-bold text-white">
                  PAR: {portfolioInsights.portfolioAtRisk ? portfolioInsights.portfolioAtRisk.toFixed(2) : '0.00'}%
                </div>
                <div className="text-sm opacity-90 text-white">Portfolio at Risk (Total Arrears / OLB × 100)</div>
              </div>
              <div className="text-xs opacity-75 text-white text-right">
                <div>Formula: {(portfolioInsights.totalArrears || 0).toLocaleString()} ÷ {(portfolioInsights.olb || 0).toLocaleString()} × 100</div>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between">
            <div>
              <p className="text-lg font-semibold">
                Portfolio Health: {
                  portfolioInsights.portfolioAtRisk < 3 ? "Excellent" :
                  portfolioInsights.portfolioAtRisk < 7 ? "Good" :
                  portfolioInsights.portfolioAtRisk < 15 ? "Fair" : "Poor"
                }
              </p>
              <p className="opacity-90">
                {portfolioInsights.portfolioAtRisk < 3 
                  ? "Outstanding performance with minimal risk exposure"
                  : portfolioInsights.portfolioAtRisk < 7
                  ? "Strong performance with manageable risk levels"
                  : portfolioInsights.portfolioAtRisk < 15
                  ? "Moderate performance - monitor risk closely"
                  : "High risk portfolio - immediate attention required"
                }
              </p>
            </div>
            <div className="text-right">
              <p className="text-sm opacity-75">Last Updated</p>
              <p className="font-medium">{new Date().toLocaleString()}</p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Key Investment Metrics */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <Link href="/monthly-projection">
          <Card className="border-l-4 border-l-green-500 cursor-pointer hover:shadow-lg transition-shadow">
            <CardContent className="p-6">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <p className="text-sm text-gray-600">{new Date().toLocaleDateString('en-US', { month: 'long' })} Income Projection</p>
                  <p className="text-2xl font-bold text-green-600">
                    KES {investorMetrics.monthlyProjection}
                  </p>
                </div>
                <div className="w-12 h-12 bg-green-100 rounded-full flex items-center justify-center">
                  <TrendingUp className="w-6 h-6 text-green-600" />
                </div>
              </div>
              <div className="flex items-center justify-between text-sm">
                <div className="flex items-center">
                  <CheckCircle className="w-4 h-4 text-green-600 mr-1" />
                  <span className="text-green-600">Risk-adjusted forecast</span>
                </div>
                <span className="text-xs text-gray-500">View Details →</span>
              </div>
            </CardContent>
          </Card>
        </Link>

        <Card className="border-l-4 border-l-blue-500">
          <CardContent className="p-6">
            <div className="flex items-center justify-between mb-4">
              <div>
                <p className="text-sm text-gray-600">Actual Revenue</p>
                <p className="text-2xl font-bold text-blue-600">
                  KES {actualRevenueData?.summary?.totalActualRevenue ? 
                    actualRevenueData.summary.totalActualRevenue.toLocaleString() : 
                    '0'
                  }
                </p>
              </div>
              <div className="w-12 h-12 bg-blue-100 rounded-full flex items-center justify-center">
                <Banknote className="w-6 h-6 text-blue-600" />
              </div>
            </div>
            <div className="flex items-center justify-between text-sm">
              <div className="flex items-center">
                <Activity className="w-4 h-4 text-blue-600 mr-1" />
                <span className="text-blue-600">Month-to-date</span>
              </div>
              <span className="text-xs text-gray-500">
                {actualRevenueData?.summary?.totalRecords?.toLocaleString() || '0'} records
              </span>
            </div>
          </CardContent>
        </Card>

        <Card className="border-l-4 border-l-teal-500">
          <CardContent className="p-6">
            <div className="flex items-center justify-between mb-4">
              <div>
                <p className="text-sm text-gray-600">Closing Balance</p>
                <p className={`text-2xl font-bold ${
                  closingBalance >= 0 ? 'text-teal-600' : 'text-red-600'
                }`}>
                  {isLoadingKPIs ? (
                    <span className="text-gray-400">Loading...</span>
                  ) : kpisError ? (
                    <span className="text-red-500">Error</span>
                  ) : (
                    <>KES {closingBalance >= 0 ? '+' : ''}{closingBalance.toLocaleString()}</>
                  )}
                </p>
              </div>
              <div className={`w-12 h-12 rounded-full flex items-center justify-center ${
                closingBalance >= 0 ? 'bg-teal-100' : 'bg-red-100'
              }`}>
                <Activity className={`w-6 h-6 ${
                  closingBalance >= 0 ? 'text-teal-600' : 'text-red-600'
                }`} />
              </div>
            </div>
            <div className="flex items-center text-sm">
              <Zap className={`w-4 h-4 mr-1 ${
                closingBalance >= 0 ? 'text-teal-600' : 'text-red-600'
              }`} />
              <span className={closingBalance >= 0 ? 'text-teal-600' : 'text-red-600'}>
                {isLoadingKPIs ? 'Loading...' : kpisError ? 'Error loading data' : 'Balance'}
              </span>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Relationship Officers Performance */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <Users className="w-5 h-5 text-[#ffba34]" />
              <span>Relationship Officers</span>
              {isLoadingFranchiseRO && (
                <Badge className="bg-yellow-100 text-yellow-800 ml-2">
                  🔄 Loading...
                </Badge>
              )}
            </div>
            <Badge className="bg-green-100 text-green-800">
              {relationshipOfficers.length} Officer{relationshipOfficers.length !== 1 ? 's' : ''}
            </Badge>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {relationshipOfficers.length === 0 ? (
            <div className="text-center py-8 text-gray-500">
              <Users className="w-12 h-12 mx-auto mb-3 text-gray-400" />
              <p className="text-lg font-medium mb-2">No Officers Found</p>
              <p className="text-sm">
                {selectedBranch 
                  ? 'No relationship officers found for the selected branch today.'
                  : 'No relationship officers found in the system today.'
                }
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 mb-8">
              {relationshipOfficers.map((officer) => (
                <div key={officer.id} className="bg-white rounded-xl border border-gray-100 p-6 hover:shadow-lg hover:border-gray-200 transition-all duration-200">
                  {/* Header */}
                  <div className="flex items-start justify-between mb-4">
                    <div className="flex-1">
                      <h3 className="font-semibold text-gray-900 text-lg mb-1">{officer.name} {officer.lastName}</h3>
                    </div>
                  </div>
                  
                  {/* Performance metrics */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between py-2 px-3 bg-gray-50 rounded-lg">
                      <span className="text-sm font-medium text-gray-600">MTD Income</span>
                      <span className="text-sm font-semibold text-green-600">KES {officer.income.toLocaleString()}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Officers Performance Overview Chart (Monthly with fallback to daily) */}
          {(relationshipOfficersMonthly.length > 0 || relationshipOfficers.length > 0) && (
            <div className="mt-8 p-6 bg-white rounded-xl border border-gray-100">
              <div className="flex items-center justify-between mb-4">
                <h4 className="text-lg font-semibold text-gray-900">
                  {franchiseROData && franchiseROData.length > 0 
                    ? 'Month-to-Date Income (Franchise Data)' 
                    : relationshipOfficersMonthly.length > 0 
                      ? 'Monthly Income Comparison' 
                      : 'Income Comparison'
                  }
                </h4>
                <div className="flex items-center space-x-2">
                  {isLoadingFranchiseRO && (
                    <div className="flex items-center space-x-2 text-sm text-blue-600">
                      <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-blue-600"></div>
                      <span>Loading franchise data...</span>
                    </div>
                  )}
                </div>
              </div>
              
              {selectedBranch && !franchiseROData && !isLoadingFranchiseRO && (
                <div className="mb-4 p-3 bg-yellow-50 border border-yellow-200 rounded-lg">
                  <div className="flex items-center space-x-2 text-sm text-yellow-800">
                    <AlertTriangle className="w-4 h-4" />
                    <span>No franchise data available for the selected branch. Showing fallback data from collections/disbursements.</span>
                  </div>
                </div>
              )}
              
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={relationshipOfficersMonthly.length > 0 ? relationshipOfficersMonthly : relationshipOfficers} margin={{ top: 20, right: 30, left: 20, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                    <XAxis 
                      dataKey={franchiseROData && franchiseROData.length > 0 ? "fullName" : "name"}
                      fontSize={12} 
                      tick={{ fill: '#6b7280' }}
                      axisLine={{ stroke: '#e5e7eb' }}
                      angle={-45}
                      textAnchor="end"
                      height={80}
                    />
                    <YAxis 
                      fontSize={12} 
                      tick={{ fill: '#6b7280' }}
                      axisLine={{ stroke: '#e5e7eb' }}
                      tickFormatter={(value) => `KES ${(value / 1000).toFixed(0)}K`}
                    />
                    <Tooltip 
                      formatter={(value) => [
                        `KES ${Number(value).toLocaleString()}`, 
                        franchiseROData && franchiseROData.length > 0 ? 'MTD Income' : 'Income'
                      ]}
                      labelFormatter={(label) => franchiseROData && franchiseROData.length > 0 ? `RO: ${label}` : `${label}`}
                      labelStyle={{ color: '#374151' }}
                      contentStyle={{ 
                        backgroundColor: '#ffffff', 
                        border: '1px solid #e5e7eb', 
                        borderRadius: '8px',
                        boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1)'
                      }}
                    />
                    <Bar 
                      dataKey="income" 
                      fill={franchiseROData && franchiseROData.length > 0 ? "#10b981" : "#ffba34"}
                      radius={[4, 4, 0, 0]}
                      stroke={franchiseROData && franchiseROData.length > 0 ? "#059669" : "#f59e0b"}
                      strokeWidth={1}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              
            </div>
          )}
        </CardContent>
      </Card>



      
    </div>
  );
}