import React from "react";
import { useQuery } from "@tanstack/react-query";
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";

export default function DelinquencyChart() {
  const { data, isLoading } = useQuery<any[]>({
    queryKey: ["/api/charts/delinquency"],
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
      <LineChart data={data || []}>
        <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
        <XAxis 
          dataKey="month" 
          stroke="#888"
          fontSize={12}
        />
        <YAxis 
          stroke="#888"
          fontSize={12}
          domain={[0, 'dataMax + 1']}
        />
        <Tooltip 
          contentStyle={{
            backgroundColor: 'white',
            border: '1px solid #e0e0e0',
            borderRadius: '8px',
            fontSize: '14px'
          }}
          formatter={(value) => [`${value}%`, 'Delinquency Rate']}
        />
        <Line 
          type="monotone" 
          dataKey="rate" 
          stroke="#ffba34" 
          strokeWidth={3}
          dot={{ fill: '#ffba34', strokeWidth: 2, r: 4 }}
          activeDot={{ r: 6, stroke: '#ffba34', strokeWidth: 2 }}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}
