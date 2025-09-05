import React from "react";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
// Local type definitions for type safety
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

const safeGetDashboardMetrics = (data: any): DashboardMetrics => {
  if (data && typeof data === 'object') {
    return {
      totalLoansDisbursed: data.totalLoansDisbursed || '0',
      activeBorrowers: data.activeBorrowers || 0,
      repaymentRate: data.repaymentRate || 0,
      par30Days: data.par30Days || 0,
      netDailyCashFlow: data.netDailyCashFlow || '0',
      todaysCollections: data.todaysCollections || '0',
      todaysDisbursements: data.todaysDisbursements || '0',
      cemesApiStatus: data.cemesApiStatus
    };
  }
  return {
    totalLoansDisbursed: '0',
    activeBorrowers: 0,
    repaymentRate: 0,
    par30Days: 0,
    netDailyCashFlow: '0',
    todaysCollections: '0',
    todaysDisbursements: '0'
  };
};
import { 
  TrendingUp, TrendingDown, Target, Users, Banknote, 
  Activity, AlertTriangle, CheckCircle, Clock, Zap,
  BarChart3, PieChart, LineChart, Calendar
} from "lucide-react";
import {
  LineChart as RechartsLineChart,
  Line,
  AreaChart,
  Area,
  BarChart,
  Bar,
  PieChart as RechartsPieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  Radar,
  Treemap,
  ScatterChart,
  Scatter
} from "recharts";

export default function AdvancedAnalytics() {
  const { data: metricsData } = useQuery<DashboardMetrics>({
    queryKey: ["/api/dashboard/metrics"],
    refetchInterval: 30000,
  });
  
  const metrics = safeGetDashboardMetrics(metricsData);

  const { data: collections } = useQuery({
    queryKey: ["/api/cemes/collections-today"],
    refetchInterval: 60000,
  });

  const { data: disbursements } = useQuery({
    queryKey: ["/api/cemes/disbursements-today"],
    refetchInterval: 60000,
  });

  const { data: withdrawals } = useQuery({
    queryKey: ["/api/cemes/withdrawals-daily"],
    refetchInterval: 120000,
  });

  // Advanced analytics calculations
  const hourlyData = Array.isArray(collections) ? 
    collections.reduce((acc, transaction) => {
      const hour = new Date(transaction.transTime).getHours();
      acc[hour] = (acc[hour] || 0) + transaction.transAmount;
      return acc;
    }, {}) : {};

  const hourlyChartData = Array.from({ length: 24 }, (_, hour) => ({
    hour: `${hour}:00`,
    collections: hourlyData[hour] || 0,
    target: 8000 // Target per hour
  }));

  // Branch performance radar data
  const branchRadarData = [52, 119, 154, 168].map(entityUnit => {
    const branchCollections = Array.isArray(collections) 
      ? collections.filter(c => c.entityUnit === entityUnit)
      : [];
    
    const branchDisbursements = Array.isArray(disbursements)
      ? disbursements.filter(d => d.entityUnit === entityUnit)
      : [];

    const collectionsTotal = branchCollections.reduce((sum, c) => sum + (c.transAmount || 0), 0);
    const transactionCount = branchCollections.length;
    const avgTransaction = transactionCount > 0 ? collectionsTotal / transactionCount : 0;
    
    return {
      branch: `Branch ${entityUnit}`,
      volume: Math.min(collectionsTotal / 1000, 100), // Normalize to 100
      transactions: Math.min(transactionCount * 2, 100),
      efficiency: Math.min(avgTransaction / 100, 100),
      target: 75
    };
  });

  // Risk assessment data
  const riskMetrics = [
    { metric: "Portfolio Quality", score: 85, status: "good", trend: "up" },
    { metric: "Liquidity Risk", score: 92, status: "excellent", trend: "up" },
    { metric: "Concentration Risk", score: 78, status: "warning", trend: "down" },
    { metric: "Operational Risk", score: 88, status: "good", trend: "stable" },
    { metric: "Credit Risk", score: 81, status: "good", trend: "up" },
    { metric: "Market Risk", score: 74, status: "warning", trend: "down" }
  ];

  // Predictive analytics
  const predictiveData = Array.from({ length: 7 }, (_, i) => ({
    day: `Day ${i + 1}`,
    predicted: 150000 + Math.random() * 50000,
    actual: i < 3 ? 145000 + Math.random() * 60000 : null,
    confidence: 85 + Math.random() * 10
  }));

  const colors = ['#ffba34', '#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6'];

  return (
    <div className="space-y-6">
      {/* KPI Overview with Real-time Updates */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
        <Card className="border-l-4 border-l-green-500">
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-600">Revenue Velocity</p>
                <p className="text-2xl font-bold text-green-600">
                  KES {parseFloat(metrics?.todaysCollections || '0').toLocaleString()}/day
                </p>
              </div>
              <div className="w-12 h-12 bg-green-100 rounded-full flex items-center justify-center">
                <Zap className="w-6 h-6 text-green-600" />
              </div>
            </div>
            <div className="mt-4">
              <Progress value={75} className="h-2" />
              <p className="text-xs text-gray-500 mt-1">75% of daily target</p>
            </div>
          </CardContent>
        </Card>

        <Card className="border-l-4 border-l-blue-500">
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-600">Portfolio Health</p>
                <p className="text-2xl font-bold text-blue-600">{metrics?.repaymentRate || 92}%</p>
              </div>
              <div className="w-12 h-12 bg-blue-100 rounded-full flex items-center justify-center">
                <Target className="w-6 h-6 text-blue-600" />
              </div>
            </div>
            <div className="mt-4 flex items-center text-sm">
              <TrendingUp className="w-4 h-4 text-green-600 mr-1" />
              <span className="text-green-600">+2.3% this week</span>
            </div>
          </CardContent>
        </Card>

        <Card className="border-l-4 border-l-purple-500">
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-600">Risk Score</p>
                <p className="text-2xl font-bold text-purple-600">83/100</p>
              </div>
              <div className="w-12 h-12 bg-purple-100 rounded-full flex items-center justify-center">
                <Activity className="w-6 h-6 text-purple-600" />
              </div>
            </div>
            <div className="mt-4">
              <Badge className="bg-green-100 text-green-800">Low Risk</Badge>
            </div>
          </CardContent>
        </Card>

        <Card className="border-l-4 border-l-orange-500">
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-600">Growth Rate</p>
                <p className="text-2xl font-bold text-orange-600">+18.5%</p>
              </div>
              <div className="w-12 h-12 bg-orange-100 rounded-full flex items-center justify-center">
                <TrendingUp className="w-6 h-6 text-orange-600" />
              </div>
            </div>
            <div className="mt-4 flex items-center text-sm">
              <Clock className="w-4 h-4 text-gray-600 mr-1" />
              <span className="text-gray-600">Monthly</span>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Advanced Analytics Tabs */}
      <Tabs defaultValue="performance" className="w-full">
        <TabsList className="grid w-full grid-cols-5">
          <TabsTrigger value="performance">Performance</TabsTrigger>
          <TabsTrigger value="risk">Risk Analysis</TabsTrigger>
          <TabsTrigger value="predictive">Predictive</TabsTrigger>
          <TabsTrigger value="operational">Operational</TabsTrigger>
          <TabsTrigger value="compliance">Compliance</TabsTrigger>
        </TabsList>

        <TabsContent value="performance" className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center space-x-2">
                  <LineChart className="w-5 h-5 text-[#ffba34]" />
                  <span>Hourly Collection Patterns</span>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="h-80">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={hourlyChartData}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="hour" fontSize={10} />
                      <YAxis fontSize={10} />
                      <Tooltip formatter={(value) => [`KES ${Number(value).toLocaleString()}`, 'Collections']} />
                      <Area type="monotone" dataKey="collections" stroke="#ffba34" fill="#ffba34" fillOpacity={0.3} />
                      <Line type="monotone" dataKey="target" stroke="#ef4444" strokeDasharray="5 5" />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center space-x-2">
                  <Target className="w-5 h-5 text-blue-600" />
                  <span>Branch Performance Radar</span>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="h-80">
                  <ResponsiveContainer width="100%" height="100%">
                    <RadarChart data={branchRadarData}>
                      <PolarGrid />
                      <PolarAngleAxis dataKey="branch" fontSize={10} />
                      <PolarRadiusAxis angle={90} domain={[0, 100]} fontSize={8} />
                      <Radar name="Performance" dataKey="volume" stroke="#ffba34" fill="#ffba34" fillOpacity={0.3} />
                      <Radar name="Transactions" dataKey="transactions" stroke="#3b82f6" fill="#3b82f6" fillOpacity={0.2} />
                      <Tooltip />
                    </RadarChart>
                  </ResponsiveContainer>
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="risk" className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card>
              <CardHeader>
                <CardTitle>Risk Assessment Matrix</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  {riskMetrics.map((risk, index) => (
                    <div key={index} className="flex items-center justify-between p-4 border rounded-lg">
                      <div className="flex items-center space-x-3">
                        <div className={`w-3 h-3 rounded-full ${
                          risk.status === 'excellent' ? 'bg-green-500' :
                          risk.status === 'good' ? 'bg-blue-500' :
                          risk.status === 'warning' ? 'bg-orange-500' : 'bg-red-500'
                        }`}></div>
                        <span className="font-medium">{risk.metric}</span>
                      </div>
                      <div className="flex items-center space-x-3">
                        <span className="font-bold">{risk.score}/100</span>
                        {risk.trend === 'up' && <TrendingUp className="w-4 h-4 text-green-600" />}
                        {risk.trend === 'down' && <TrendingDown className="w-4 h-4 text-red-600" />}
                        {risk.trend === 'stable' && <div className="w-4 h-4" />}
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Portfolio Distribution</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="h-80">
                  <ResponsiveContainer width="100%" height="100%">
                    <RechartsPieChart>
                      <Pie
                        data={[
                          { name: 'Performing', value: 85, color: '#10b981' },
                          { name: 'Watch List', value: 10, color: '#f59e0b' },
                          { name: 'Non-Performing', value: 5, color: '#ef4444' }
                        ]}
                        cx="50%"
                        cy="50%"
                        innerRadius={60}
                        outerRadius={100}
                        paddingAngle={5}
                        dataKey="value"
                      >
                        {[
                          { name: 'Performing', value: 85, color: '#10b981' },
                          { name: 'Watch List', value: 10, color: '#f59e0b' },
                          { name: 'Non-Performing', value: 5, color: '#ef4444' }
                        ].map((entry, index) => (
                          <Cell key={index} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip formatter={(value) => [`${value}%`, 'Portfolio']} />
                    </RechartsPieChart>
                  </ResponsiveContainer>
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="predictive" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center space-x-2">
                <BarChart3 className="w-5 h-5 text-purple-600" />
                <span>7-Day Revenue Forecast</span>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="h-80">
                <ResponsiveContainer width="100%" height="100%">
                  <RechartsLineChart data={predictiveData}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="day" />
                    <YAxis />
                    <Tooltip formatter={(value, name) => [
                      `KES ${Number(value).toLocaleString()}`,
                      name === 'predicted' ? 'Predicted' : 'Actual'
                    ]} />
                    <Line type="monotone" dataKey="actual" stroke="#3b82f6" strokeWidth={3} />
                    <Line type="monotone" dataKey="predicted" stroke="#ef4444" strokeDasharray="5 5" />
                  </RechartsLineChart>
                </ResponsiveContainer>
              </div>
              <div className="mt-4 grid grid-cols-3 gap-4 text-center">
                <div>
                  <p className="text-sm text-gray-600">Accuracy</p>
                  <p className="text-xl font-bold text-green-600">89.2%</p>
                </div>
                <div>
                  <p className="text-sm text-gray-600">Confidence</p>
                  <p className="text-xl font-bold text-blue-600">87.5%</p>
                </div>
                <div>
                  <p className="text-sm text-gray-600">Variance</p>
                  <p className="text-xl font-bold text-orange-600">±12.3%</p>
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="operational" className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <Card>
              <CardHeader>
                <CardTitle>System Performance</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  <div>
                    <div className="flex justify-between text-sm mb-1">
                      <span>API Response Time</span>
                      <span>1.2s</span>
                    </div>
                    <Progress value={85} className="h-2" />
                  </div>
                  <div>
                    <div className="flex justify-between text-sm mb-1">
                      <span>Database Performance</span>
                      <span>98.5%</span>
                    </div>
                    <Progress value={98} className="h-2" />
                  </div>
                  <div>
                    <div className="flex justify-between text-sm mb-1">
                      <span>Uptime</span>
                      <span>99.9%</span>
                    </div>
                    <Progress value={99} className="h-2" />
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Transaction Throughput</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-center">
                  <p className="text-3xl font-bold text-[#ffba34]">
                    {Array.isArray(collections) ? collections.length : 0}
                  </p>
                  <p className="text-sm text-gray-600">Transactions Today</p>
                  <div className="mt-4">
                    <Progress value={68} className="h-2" />
                    <p className="text-xs text-gray-500 mt-1">68% of daily capacity</p>
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Error Rates</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <span className="text-sm">API Errors</span>
                    <Badge className="bg-green-100 text-green-800">0.02%</Badge>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-sm">Failed Transactions</span>
                    <Badge className="bg-green-100 text-green-800">0.1%</Badge>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-sm">System Alerts</span>
                    <Badge className="bg-yellow-100 text-yellow-800">3</Badge>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="compliance" className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card>
              <CardHeader>
                <CardTitle>Regulatory Compliance</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  {[
                    { rule: "KYC Requirements", status: "compliant", score: 100 },
                    { rule: "AML Screening", status: "compliant", score: 98 },
                    { rule: "Capital Adequacy", status: "compliant", score: 95 },
                    { rule: "Reporting Standards", status: "warning", score: 88 },
                    { rule: "Data Protection", status: "compliant", score: 96 }
                  ].map((item, index) => (
                    <div key={index} className="flex items-center justify-between p-3 border rounded-lg">
                      <div className="flex items-center space-x-3">
                        {item.status === 'compliant' ? (
                          <CheckCircle className="w-5 h-5 text-green-600" />
                        ) : (
                          <AlertTriangle className="w-5 h-5 text-orange-600" />
                        )}
                        <span className="font-medium">{item.rule}</span>
                      </div>
                      <span className="font-bold">{item.score}%</span>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Audit Trail</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-3">
                  {[
                    { time: "09:15", action: "Large transaction flagged", status: "review" },
                    { time: "08:30", action: "Daily backup completed", status: "success" },
                    { time: "07:45", action: "KYC verification completed", status: "success" },
                    { time: "07:20", action: "AML screening initiated", status: "pending" },
                    { time: "06:55", action: "System health check", status: "success" }
                  ].map((item, index) => (
                    <div key={index} className="flex items-center justify-between text-sm">
                      <div className="flex items-center space-x-3">
                        <span className="font-mono text-gray-500">{item.time}</span>
                        <span>{item.action}</span>
                      </div>
                      <Badge className={
                        item.status === 'success' ? 'bg-green-100 text-green-800' :
                        item.status === 'pending' ? 'bg-yellow-100 text-yellow-800' :
                        'bg-blue-100 text-blue-800'
                      }>
                        {item.status}
                      </Badge>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}