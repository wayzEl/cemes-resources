import React from "react";
import { useQuery } from "@tanstack/react-query";
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from "recharts";

const COLORS = ['#ffba34', '#E5E7EB'];

interface ConcentrationData {
  name: string;
  value: number;
  amount: number;
}

export default function ConcentrationChart() {
  const { data, isLoading } = useQuery<ConcentrationData[]>({
    queryKey: ["/api/charts/concentration"],
  });

  if (isLoading) {
    return (
      <div className="h-64 flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
      </div>
    );
  }

  const chartData = data || [];
  const centerValue = chartData[0]?.value || 0;

  return (
    <div className="relative h-64">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={chartData}
            cx="50%"
            cy="50%"
            innerRadius={60}
            outerRadius={100}
            paddingAngle={2}
            dataKey="value"
          >
            {chartData.map((_, index) => (
              <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
            ))}
          </Pie>
          <Tooltip 
            contentStyle={{
              backgroundColor: 'white',
              border: '1px solid #e0e0e0',
              borderRadius: '8px',
              fontSize: '14px'
            }}
            formatter={(value, name) => [
              `${value}% (KES ${((chartData.find(d => d.name === name)?.amount || 0) / 1000000).toFixed(0)}M)`, 
              name
            ]}
          />
        </PieChart>
      </ResponsiveContainer>
      
      {/* Center text */}
      <div className="absolute inset-0 flex items-center justify-center">
        <div className="text-center">
          <div className="text-4xl font-bold text-primary">{centerValue}%</div>
        </div>
      </div>
    </div>
  );
}
