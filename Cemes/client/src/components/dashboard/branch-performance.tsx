import React from "react";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { useBranch } from "@/lib/branch-context";
import { LoadingOverlay } from "@/components/ui/loading-dots";
import { Building2, TrendingUp, Users, Banknote, Activity } from "lucide-react";
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip, BarChart, Bar, XAxis, YAxis, CartesianGrid } from "recharts";
// RO Efficiency Radar removed from BranchPerformance; it lives under Data Visualization → Distribution.

export default function BranchPerformance() {
  const { selectedBranch } = useBranch();
  
  // Monthly RO Collection Rate data
  const { data: monthlyROCRData, isLoading: rocrLoading } = useQuery({
    queryKey: ["/api/cemes/monthly-rocr", selectedBranch?.entityUnit],
    queryFn: async () => {
      const url = selectedBranch?.entityUnit
        ? `/api/cemes/monthly-rocr?branchId=${selectedBranch.entityUnit}`
        : "/api/cemes/monthly-rocr";
      console.log('Branch Performance API call:', url, 'Selected branch:', selectedBranch);
      const response = await fetch(url);
      if (!response.ok) throw new Error('Failed to fetch monthly ROCR');
      const data = await response.json();
      console.log('Branch Performance API response:', data);
      return data;
    },
    refetchInterval: 60000,
    enabled: !!selectedBranch, // Only run query when branch is selected
  });

  // OLB per RO (Outstanding Loan Balance)
  const { data: olbPerRO, isLoading: olbLoading } = useQuery({
    queryKey: ["/api/cemes/olb-per-ro", selectedBranch?.entityUnit],
    queryFn: async () => {
      const url = `/api/cemes/olb-per-ro?investorId=33906`;
      const resp = await fetch(url);
      if (!resp.ok) throw new Error('Failed to fetch OLB per RO');
      const data = await resp.json();
      return Array.isArray(data) ? data : [];
    },
    refetchInterval: 60000,
    enabled: !!selectedBranch,
  });
  // Disbursement per RO (via MonthlyRecruitmentPerRO proxy)
  const { data: recruitmentPerRO, isLoading: disbLoading } = useQuery({
    queryKey: ["/api/cemes/monthly-recruitment-per-ro", selectedBranch?.entityUnit],
    queryFn: async () => {
      const branchId = selectedBranch?.entityUnit;
      const url = branchId
        ? `/api/cemes/monthly-recruitment-per-ro?branchId=${branchId}`
        : "/api/cemes/monthly-recruitment-per-ro";
      const resp = await fetch(url);
      if (!resp.ok) throw new Error("Failed to fetch Disbursement per RO");
      const json = await resp.json();
      return Array.isArray(json) ? json : [];
    },
    refetchInterval: 60000,
    enabled: !!selectedBranch,
  });

  // Build a quick lookup map for recruitment/disbursed by RO name
  const recruitmentLookup = React.useMemo(() => {
    const map = new Map<string, { customerCount: number; disbursedAmount: number }>();
    const rows = Array.isArray(recruitmentPerRO) ? recruitmentPerRO : [];
    for (const row of rows) {
      const key = String(row.ro || '').trim().toLowerCase();
      if (!key) continue;
      map.set(key, {
        customerCount: Number(row.customerCount || 0),
        disbursedAmount: Number(row.disbursedAmount || 0),
      });
    }
    return map;
  }, [recruitmentPerRO]);

  // Process Monthly ROCR data for relationship officers
  const relationshipOfficers = React.useMemo(() => {
    if (!monthlyROCRData || !Array.isArray(monthlyROCRData)) {
      console.log('Branch Performance: No valid ROCR data found');
      return [];
    }

    const colors = ["#ffba34", "#3b82f6", "#10b981", "#f59e0b", "#8b5cf6", "#ef4444", "#06b6d4", "#84cc16"];
    
    // Transform and enhance the data with additional client-side filtering if needed
    let filteredData = monthlyROCRData;
    
    // Additional client-side filtering by branch name if API doesn't filter properly
    if (selectedBranch?.name) {
      const normalizedSelectedBranch = selectedBranch.name.trim().toLowerCase();
      filteredData = monthlyROCRData.filter((ro: any) => {
        const roBranch = (ro.branch?.trim() || '').toLowerCase();
        return roBranch === normalizedSelectedBranch || !roBranch; // Include if branch matches or is empty
      });
      console.log(`Filtered ${monthlyROCRData.length} ROs down to ${filteredData.length} for branch: ${selectedBranch.name}`);
    }
    
    const roList = filteredData.map((ro: any, index: number) => {
      const roName = ro.ro?.trim() || 'Unknown RO';
      const rec = recruitmentLookup.get(roName.toLowerCase());
      return {
        id: index + 1,
        name: roName,
        branch: ro.branch?.trim() || '',
        entity: ro.entity || 0,
        // New metrics based on ROCR data
        collection: ro.collectedAmount || 0,
        expected: ro.totalDue || 0,
        pending: ro.pending || 0,
        collectionRate: ro.collectionRate || 0,
        recruitment: rec?.customerCount ?? 0,
        color: colors[index % colors.length]
      };
    });

    const sortedList = roList.sort((a, b) => b.collectionRate - a.collectionRate); // Sort by collection rate desc
    
    console.log('Branch Performance ROCR Data:', {
      roListLength: sortedList.length,
      sampleRO: sortedList[0] || 'No ROs found',
      selectedBranch: selectedBranch?.name,
      maxCollection: Math.max(...sortedList.map(ro => ro.collection), 0)
    });
    
    return sortedList;
  }, [monthlyROCRData, selectedBranch]);

  // Pie chart data switched to OLB per RO (filter to selected branch name if provided)
  const pieData = React.useMemo(() => {
    const colors = ["#ffba34", "#3b82f6", "#10b981", "#f59e0b", "#8b5cf6", "#ef4444", "#06b6d4", "#84cc16"];
    const items = Array.isArray(olbPerRO) ? olbPerRO : [];
    const normalizedBranch = selectedBranch?.name?.trim().toLowerCase();
    const filtered = normalizedBranch
      ? items.filter((it: any) => (it?.branchName || '').trim().toLowerCase() === normalizedBranch)
      : items;
    const normalized = filtered.map((row: any) => ({
      name: String(row.ro || 'Unknown').split(' ')[0],
      value: Math.round(Number(row.olb || 0)),
    }));
    const sorted = normalized.sort((a, b) => b.value - a.value);
    // keep top 6 for readability
    const top = sorted.slice(0, 6).map((row, idx) => ({ ...row, color: colors[idx % colors.length] }));
    return top;
  }, [olbPerRO, selectedBranch]);

  // Bar chart data for RO collections
  // Right-hand chart switched to Disbursement per RO (from external API)
  const disbursementBarData = React.useMemo(() => {
    const items = Array.isArray(recruitmentPerRO) ? recruitmentPerRO : [];
    // Map to first-name and disbursed amount
    return items
      .slice(0, 10)
      .map((row: any) => ({
        name: String(row.ro || 'Unknown').split(' ')[0],
        disbursed: Number(row.disbursedAmount || 0),
      }));
  }, [recruitmentPerRO]);

  const totalCollections = relationshipOfficers.reduce((sum, ro) => sum + ro.collection, 0);
  const totalExpected = relationshipOfficers.reduce((sum, ro) => sum + ro.expected, 0);
  const totalRecruitment = relationshipOfficers.reduce((sum, ro) => sum + (ro.recruitment || 0), 0);
  const avgCollectionRate = relationshipOfficers.length > 0 
    ? relationshipOfficers.reduce((sum, ro) => sum + ro.collectionRate, 0) / relationshipOfficers.length 
    : 0;

  if (rocrLoading) {
    return <LoadingOverlay message="Loading branch performance data..." />;
  }

  return (
    <div className="space-y-6">
      {/* Performance Overview */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center space-x-2">
              <Building2 className="w-5 h-5 text-[#ffba34]" />
              <span>OLB per RO</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-64 relative">
              {olbLoading ? (
                <div className="h-full flex items-center justify-center text-sm text-gray-500">Fetching data</div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={pieData}
                      cx="50%"
                      cy="50%"
                      innerRadius={60}
                      outerRadius={100}
                      paddingAngle={5}
                      dataKey="value"
                    >
                      {pieData.map((entry, index) => (
                        <Cell key={index} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(value) => [`KES ${Math.round(Number(value)).toLocaleString()}`, 'OLB']} />
                  </PieChart>
                </ResponsiveContainer>
              )}
              {/* Center total label */}
              {!olbLoading && pieData.length > 0 && (
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                  <div className="text-center">
                    <div className="text-xs text-gray-500">Total OLB</div>
                    <div className="text-sm font-semibold text-gray-800">
                      {`KES ${pieData.reduce((s, r) => s + (r.value || 0), 0).toLocaleString()}`}
                    </div>
                  </div>
                </div>
              )}
            </div>
            {/* Legend */}
            {!olbLoading && pieData.length > 0 && (
              <div className="mt-4 space-y-2 text-sm">
                {pieData.map((s) => (
                  <div key={`${s.name}-${s.color}`} className="grid grid-cols-[auto_1fr_auto] items-center gap-2">
                    <span className="w-3 h-3 rounded-full" style={{ backgroundColor: s.color }} />
                    <span className="truncate" title={s.name}>{s.name.toUpperCase()}</span>
                    <span className="tabular-nums">KES {s.value.toLocaleString()}</span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Disbursement per RO</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-64">
              {disbLoading ? (
                <div className="h-full flex items-center justify-center text-sm text-gray-500">Fetching data</div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={disbursementBarData}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="name" fontSize={12} />
                    <YAxis fontSize={12} tickFormatter={(value) => `KES ${(value/1000).toFixed(0)}K`} />
                    <Tooltip formatter={(v: any) => [`KES ${Number(v).toLocaleString()}`, 'Disbursed']} />
                    <Bar dataKey="disbursed" fill="#6366f1" />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Relationship Officer Details */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <Users className="w-5 h-5 text-[#ffba34]" />
              <span>Relationship Officer Performance</span>
            </div>
            <Badge variant="outline" className="border-[#ffba34] text-[#ffba34]">
              {relationshipOfficers.length} Active ROs
            </Badge>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-6">
            {relationshipOfficers.map((ro) => (
              <div key={ro.id} className="border rounded-lg p-4 hover:bg-gray-50 transition-colors">
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center space-x-3">
                    <div 
                      className="w-4 h-4 rounded-full"
                      style={{ backgroundColor: ro.color }}
                    ></div>
                    <h3 className="font-semibold text-lg">{ro.name}</h3>
                  </div>
                  <div className="text-right">
                    <p className="text-sm text-gray-600">Collection Rate</p>
                    <p className="font-bold text-green-600">{ro.collectionRate.toFixed(1)}%</p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="flex items-center space-x-3">
                    <div className="w-8 h-8 bg-green-100 rounded-full flex items-center justify-center">
                      <TrendingUp className="w-4 h-4 text-green-600" />
                    </div>
                    <div>
                      <p className="text-sm text-gray-600">Collection</p>
                      <p className="font-semibold text-green-600">KES {ro.collection.toLocaleString()}</p>
                    </div>
                  </div>

                  <div className="flex items-center space-x-3">
                    <div className="w-8 h-8 bg-blue-100 rounded-full flex items-center justify-center">
                      <Banknote className="w-4 h-4 text-blue-600" />
                    </div>
                    <div>
                      <p className="text-sm text-gray-600">Expected</p>
                      <p className="font-semibold text-blue-600">KES {ro.expected.toLocaleString()}</p>
                    </div>
                  </div>

                  <div className="flex items-center space-x-3">
                    <div className="w-8 h-8 bg-purple-100 rounded-full flex items-center justify-center">
                      <Users className="w-4 h-4 text-purple-600" />
                    </div>
                    <div>
                      <p className="text-sm text-gray-600">Recruitment</p>
                      <p className="font-semibold text-purple-600">{ro.recruitment}</p>
                    </div>
                  </div>

                </div>

                {/* Collection Rate Progress Bar */}
                <div className="mt-4">
                  <div className="flex justify-between text-sm text-gray-600 mb-1">
                    <span>Collection Rate</span>
                    <span>{ro.collectionRate.toFixed(1)}%</span>
                  </div>
                  <Progress 
                    value={ro.collectionRate}
                    className="h-2"
                  />
                </div>
              </div>
            ))}
          </div>

          {/* Summary */}
          <div className="mt-6 p-4 bg-gray-50 rounded-lg">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-center">
              <div>
                <p className="text-sm text-gray-600">Total Collections</p>
                <p className="text-xl font-bold text-green-600">KES {totalCollections.toLocaleString()}</p>
              </div>
              <div>
                <p className="text-sm text-gray-600">Total Expected</p>
                <p className="text-xl font-bold text-blue-600">KES {totalExpected.toLocaleString()}</p>
              </div>
              <div>
                <p className="text-sm text-gray-600">Total Recruitment</p>
                <p className="text-xl font-bold text-purple-600">{totalRecruitment}</p>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}