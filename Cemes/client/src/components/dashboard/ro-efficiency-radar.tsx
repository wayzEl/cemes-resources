import React from "react";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useBranch } from "@/lib/branch-context";
import {
  Radar,
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  ResponsiveContainer,
  Tooltip,
  Legend,
} from "recharts";

// Normalize helper to 0-100
function normalizeTo100(value: number, max: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  if (!Number.isFinite(max) || max <= 0) return 0;
  return Math.round((value / max) * 100);
}

// Simple name normalizer for joining across endpoints
function normName(name?: string): string {
  return String(name || "").trim().toLowerCase();
}

type ROEfficiencyRadarProps = {
  embedded?: boolean;
};

export default function ROEfficiencyRadar({ embedded = false }: ROEfficiencyRadarProps) {
  const { selectedBranch } = useBranch();
  const branchId = selectedBranch?.entityUnit;

  // Income per RO (MTD)
  const { data: incomeData, isLoading: incomeLoading } = useQuery({
    queryKey: ["/api/cemes/actual-revenue", branchId],
    queryFn: async () => {
      const url = branchId
        ? `/api/cemes/actual-revenue?branchId=${branchId}`
        : "/api/cemes/actual-revenue";
      const resp = await fetch(url);
      if (!resp.ok) throw new Error("Failed to fetch RO income");
      const json = await resp.json();
      return Array.isArray(json) ? json : [];
    },
    enabled: !!branchId,
    refetchInterval: 60000,
  });

  // Disbursements + Recruitments per RO
  const { data: recruitmentPerRO, isLoading: recLoading } = useQuery({
    queryKey: ["/api/cemes/monthly-recruitment-per-ro", branchId],
    queryFn: async () => {
      const url = branchId
        ? `/api/cemes/monthly-recruitment-per-ro?branchId=${branchId}`
        : "/api/cemes/monthly-recruitment-per-ro";
      const resp = await fetch(url);
      if (!resp.ok) throw new Error("Failed to fetch Disbursement/Recruitment per RO");
      const json = await resp.json();
      return Array.isArray(json) ? json : [];
    },
    enabled: !!branchId,
    refetchInterval: 60000,
  });

  // Collection rate per RO
  const { data: rocrData, isLoading: rocrLoading } = useQuery({
    queryKey: ["/api/cemes/monthly-rocr", branchId],
    queryFn: async () => {
      const url = branchId
        ? `/api/cemes/monthly-rocr?branchId=${branchId}`
        : "/api/cemes/monthly-rocr";
      const resp = await fetch(url);
      if (!resp.ok) throw new Error("Failed to fetch ROCR");
      const json = await resp.json();
      return Array.isArray(json) ? json : [];
    },
    enabled: !!branchId,
    refetchInterval: 60000,
  });

  const { top5, chartData, rawMap, loading } = React.useMemo(() => {
    const loading = incomeLoading || recLoading || rocrLoading;

    const incomeByRO = new Map<string, number>();
    (incomeData || []).forEach((r: any) => {
      const name = normName(r.agentName ?? r.ro ?? r.name);
      const mtd = Number(r.mtd ?? r.MTD ?? r.amount ?? 0) || 0;
      if (name) incomeByRO.set(name, (incomeByRO.get(name) || 0) + mtd);
    });

    const recByRO = new Map<string, { disb: number; recruits: number }>();
    (recruitmentPerRO || []).forEach((r: any) => {
      const name = normName(r.ro);
      const disb = Number(r.disbursedAmount || 0) || 0;
      const recruits = Number(r.customerCount || 0) || 0;
      if (!name) return;
      const prev = recByRO.get(name) || { disb: 0, recruits: 0 };
      recByRO.set(name, { disb: prev.disb + disb, recruits: prev.recruits + recruits });
    });

    const crByRO = new Map<string, number>();
    (rocrData || []).forEach((r: any) => {
      const name = normName(r.ro);
      const cr = Number(r.collectionRate || 0) || 0; // already a percent 0-100
      if (name) crByRO.set(name, cr);
    });

    // Build unified list of ROs present in any dataset
    const allNames = new Set<string>([
      ...Array.from(incomeByRO.keys()),
      ...Array.from(recByRO.keys()),
      ...Array.from(crByRO.keys()),
    ]);

    // Compute maxima for normalization (branch max)
    let maxIncome = 0, maxDisb = 0, maxRecruits = 0;
    allNames.forEach((n) => {
      maxIncome = Math.max(maxIncome, incomeByRO.get(n) || 0);
      const rr = recByRO.get(n);
      if (rr) {
        maxDisb = Math.max(maxDisb, rr.disb || 0);
        maxRecruits = Math.max(maxRecruits, rr.recruits || 0);
      }
    });
    // collectionRate is already 0-100, no max needed

    const rows = Array.from(allNames).map((n) => {
      const income = incomeByRO.get(n) || 0;
      const rr = recByRO.get(n) || { disb: 0, recruits: 0 };
      const cr = crByRO.get(n) || 0;
      return {
        name: n,
        income,
        disbursements: rr.disb,
        recruitments: rr.recruits,
        collectionRate: Math.max(0, Math.min(100, cr)),
      };
    });

    // Choose top 5 by income (can change later if needed)
    const top5 = rows
      .sort((a, b) => (b.income || 0) - (a.income || 0))
      .slice(0, 5);

    // Build radar-friendly data: KPI axes rows, and one key per RO label
    // Axes: Income, Disbursements, CollectionRate, Recruitments
    const roLabels = top5.map((r) => r.name.toUpperCase());
    const buildRow = (axis: string, getVal: (r: typeof top5[number]) => number) => {
      const row: any = { axis };
      top5.forEach((r) => {
        row[r.name.toUpperCase()] = getVal(r);
      });
      return row;
    };

    // Build raw value map for tooltip: rawMap[axis][RO_LABEL] = raw number
    const rawMap: Record<string, Record<string, number>> = {
      Income: {},
      Disbursements: {},
      CollectionRate: {},
      Recruitments: {},
    };
    top5.forEach((r) => {
      const label = r.name.toUpperCase();
      rawMap["Income"][label] = r.income || 0;
      rawMap["Disbursements"][label] = r.disbursements || 0;
      rawMap["CollectionRate"][label] = Math.max(0, Math.min(100, r.collectionRate || 0));
      rawMap["Recruitments"][label] = r.recruitments || 0;
    });

    const chartData = [
      buildRow("Income", (r) => normalizeTo100(r.income, maxIncome)),
      buildRow("Disbursements", (r) => normalizeTo100(r.disbursements, maxDisb)),
      // Keep collection rate as true percent 0-100 (no normalization by max)
      buildRow("CollectionRate", (r) => Math.round(Math.max(0, Math.min(100, r.collectionRate)))),
      buildRow("Recruitments", (r) => normalizeTo100(r.recruitments, maxRecruits)),
    ];

    return { top5, chartData, rawMap, loading } as const;
  }, [incomeData, recruitmentPerRO, rocrData, incomeLoading, recLoading, rocrLoading]);

  const colors = ["#2563eb", "#10b981", "#f59e0b", "#ef4444", "#8b5cf6"];

  // Custom tooltip to show raw values with normalized scores
  const CustomTooltip = ({ active, payload }: any) => {
    if (!active || !payload || payload.length === 0) return null;
    const axis = payload[0]?.payload?.axis as string;
    const entries = payload as Array<{ name: string; value: number } & any>;
    return (
      <div className="rounded-md bg-white/95 shadow p-2 text-xs border">
        <div className="font-semibold mb-1">{axis}</div>
        <div className="space-y-1">
          {entries.map((e) => {
            const label = e.name;
            const raw = rawMap?.[axis]?.[label];
            const val = e.value as number;
            // Format raw per axis
            const rawText = axis === "CollectionRate"
              ? `${(raw ?? 0).toFixed(1)}%`
              : axis === "Recruitments"
              ? `${raw ?? 0} clients`
              : `KES ${(raw ?? 0).toLocaleString()}`;
            return (
              <div key={label} className="flex items-center gap-2">
                <span className="inline-block w-2 h-2 rounded-full" style={{ background: e.color || e.stroke }} />
                <span className="font-medium">{label}</span>
                <span className="ml-auto tabular-nums text-gray-600">{rawText}</span>
                <span className="tabular-nums text-gray-400">({val}% norm)</span>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const ChartBody = (
    <div className="flex flex-col">
      {loading ? (
        <div className="h-80 flex items-center justify-center text-sm text-gray-500">Fetching data</div>
      ) : chartData && chartData.length > 0 ? (
        <>
          <div className="h-80">
            <ResponsiveContainer width="100%" height="100%">
              <RadarChart
                data={chartData}
                outerRadius={embedded ? 96 : 108}
                margin={{ top: 12, right: 24, bottom: 12, left: 24 }}
              >
                <PolarGrid />
                <PolarAngleAxis
                  dataKey="axis"
                  tick={{ fontSize: 11 }}
                  tickFormatter={(v: string) =>
                    v === "Disbursements" ? "Disb" : v === "Recruitments" ? "Recr" : v === "CollectionRate" ? "CR" : v
                  }
                />
                <PolarRadiusAxis angle={30} domain={[0, 100]} tick={{ fontSize: 10 }} />
                {/* One Radar per RO */}
                {top5.map((r, idx) => {
                  const key = r.name.toUpperCase();
                  const color = colors[idx % colors.length];
                  return (
                    <Radar
                      key={key}
                      name={key}
                      dataKey={key}
                      stroke={color}
                      strokeWidth={2}
                      fill={color}
                      fillOpacity={0.15}
                    />
                  );
                })}
                <Tooltip content={<CustomTooltip />} />
              </RadarChart>
            </ResponsiveContainer>
          </div>
          {/* Summary removed per request */}
        </>
      ) : (
        <div className="h-80 flex items-center justify-center text-sm text-gray-500">No data</div>
      )}
    </div>
  );

  if (embedded) return ChartBody;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center justify-between">
          <span>RO Efficiency Radar</span>
        </CardTitle>
      </CardHeader>
      <CardContent>
        {ChartBody}
      </CardContent>
    </Card>
  );
}
