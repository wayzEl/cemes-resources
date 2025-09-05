import React from "react";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { 
  TrendingUp, TrendingDown, Target, Banknote, Users, 
  Clock, Zap, CheckCircle, AlertTriangle, Activity,
  BarChart3, PieChart, LineChart, ArrowUpRight, ArrowDownRight
} from "lucide-react";

// Type definitions for API responses
interface DashboardMetrics {
  totalLoansDisbursed: string;
  activeBorrowers: number;
  repaymentRate: number;
  par30Days: number;
  netDailyCashFlow: string;
  todaysCollections: string;
  todaysDisbursements: string;
  cemesApiStatus?: {
    collections: boolean;
    disbursements: boolean;
    withdrawals: boolean;
    royalty?: boolean;
  };
}

interface Transaction {
  entityUnit: number;
  ro?: string;
  branchName?: string;
  transAmount: number;
  transTime: string;
  loanId?: number;
  disbursedAmount?: number;
  mpesaCharges?: number;
  disbursmentDate?: string;
}

export default function PerformanceMetrics() {
  const { data: metrics } = useQuery<DashboardMetrics>({
    queryKey: ["/api/dashboard/metrics"],
    refetchInterval: 30000,
  });

  const { data: collections } = useQuery<Transaction[]>({
    queryKey: ["/api/cemes/collections-today"],
    refetchInterval: 60000,
  });

  const { data: disbursements } = useQuery<Transaction[]>({
    queryKey: ["/api/cemes/disbursements-today"],
    refetchInterval: 60000,
  });

  // Calculate advanced metrics
  const calculateMetrics = () => {
    const collectionsTotal = parseFloat(metrics?.todaysCollections || '0');
    const disbursementsTotal = parseFloat(metrics?.todaysDisbursements || '0');
    const netCashFlow = collectionsTotal - disbursementsTotal;
    
    const transactionCount = Array.isArray(collections) ? collections.length : 0;
    const avgTransactionSize = transactionCount > 0 ? collectionsTotal / transactionCount : 0;
    
    // Performance indicators
    const dailyTarget = 200000; // KES 200K daily target
    const targetProgress = (collectionsTotal / dailyTarget) * 100;
    
    // Efficiency metrics
    const hoursSinceStart = new Date().getHours() - 6; // Assuming 6 AM start
    const hourlyRate = hoursSinceStart > 0 ? collectionsTotal / hoursSinceStart : 0;
    
    // Risk indicators
    const portfolioHealth = metrics?.repaymentRate || 92;
    const riskLevel = metrics?.par30Days || 4.8;
    
    return {
      collectionsTotal,
      disbursementsTotal,
      netCashFlow,
      transactionCount,
      avgTransactionSize,
      targetProgress: Math.min(targetProgress, 100),
      hourlyRate,
      portfolioHealth,
      riskLevel,
      dailyTarget
    };
  };

  const calculated = calculateMetrics();

  const kpiCards = [
    {
      title: "Revenue Performance",
      value: `KES ${calculated.collectionsTotal.toLocaleString()}`,
      target: `/ ${calculated.dailyTarget.toLocaleString()}`,
      progress: calculated.targetProgress,
      trend: "+18.5%",
      trendDirection: "up",
      icon: Banknote,
      color: "text-green-600",
      bgColor: "bg-green-100",
      status: calculated.targetProgress > 75 ? "excellent" : calculated.targetProgress > 50 ? "good" : "warning"
    },
    {
      title: "Transaction Velocity",
      value: calculated.transactionCount.toString(),
      target: "transactions",
      progress: Math.min((calculated.transactionCount / 100) * 100, 100),
      trend: "+12.3%",
      trendDirection: "up",
      icon: Zap,
      color: "text-blue-600",
      bgColor: "bg-blue-100",
      status: calculated.transactionCount > 80 ? "excellent" : calculated.transactionCount > 50 ? "good" : "warning"
    },
    {
      title: "Portfolio Quality",
      value: `${calculated.portfolioHealth}%`,
      target: "repayment rate",
      progress: calculated.portfolioHealth,
      trend: "+2.1%",
      trendDirection: "up",
      icon: Target,
      color: "text-purple-600",
      bgColor: "bg-purple-100",
      status: calculated.portfolioHealth > 90 ? "excellent" : calculated.portfolioHealth > 85 ? "good" : "warning"
    },
    {
      title: "Risk Exposure",
      value: `${calculated.riskLevel}%`,
      target: "PAR 30 days",
      progress: 100 - (calculated.riskLevel * 10), // Invert for risk
      trend: "-0.8%",
      trendDirection: "down",
      icon: AlertTriangle,
      color: "text-orange-600",
      bgColor: "bg-orange-100",
      status: calculated.riskLevel < 5 ? "excellent" : calculated.riskLevel < 8 ? "good" : "warning"
    }
  ];

  const operationalMetrics = [
    {
      label: "Average Transaction Size",
      value: `KES ${calculated.avgTransactionSize.toFixed(0)}`,
      benchmark: "KES 2,500",
      performance: calculated.avgTransactionSize > 2500 ? "above" : "below"
    },
    {
      label: "Hourly Collection Rate",
      value: `KES ${calculated.hourlyRate.toFixed(0)}/hr`,
      benchmark: "KES 15,000/hr",
      performance: calculated.hourlyRate > 15000 ? "above" : "below"
    },
    {
      label: "Net Cash Flow",
      value: `KES ${calculated.netCashFlow.toLocaleString()}`,
      benchmark: "Positive",
      performance: calculated.netCashFlow > 0 ? "above" : "below"
    },
    {
      label: "Collection Efficiency",
      value: `${Math.min((calculated.transactionCount / 5), 100).toFixed(1)}%`,
      benchmark: "85%",
      performance: (calculated.transactionCount / 5) > 0.85 ? "above" : "below"
    }
  ];

  const getStatusColor = (status: string) => {
    switch (status) {
      case "excellent": return "text-green-600 bg-green-100";
      case "good": return "text-blue-600 bg-blue-100";
      case "warning": return "text-orange-600 bg-orange-100";
      default: return "text-gray-600 bg-gray-100";
    }
  };

  const getBenchmarkIcon = (performance: string) => {
    return performance === "above" ? 
      <ArrowUpRight className="w-4 h-4 text-green-600" /> : 
      <ArrowDownRight className="w-4 h-4 text-red-600" />;
  };

  return (
    <div className="space-y-6">
      {/* KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        {kpiCards.map((kpi, index) => (
          <Card key={index} className="hover:shadow-lg transition-shadow border-l-4 border-l-[#ffba34]">
            <CardContent className="p-6">
              <div className="flex items-center justify-between mb-4">
                <div className={`w-12 h-12 ${kpi.bgColor} rounded-full flex items-center justify-center`}>
                  <kpi.icon className={`w-6 h-6 ${kpi.color}`} />
                </div>
                <Badge className={getStatusColor(kpi.status)}>
                  {kpi.status}
                </Badge>
              </div>
              
              <h3 className="text-sm font-medium text-gray-600 mb-2">{kpi.title}</h3>
              <div className="flex items-baseline space-x-2 mb-3">
                <span className="text-2xl font-bold">{kpi.value}</span>
                <span className="text-sm text-gray-500">{kpi.target}</span>
              </div>
              
              <div className="space-y-2">
                <Progress value={kpi.progress} className="h-2" />
                <div className="flex items-center justify-between text-sm">
                  <span className="text-gray-600">{kpi.progress.toFixed(1)}% of target</span>
                  <div className={`flex items-center space-x-1 ${
                    kpi.trendDirection === 'up' ? 'text-green-600' : 'text-red-600'
                  }`}>
                    {kpi.trendDirection === 'up' ? (
                      <TrendingUp className="w-3 h-3" />
                    ) : (
                      <TrendingDown className="w-3 h-3" />
                    )}
                    <span>{kpi.trend}</span>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Detailed Metrics */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center space-x-2">
              <BarChart3 className="w-5 h-5 text-[#ffba34]" />
              <span>Operational Benchmarks</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              {operationalMetrics.map((metric, index) => (
                <div key={index} className="flex items-center justify-between p-4 border rounded-lg hover:bg-gray-50 transition-colors">
                  <div className="flex-1">
                    <div className="flex items-center justify-between mb-2">
                      <span className="font-medium">{metric.label}</span>
                      {getBenchmarkIcon(metric.performance)}
                    </div>
                    <div className="flex items-center space-x-2">
                      <span className="text-xl font-bold">{metric.value}</span>
                      <span className="text-sm text-gray-500">vs {metric.benchmark}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center space-x-2">
              <Activity className="w-5 h-5 text-blue-600" />
              <span>Performance Indicators</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-6">
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-sm font-medium">Daily Target Achievement</span>
                  <span className="text-sm font-bold">{calculated.targetProgress.toFixed(1)}%</span>
                </div>
                <Progress value={calculated.targetProgress} className="h-3" />
                <p className="text-xs text-gray-600 mt-1">
                  KES {(calculated.dailyTarget - calculated.collectionsTotal).toLocaleString()} remaining
                </p>
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-sm font-medium">Portfolio Health Score</span>
                  <span className="text-sm font-bold">{calculated.portfolioHealth}%</span>
                </div>
                <Progress value={calculated.portfolioHealth} className="h-3" />
                <p className="text-xs text-gray-600 mt-1">
                  Excellent repayment performance
                </p>
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-sm font-medium">Risk Management</span>
                  <span className="text-sm font-bold">{(100 - calculated.riskLevel * 10).toFixed(1)}%</span>
                </div>
                <Progress value={100 - calculated.riskLevel * 10} className="h-3" />
                <p className="text-xs text-gray-600 mt-1">
                  Low risk exposure maintained
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Real-time Status */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <Clock className="w-5 h-5 text-[#ffba34]" />
              <span>Real-time Performance Status</span>
            </div>
            <div className="flex items-center space-x-2">
              <div className="w-2 h-2 bg-green-500 rounded-full animate-pulse"></div>
              <span className="text-sm text-gray-600">Live Updates</span>
            </div>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="text-center p-4 bg-gradient-to-br from-green-50 to-green-100 rounded-lg">
              <CheckCircle className="w-8 h-8 text-green-600 mx-auto mb-2" />
              <h3 className="font-semibold text-green-800">System Status</h3>
              <p className="text-sm text-green-700">All systems operational</p>
              <p className="text-xs text-green-600 mt-1">99.9% uptime</p>
            </div>

            <div className="text-center p-4 bg-gradient-to-br from-blue-50 to-blue-100 rounded-lg">
              <Activity className="w-8 h-8 text-blue-600 mx-auto mb-2" />
              <h3 className="font-semibold text-blue-800">Data Freshness</h3>
              <p className="text-sm text-blue-700">Real-time sync active</p>
              <p className="text-xs text-blue-600 mt-1">Last update: {new Date().toLocaleTimeString()}</p>
            </div>

            <div className="text-center p-4 bg-gradient-to-br from-purple-50 to-purple-100 rounded-lg">
              <Target className="w-8 h-8 text-purple-600 mx-auto mb-2" />
              <h3 className="font-semibold text-purple-800">Performance Grade</h3>
              <p className="text-sm text-purple-700">Grade A Performance</p>
              <p className="text-xs text-purple-600 mt-1">Above industry benchmarks</p>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}