import React from "react";
import { useQuery } from "@tanstack/react-query";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";

interface PortfolioData {
  ageGroup: string;
  current: number;
  par: number;
}

export default function PortfolioChart() {
  const { data, isLoading } = useQuery<PortfolioData[]>({
    queryKey: ["/api/charts/portfolio-health"],
  });

  if (isLoading) {
    return (
      <div className="h-64 flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
      </div>
    );
  }

  return (
    <ResponsiveContainer width="100%" height={256}>
      <BarChart data={data || []} layout="horizontal">
        <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
        <XAxis 
          type="number"
          stroke="#888"
          fontSize={12}
          tickFormatter={(value) => `${(value / 1000).toFixed(0)}K`}
        />
        <YAxis 
          type="category"
          dataKey="ageGroup"
          stroke="#888"
          fontSize={12}
          width={80}
        />
        <Tooltip 
          contentStyle={{
            backgroundColor: 'white',
            border: '1px solid #e0e0e0',
            borderRadius: '8px',
            fontSize: '14px'
          }}
          formatter={(value, name) => [
            `KES ${(Number(value) / 1000).toFixed(0)}K`, 
            name === 'current' ? 'Current' : 'PAR'
          ]}
        />
        <Bar 
          dataKey="current" 
          fill="#ffba34" 
          radius={[0, 4, 4, 0]}
          name="current"
        />
        <Bar 
          dataKey="par" 
          fill="#f97316" 
          radius={[0, 4, 4, 0]}
          name="par"
        />
      </BarChart>
    </ResponsiveContainer>
  );
}
