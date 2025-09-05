import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { LoadingOverlay } from "@/components/ui/loading-dots";
import { Phone, MessageCircle, AlertTriangle, Clock, CheckCircle, Filter, MoreHorizontal, TrendingUp, Users, Target } from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, ResponsiveContainer, Tooltip } from "recharts";
import { useBranch } from "@/lib/branch-context";

// CEMES Monitor API Base URL
const MONITOR_API_BASE = "https://monitor.cemesportal.com/api/v1/dashboard";

export default function Communication() {
  const { selectedBranch } = useBranch();
  const [analyticsLevel, setAnalyticsLevel] = useState<"week" | "month">("week");
  const today = new Date().toISOString().split('T')[0]; // YYYY-MM-DD format

  // Fetch communication metrics
  const { data: metrics, isLoading: isLoadingMetrics } = useQuery({
    queryKey: ['monitor-metrics', selectedBranch?.name, today],
    queryFn: async () => {
      const params = new URLSearchParams({ date: today });
      if (selectedBranch?.name) {
        params.append('branch', selectedBranch.name);
      }
      const response = await fetch(`${MONITOR_API_BASE}/metrics?${params}`);
      if (!response.ok) throw new Error('Failed to fetch metrics');
      return response.json();
    },
    refetchInterval: 30000, // Refresh every 30 seconds
  });

  // Fetch recent calls
  const { data: recentCalls, isLoading: isLoadingCalls } = useQuery({
    queryKey: ['monitor-recent-calls', selectedBranch?.name],
    queryFn: async () => {
      const params = new URLSearchParams({ limit: '10' });
      if (selectedBranch?.name) {
        params.append('branch', selectedBranch.name);
      }
      const response = await fetch(`${MONITOR_API_BASE}/recent-calls?${params}`);
      if (!response.ok) throw new Error('Failed to fetch recent calls');
      return response.json();
    },
    refetchInterval: 10000, // Refresh every 10 seconds for live data
  });

  // Fetch call analytics
  const { data: callAnalytics, isLoading: isLoadingAnalytics } = useQuery({
    queryKey: ['monitor-call-analytics', selectedBranch?.name, analyticsLevel],
    queryFn: async () => {
      const params = new URLSearchParams({ period: analyticsLevel });
      if (selectedBranch?.name) {
        params.append('branch', selectedBranch.name);
      }
      const response = await fetch(`${MONITOR_API_BASE}/call-analytics?${params}`);
      if (!response.ok) throw new Error('Failed to fetch call analytics');
      return response.json();
    },
    refetchInterval: 60000, // Refresh every minute
  });

  // Fetch insights
  const { data: insights, isLoading: isLoadingInsights } = useQuery({
    queryKey: ['monitor-insights', selectedBranch?.name, 'day'],
    queryFn: async () => {
      const params = new URLSearchParams({ period: 'day' });
      if (selectedBranch?.name) {
        params.append('branch', selectedBranch.name);
      }
      const response = await fetch(`${MONITOR_API_BASE}/insights?${params}`);
      if (!response.ok) throw new Error('Failed to fetch insights');
      return response.json();
    },
    refetchInterval: 300000, // Refresh every 5 minutes
  });

  const { data: agents, isLoading: isLoadingAgents } = useQuery({
    queryKey: ["/api/agents"],
  });

  // Format metrics data for KPIs
  const communicationKPIs = React.useMemo(() => {
    if (!metrics) {
      return [
        {
          title: "Today's Calls",
          value: "0",
          icon: Phone,
          change: "0%",
          trend: "neutral",
          color: "bg-blue-100 text-blue-600",
        },
        {
          title: "Missed Calls",
          value: "0",
          icon: AlertTriangle,
          change: "0%",
          trend: "neutral",
          color: "bg-red-100 text-red-600",
        },
        {
          title: "Automated SMS",
          value: "0",
          icon: MessageCircle,
          change: "0%",
          trend: "neutral",
          color: "bg-green-100 text-green-600",
        },
        {
          title: "Avg. Call Duration",
          value: "0s",
          icon: Clock,
          change: "0%",
          trend: "neutral",
          color: "bg-purple-100 text-purple-600",
        },
        {
          title: "Collection Rate",
          value: "0%",
          icon: Target,
          change: "0%",
          trend: "neutral",
          color: "bg-teal-100 text-teal-600",
        },
      ];
    }

    const formatDuration = (seconds: number) => {
      const mins = Math.floor(seconds / 60);
      const secs = seconds % 60;
      return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
    };

    const formatChange = (change: number) => {
      const sign = change >= 0 ? '+' : '';
      return `${sign}${Math.round(change)}%`;
    };

    return [
      {
        title: "Today's Calls",
        value: metrics.today_calls?.total?.toString() || "0",
        icon: Phone,
        change: formatChange(metrics.today_calls?.change_from_yesterday || 0),
        trend: (metrics.today_calls?.change_from_yesterday || 0) >= 0 ? "up" : "down",
        color: "bg-blue-100 text-blue-600",
      },
      {
        title: "Missed Calls",
        value: metrics.missed_calls?.total?.toString() || "0",
        icon: AlertTriangle,
        change: formatChange(metrics.missed_calls?.change_from_yesterday || 0),
        trend: (metrics.missed_calls?.change_from_yesterday || 0) <= 0 ? "up" : "down", // Inverted for missed calls
        color: "bg-red-100 text-red-600",
      },
      {
        title: "Automated SMS",
        value: metrics.automated_sms?.total?.toString() || "0",
        icon: MessageCircle,
        change: formatChange(metrics.automated_sms?.change_from_yesterday || 0),
        trend: (metrics.automated_sms?.change_from_yesterday || 0) >= 0 ? "up" : "down",
        color: "bg-green-100 text-green-600",
      },
      {
        title: "Avg. Call Duration",
        value: formatDuration(metrics.avg_call_duration?.seconds || 0),
        icon: Clock,
        change: formatChange(metrics.avg_call_duration?.change_from_yesterday || 0),
        trend: (metrics.avg_call_duration?.change_from_yesterday || 0) >= 0 ? "up" : "down",
        color: "bg-purple-100 text-purple-600",
      },
      {
        title: "Collection Rate",
        value: `${Math.round((metrics.collection_rate?.rate || 0) * 100)}%`,
        icon: Target,
        change: formatChange(metrics.collection_rate?.change_from_yesterday || 0),
        trend: (metrics.collection_rate?.change_from_yesterday || 0) >= 0 ? "up" : "down",
        color: "bg-teal-100 text-teal-600",
      },
    ];
  }, [metrics]);

  // Format recent calls data
  const callLogs = React.useMemo(() => {
    if (!recentCalls || !Array.isArray(recentCalls)) {
      return [
        {
          time: "--:--",
          borrower: "No recent calls",
          agent: "--",
          status: "No Data",
          statusType: "neutral",
          action: "Check connection",
        },
      ];
    }

    return recentCalls.map((call) => ({
      time: call.time || "--:--",
      borrower: call.borrower || "Unknown Borrower",
      agent: call.agent || "Unknown Agent",
      status: call.status || "Unknown",
      statusType: call.status === "Success" ? "success" : 
                  call.status === "Missed" ? "danger" : "warning",
      action: call.action || "No action",
    }));
  }, [recentCalls]);

  const isLoading = isLoadingMetrics || isLoadingCalls || isLoadingAnalytics || isLoadingInsights || isLoadingAgents;

  if (isLoading) {
    return <LoadingOverlay message="Loading communication data..." />;
  }

  return (
    <div className="space-y-6">
      {/* Communication KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 lg:gap-6">
        {communicationKPIs.map((kpi, index) => {
          const Icon = kpi.icon;
          
          return (
            <Card key={index}>
              <CardContent className="p-6">
                <div className="flex items-center space-x-3 mb-4">
                  <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${kpi.color}`}>
                    <Icon size={20} />
                  </div>
                </div>
                <div className="space-y-2">
                  <p className="text-sm text-gray-600">{kpi.title}</p>
                  <p className="text-2xl font-bold text-gray-900">{kpi.value}</p>
                  <div className={`flex items-center text-sm ${
                    kpi.trend === "up" ? "text-green-600" : "text-red-600"
                  }`}>
                    <TrendingUp className="w-3 h-3 mr-1" />
                    {kpi.change} vs yesterday
                  </div>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Real-Time Call Logs */}
      <Card>
        <CardContent className="p-6">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h3 className="text-lg font-semibold">Real-Time Call Activity</h3>
              <p className="text-sm text-gray-500">Live updates of collection calls and outcomes</p>
            </div>
            <div className="flex items-center space-x-2">
              <Button size="sm" variant="ghost">
                <Filter className="w-4 h-4 mr-1" />
                Filter
              </Button>
              <Button size="sm" variant="ghost">
                <MoreHorizontal className="w-4 h-4" />
              </Button>
            </div>
          </div>

          <div className="space-y-3">
            {/* Desktop Table Headers */}
            <div className="hidden md:grid grid-cols-5 gap-4 text-xs text-gray-500 uppercase tracking-wider pb-2 border-b">
              <span>TIME</span>
              <span>BORROWER</span>
              <span>AGENT</span>
              <span>STATUS</span>
              <span>ACTION</span>
            </div>

            {callLogs.map((log, index) => (
              <div key={index} className="border-b border-gray-100 last:border-0 hover:bg-gray-50 transition-colors">
                {/* Mobile Layout */}
                <div className="md:hidden py-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="font-medium text-gray-900">{log.borrower}</p>
                      <p className="text-sm text-gray-500">{log.agent} • {log.time}</p>
                    </div>
                    <Badge
                      className={`text-xs ${
                        log.statusType === "success"
                          ? "bg-green-100 text-green-800"
                          : log.statusType === "danger"
                          ? "bg-red-100 text-red-800"
                          : "bg-yellow-100 text-yellow-800"
                      }`}
                    >
                      {log.status}
                    </Badge>
                  </div>
                  <p className="text-sm text-gray-600">{log.action}</p>
                </div>

                {/* Desktop Layout */}
                <div className="hidden md:grid grid-cols-5 gap-4 py-3">
                  <div className="flex items-center">
                    <span className="text-sm text-gray-900">{log.time}</span>
                  </div>
                  <div className="flex items-center">
                    <p className="text-sm font-medium text-gray-900">{log.borrower}</p>
                  </div>
                  <div className="flex items-center">
                    <span className="text-sm text-gray-900">{log.agent}</span>
                  </div>
                  <div className="flex items-center">
                    <Badge
                      className={`text-xs ${
                        log.statusType === "success"
                          ? "bg-green-100 text-green-800"
                          : log.statusType === "danger"
                          ? "bg-red-100 text-red-800"
                          : "bg-yellow-100 text-yellow-800"
                      }`}
                    >
                      {log.status}
                    </Badge>
                  </div>
                  <div className="flex items-center">
                    <span className="text-sm text-gray-600">{log.action}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Agent Performance & Analytics */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Agent Performance */}
        <Card>
          <CardContent className="p-6">
            <div className="flex items-center justify-between mb-6">
              <div>
                <h3 className="text-lg font-semibold">Agent Performance</h3>
                <p className="text-sm text-gray-500">Daily collection efficiency metrics</p>
              </div>
              <Button size="sm" variant="ghost" className="text-blue-600">
                View All
              </Button>
            </div>

            <div className="space-y-4">
              {Array.isArray(agents) ? agents.slice(0, 6).map((agent: any, index: number) => (
                <div key={index} className="flex items-center justify-between p-4 bg-gray-50 rounded-lg hover:bg-gray-100 transition-colors">
                  <div className="flex items-center space-x-3">
                    <div className="w-10 h-10 bg-teal-600 rounded-full flex items-center justify-center text-white font-semibold text-sm">
                      {agent.name.split(' ').map(n => n[0]).join('')}
                    </div>
                    <div>
                      <h4 className="font-medium text-gray-900">{agent.name}</h4>
                      <p className="text-sm text-gray-500">{agent.callsToday} calls • KES 45K collected</p>
                    </div>
                  </div>
                  <div className="flex items-center space-x-4">
                    <div className="text-right">
                      <div className="text-sm font-bold text-gray-900">{agent.successRate}%</div>
                      <div className="text-xs text-gray-500">Success</div>
                    </div>
                    <div className="w-20 bg-gray-200 rounded-full h-2">
                      <div
                        className="bg-teal-600 h-2 rounded-full transition-all duration-300"
                        style={{ width: `${agent.successRate}%` }}
                      ></div>
                    </div>
                  </div>
                </div>
              )) : null}
            </div>
          </CardContent>
        </Card>

        {/* Call Analytics */}
        <Card>
          <CardContent className="p-6">
            <div className="flex items-center justify-between mb-6">
              <div>
                <h3 className="text-lg font-semibold">Call Analytics</h3>
                <p className="text-sm text-gray-500">Calls vs successful resolutions</p>
              </div>
              <div className="flex space-x-2">
                <Button 
                  size="sm" 
                  variant="ghost" 
                  className={`text-sm ${analyticsLevel === 'week' ? 'bg-gray-100' : ''}`}
                  onClick={() => setAnalyticsLevel('week')}
                >
                  Week
                </Button>
                <Button 
                  size="sm" 
                  variant="ghost" 
                  className={`text-sm ${analyticsLevel === 'month' ? 'bg-gray-100' : ''}`}
                  onClick={() => setAnalyticsLevel('month')}
                >
                  Month
                </Button>
              </div>
            </div>

            <div className="h-64 mb-4">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={callAnalytics?.data || []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                  <XAxis 
                    dataKey="day" 
                    stroke="#888"
                    fontSize={12}
                  />
                  <YAxis 
                    stroke="#888"
                    fontSize={12}
                  />
                  <Tooltip 
                    contentStyle={{
                      backgroundColor: 'white',
                      border: '1px solid #e0e0e0',
                      borderRadius: '8px',
                      fontSize: '14px'
                    }}
                  />
                  <Bar 
                    dataKey="successful" 
                    fill="#4A9B8E" 
                    radius={[2, 2, 0, 0]} 
                    name="Successful Calls" 
                    stackId="calls"
                  />
                  <Bar 
                    dataKey="missed" 
                    fill="#EF4444" 
                    radius={[2, 2, 0, 0]} 
                    name="Missed Calls" 
                    stackId="calls"
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="text-center p-3 bg-gray-50 rounded-lg">
                <p className="text-sm text-gray-600 mb-1">
                  {callAnalytics?.period === 'week' ? 'Weekly' : 'Monthly'} Average
                </p>
                <p className="text-lg font-bold text-gray-900">
                  {Math.round(callAnalytics?.weekly_average || 0)} calls
                </p>
                <div className="flex items-center justify-center text-sm text-green-600 mt-1">
                  <TrendingUp className="w-3 h-3 mr-1" />
                  Live Data
                </div>
              </div>
              <div className="text-center p-3 bg-gray-50 rounded-lg">
                <p className="text-sm text-gray-600 mb-1">Resolution Rate</p>
                <p className="text-lg font-bold text-gray-900">
                  {Math.round((callAnalytics?.resolution_rate || 0) * 100)}%
                </p>
                <div className="flex items-center justify-center text-sm text-blue-600 mt-1">
                  <Target className="w-3 h-3 mr-1" />
                  Target: {Math.round((callAnalytics?.target_resolution_rate || 0.76) * 100)}%
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Communication Insights */}
      <Card>
        <CardContent className="p-4 lg:p-6">
          <h3 className="text-lg font-semibold mb-4">Communication Insights</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 lg:gap-6">
            <div className="text-center p-4 border border-gray-200 rounded-lg">
              <div className="w-12 h-12 bg-blue-100 rounded-full flex items-center justify-center mx-auto mb-3">
                <Phone className="w-6 h-6 text-blue-600" />
              </div>
              <h4 className="font-medium text-gray-900 mb-2">Peak Call Hours</h4>
              <p className="text-sm text-gray-600">
                {insights?.peak_call_hours?.time_range || "No data"}
              </p>
              <p className="text-xs text-gray-500 mt-1">
                Success rate: {Math.round((insights?.peak_call_hours?.success_rate || 0) * 100)}%
              </p>
            </div>
            
            <div className="text-center p-4 border border-gray-200 rounded-lg">
              <div className="w-12 h-12 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-3">
                <MessageCircle className="w-6 h-6 text-green-600" />
              </div>
              <h4 className="font-medium text-gray-900 mb-2">SMS Follow-ups</h4>
              <p className="text-sm text-gray-600">
                {Math.round((insights?.sms_follow_ups?.response_rate || 0) * 100)}% response rate
              </p>
              <p className="text-xs text-gray-500 mt-1">
                Avg response time: {insights?.sms_follow_ups?.avg_response_time_hours || 0}h
              </p>
            </div>
            
            <div className="text-center p-4 border border-gray-200 rounded-lg sm:col-span-2 lg:col-span-1">
              <div className="w-12 h-12 bg-purple-100 rounded-full flex items-center justify-center mx-auto mb-3">
                <Users className="w-6 h-6 text-purple-600" />
              </div>
              <h4 className="font-medium text-gray-900 mb-2">Team Efficiency</h4>
              <p className="text-sm text-gray-600">
                {insights?.team_efficiency?.calls_per_hour_average || 0} calls/hour average
              </p>
              <p className="text-xs text-gray-500 mt-1">
                {insights?.team_efficiency?.top_performer ? 
                  `Top: ${insights.team_efficiency.top_performer.name} (${insights.team_efficiency.top_performer.calls_per_hour} calls/h)` :
                  "No performance data"
                }
              </p>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
