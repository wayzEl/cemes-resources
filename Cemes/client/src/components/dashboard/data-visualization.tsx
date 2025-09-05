import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "../ui/card";
import { Badge } from "../ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../ui/select";
import { 
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  LineChart, Line, AreaChart, Area, PieChart, Pie, Cell,
  ScatterChart, Scatter, RadarChart, PolarGrid, PolarAngleAxis, PolarRadiusAxis, Radar,
  Treemap, FunnelChart, Funnel, LabelList, ComposedChart,
  Rectangle
} from "recharts";
import { 
  TrendingUp, Calendar, Filter, Download, Share2, 
  BarChart3, PieChart as PieIcon, LineChart as LineIcon,
  Target, Users, Banknote, Clock
} from "lucide-react";
import { useBranch } from "@/lib/branch-context";
import ROEfficiencyRadar from "./ro-efficiency-radar.js";

export default function DataVisualization() {
  const [timeRange, setTimeRange] = useState("7d");
  const [chartType, setChartType] = useState("overview");
  const { selectedBranch } = useBranch();

  // Dynamic date range for external cashflow (yesterday -> today)
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  const fmt = (d: Date) => d.toISOString().slice(0, 10);
  const startDate = fmt(yesterday);
  const endDate = fmt(today);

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

  // Performance funnel from backend API using selected branch
  const branchId = selectedBranch?.entityUnit ?? null;
  const { data: funnelApi } = useQuery({
    queryKey: ["/api/cemes/monthly-performance-funnel", branchId],
    enabled: !!branchId,
    queryFn: async () => {
      const resp = await fetch(`/api/cemes/monthly-performance-funnel?branchId=${branchId}`);
      if (!resp.ok) throw new Error("Failed to fetch performance funnel");
      return resp.json();
    },
    staleTime: 180000,
    refetchInterval: 300000,
  });

  // External CollectionsToday data for Flow Analysis chart via internal proxy (avoids CORS)
  const { data: externalCollections } = useQuery({
    queryKey: [
      "/api/cemes/collections-today",
      branchId,
      startDate,
      endDate,
    ],
    enabled: !!branchId,
    queryFn: async () => {
      const url = `/api/cemes/collections-today?investorId=33906&branch=${branchId}&startDate=${startDate}&endDate=${endDate}`;
      const resp = await fetch(url);
      if (!resp.ok) throw new Error("Failed to fetch CollectionsToday via proxy");
      return resp.json();
    },
    refetchInterval: 60000,
  });

  // Process hourly data for heatmap
  const hourlyData = Array.from({ length: 24 }, (_, hour) => {
    const hourCollections = Array.isArray(collections) ? 
      collections.filter(c => new Date(c.transTime).getHours() === hour) : [];
    
    return {
      hour: `${hour}:00`,
      transactions: hourCollections.length,
      amount: hourCollections.reduce((sum, c) => sum + c.transAmount, 0),
      intensity: Math.min(hourCollections.length * 5, 100) // For heat intensity
    };
  });

  // Hourly data for Flow Analysis tab (from external API)
  const flowHourlyData = Array.from({ length: 24 }, (_, hour) => {
    const ext = Array.isArray(externalCollections) ? externalCollections : [];
    const hourItems = ext.filter((item: any) => {
      const t = item?.transTime ?? item?.date ?? item?.createdAt;
      if (!t) return false;
      const dt = new Date(t);
      return dt.getHours() === hour;
    });
    const amount = hourItems.reduce((sum: number, it: any) => sum + (Number(it?.transAmount ?? it?.amount ?? 0)), 0);
    return {
      hour: `${hour}:00`,
      transactions: hourItems.length,
      amount,
      intensity: Math.min(hourItems.length * 5, 100),
    };
  });

  // Branch comparison data
  const branchData = [52, 119, 154, 168].map(entityUnit => {
    const branchCollections = Array.isArray(collections) ? 
      collections.filter(c => c.entityUnit === entityUnit) : [];
    
    const branchDisbursements = Array.isArray(disbursements) ?
      disbursements.filter(d => d.entityUnit === entityUnit) : [];

    const collectionsTotal = branchCollections.reduce((sum, c) => sum + c.transAmount, 0);
    const disbursementsTotal = branchDisbursements.reduce((sum, d) => sum + d.disbursedAmount, 0);
    
    return {
      branch: `Branch ${entityUnit}`,
      entityUnit,
      collections: collectionsTotal,
      disbursements: disbursementsTotal,
      transactions: branchCollections.length,
      efficiency: branchCollections.length > 0 ? collectionsTotal / branchCollections.length : 0,
      netFlow: collectionsTotal - disbursementsTotal
    };
  });

  // Loan Product Distribution (sized by loanCount)
  const { data: productDistRaw } = useQuery({
    queryKey: ["/api/cemes/monthly-disbursement-per-branch", branchId],
    enabled: !!branchId,
    queryFn: async () => {
      const resp = await fetch(`/api/cemes/monthly-disbursement-per-branch?BranchId=${branchId}`);
      if (!resp.ok) throw new Error("Failed to fetch product distribution");
      return resp.json();
    },
    refetchInterval: 300000,
    staleTime: 180000,
  });

  const productDistribution = Array.isArray(productDistRaw) ? productDistRaw : [];
  const totalLoans = productDistribution.reduce((s: number, r: any) => s + (Number(r?.loanCount) || 0), 0);

  // Performance funnel based on real data
  const totalCollections = Array.isArray(collections) ? collections.length : 0;
  const totalDisbursements = Array.isArray(disbursements) ? disbursements.length : 0;
  const totalCollectionAmount = Array.isArray(collections) ? 
    collections.reduce((sum, c) => sum + c.transAmount, 0) : 0;
  const totalDisbursedAmount = Array.isArray(disbursements) ? 
    disbursements.reduce((sum, d) => sum + d.disbursedAmount, 0) : 0;

  // Calculate funnel stages: Prefer backend data, fallback to estimated
  const stageColor: Record<string, string> = {
    "Active": "#10b981",
    "Inactive": "#f59e0b",
    "New Customers": "#3b82f6",
    "Dropout": "#ef4444",
    "Watchlist": "#8b5cf6",
    "Write-off": "#9ca3af",
    "Dormant": "#ef4444",
    "NBR": "#10b981",
  };

  // Desired top-down order for display
  const desiredOrder = [
    'Dropout',
    'Inactive',
    'Watchlist',
    'New Customers',
    'Active',
    'Write-off',
  ];

  const orderIndex = (name: string) => {
    const i = desiredOrder.indexOf(name);
    return i === -1 ? Number.MAX_SAFE_INTEGER : i;
  };

  const apiFunnelData = Array.isArray(funnelApi?.stages)
    ? funnelApi.stages
        .map((s: any) => ({
          name: s.name,
          value: s.value,
          fill: stageColor[s.name] || "#3b82f6",
          percentage: s.percentage ?? 100,
        }))
        .sort((a: any, b: any) => orderIndex(a.name) - orderIndex(b.name))
    : null;

  const fallbackFunnel = [
    { name: 'Dormant', value: Math.round(totalCollections * 0.15) || 23, fill: '#ef4444', percentage: 100 },
    { name: 'Inactive', value: Math.round(totalCollections * 0.25) || 38, fill: '#f59e0b', percentage: 165 },
    { name: 'Active', value: Math.round(totalCollections * 0.35) || 54, fill: '#10b981', percentage: 235 },
    { name: 'NBR', value: Math.round(totalCollections * 0.25) || 38, fill: '#10b981', percentage: 165 },
  ].sort((a: any, b: any) => orderIndex(a.name) - orderIndex(b.name));

  const funnelData = apiFunnelData && apiFunnelData.length > 0 ? apiFunnelData : fallbackFunnel;

  // Risk heat map data
  const riskData = branchData.map(branch => ({
    ...branch,
    riskScore: Math.max(0, 100 - (branch.efficiency / 100) * 10 - Math.random() * 20),
    exposure: branch.collections * 0.15 // Assume 15% exposure
  }));

  const colors = ['#ffba34', '#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6'];

  const CustomTooltip = ({ active, payload, label }: any) => {
    if (active && payload && payload.length) {
      return (
        <div className="bg-white p-3 border border-gray-200 rounded-lg shadow-lg">
          <p className="font-semibold">{label}</p>
          {payload.map((entry, index) => (
            <p key={index} style={{ color: entry.color }}>
              {entry.name}: {typeof entry.value === 'number' ? 
                entry.value.toLocaleString() : entry.value}
            </p>
          ))}
        </div>
      );
    }
    return null;
  }

  const FunnelTooltip = ({ active, payload }: any) => {
    if (active && payload && payload.length) {
      const data = payload[0].payload;
      return (
        <div className="bg-white p-3 border border-gray-200 rounded-lg shadow-lg">
          <p className="text-sm font-medium text-gray-900">{data.name}</p>
          <p className="text-sm text-gray-600">Count: {data.value?.toLocaleString()}</p>
          <p className="text-sm text-gray-600">Conversion: {data.percentage}%</p>
        </div>
      );
    }
    return null;
  };

  return (
    <div className="space-y-6">
      {/* Status Indicator */}
      <div className="flex items-center justify-end space-x-2">
        <Badge className="bg-green-100 text-green-800">
          {Array.isArray(collections) ? collections.length : 0} Data Points
        </Badge>
        <div className="w-2 h-2 bg-green-500 rounded-full animate-pulse"></div>
      </div>

      <Tabs defaultValue="performance" className="w-full">
        <TabsList className="grid w-full grid-cols-4">
          <TabsTrigger value="performance">Performance</TabsTrigger>
          <TabsTrigger value="distribution">Distribution</TabsTrigger>
          <TabsTrigger value="flow">Flow Analysis</TabsTrigger>
          <TabsTrigger value="heatmap">Heat Map</TabsTrigger>
        </TabsList>

        <TabsContent value="performance" className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center space-x-2">
                  <BarChart3 className="w-5 h-5 text-[#ffba34]" />
                  <span>Hourly Transaction Volume</span>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="h-80">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={hourlyData}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="hour" fontSize={10} />
                      <YAxis yAxisId="left" fontSize={10} />
                      <YAxis yAxisId="right" orientation="right" fontSize={10} />
                      <Tooltip content={<CustomTooltip active={false} payload={[]} label="" />} />
                      <Bar yAxisId="left" dataKey="transactions" fill="#ffba34" />
                      <Line yAxisId="right" type="monotone" dataKey="amount" stroke="#3b82f6" strokeWidth={2} />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center space-x-2">
                  <Target className="w-5 h-5 text-blue-600" />
                  <span>Performance Funnel</span>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="h-80">
                  <ResponsiveContainer width="100%" height="100%">
                    <FunnelChart>
                      <Tooltip content={<FunnelTooltip active={false} payload={[]} />} />
                      <Funnel dataKey="value" data={funnelData} isAnimationActive>
                        <LabelList position="center" fill="#fff" stroke="none" />
                      </Funnel>
                    </FunnelChart>
                  </ResponsiveContainer>
                </div>
                <div className="mt-4 space-y-2">
                  <div className="text-sm text-gray-600 mb-3">
                    <span className="font-medium">Performance Summary:</span>
                  </div>
                  {funnelData.map((stage, index) => (
                    <div key={index} className="flex justify-between items-center text-sm">
                      <div className="flex items-center space-x-2">
                        <div 
                          className="w-3 h-3 rounded-full"
                          style={{ backgroundColor: stage.fill }}
                        ></div>
                        <span>{stage.name}</span>
                      </div>
                      <div className="flex items-center space-x-3">
                        <span className="font-medium">{stage.value.toLocaleString()}</span>
                        <span className="text-gray-500 w-12 text-right">{stage.percentage}%</span>
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="distribution" className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card>
              <CardHeader>
                <CardTitle>Loan Product Distribution</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="h-80">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={productDistribution}
                        cx="50%"
                        cy="50%"
                        innerRadius={60}
                        outerRadius={120}
                        paddingAngle={5}
                        dataKey="loanCount"
                        nameKey="productName"
                      >
                        {productDistribution.map((entry: any, index: number) => (
                          <Cell key={index} fill={colors[index % colors.length]} />
                        ))}
                      </Pie>
                      <Tooltip formatter={(value: any, name: any, ctx: any) => {
                        const row = ctx?.payload;
                        const amount = Number(row?.disbursedAmount || 0);
                        return [`${value} loans${amount ? ` | KES ${amount.toLocaleString()}` : ''}`, row?.productName || '']
                      }} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="mt-4 grid grid-cols-2 gap-2">
                  {productDistribution.map((row: any, index: number) => {
                    const pct = totalLoans > 0 ? Math.round((Number(row?.loanCount || 0) / totalLoans) * 100) : 0;
                    return (
                      <div key={index} className="flex items-center justify-between gap-2 text-sm">
                        <div className="flex items-center gap-2">
                          <div className="w-3 h-3 rounded-full" style={{ backgroundColor: colors[index % colors.length] }}></div>
                          <span className="truncate max-w-[10rem]" title={row?.productName}>{row?.productName || 'Unknown'}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="font-medium tabular-nums">{row?.loanCount ?? 0}</span>
                          <span className="text-gray-500 w-10 text-right">{pct}%</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>RO Efficiency Radar</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="h-80">
                  <ROEfficiencyRadar embedded />
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>


        <TabsContent value="flow" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Cash Flow Patterns</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="h-96">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={flowHourlyData}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="hour" />
                    <YAxis />
                    <Tooltip content={<CustomTooltip active={false} payload={[]} label="" />} />
                    <Area type="monotone" dataKey="amount" stroke="#ffba34" fill="#ffba34" fillOpacity={0.6} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="heatmap" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Activity Heat Map</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-12 gap-1">
                {hourlyData.map((hour, index) => (
                  <div
                    key={index}
                    className={`h-8 rounded flex items-center justify-center text-xs font-medium ${
                      hour.intensity > 75 ? 'bg-red-500 text-white' :
                      hour.intensity > 50 ? 'bg-orange-400 text-white' :
                      hour.intensity > 25 ? 'bg-yellow-400 text-black' :
                      hour.intensity > 10 ? 'bg-green-400 text-black' :
                      'bg-gray-200 text-gray-600'
                    }`}
                    title={`${hour.hour}: ${hour.transactions} transactions, KES ${hour.amount.toLocaleString()}`}
                  >
                    {index}
                  </div>
                ))}
              </div>
              <div className="mt-4 flex items-center justify-between text-sm text-gray-600">
                <span>Low Activity</span>
                <div className="flex items-center space-x-1">
                  <div className="w-4 h-4 bg-gray-200 rounded"></div>
                  <div className="w-4 h-4 bg-green-400 rounded"></div>
                  <div className="w-4 h-4 bg-yellow-400 rounded"></div>
                  <div className="w-4 h-4 bg-orange-400 rounded"></div>
                  <div className="w-4 h-4 bg-red-500 rounded"></div>
                </div>
                <span>High Activity</span>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}