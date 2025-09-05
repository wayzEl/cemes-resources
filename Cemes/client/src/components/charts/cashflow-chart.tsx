import React from "react";
import { useQuery } from "@tanstack/react-query";
import { ComposedChart, Bar, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine } from "recharts";

export default function CashFlowChart() {
  const { data, isLoading } = useQuery({
    queryKey: ["/api/cashflow"],
  });

  // Transform cash flow data for the chart
  const chartData = [
    { date: 'Nov 1', income: 12000, expense: -8000, reserve: 15000 },
    { date: 'Nov 5', income: 15000, expense: -9000, reserve: 15000 },
    { date: 'Nov 10', income: 18000, expense: -11000, reserve: 15000 },
    { date: 'Nov 15', income: 20000, expense: -12000, reserve: 15000 },
    { date: 'Nov 20', income: 16000, expense: -10000, reserve: 15000 },
    { date: 'Nov 25', income: 19000, expense: -13000, reserve: 15000 },
  ];

  if (isLoading) {
    return (
      <div className="h-80 flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
      </div>
    );
  }

  return (
    <ResponsiveContainer width="100%" height={320}>
      <ComposedChart data={chartData}>
        <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
        <XAxis 
          dataKey="date" 
          stroke="#888"
          fontSize={12}
        />
        <YAxis 
          stroke="#888"
          fontSize={12}
          tickFormatter={(value) => `${(value / 1000).toFixed(0)}K`}
        />
        <Tooltip 
          contentStyle={{
            backgroundColor: 'white',
            border: '1px solid #e0e0e0',
            borderRadius: '8px',
            fontSize: '14px'
          }}
          formatter={(value, name) => {
            const numValue = typeof value === 'number' ? value : Number(value);
            const absValue = Math.abs(numValue);
            const label = name === 'income' ? 'Income' : 
                         name === 'expense' ? 'Expense' : 'Reserve Target';
            return [`KES ${(absValue / 1000).toFixed(0)}K`, label];
          }}
        />
        <Bar 
          dataKey="income" 
          fill="#28A745" 
          radius={[4, 4, 0, 0]}
          name="income"
        />
        <Bar 
          dataKey="expense" 
          fill="#DC3545" 
          radius={[0, 0, 4, 4]}
          name="expense"
        />
        <Line 
          type="monotone" 
          dataKey="reserve" 
          stroke="#0052FF" 
          strokeWidth={2}
          strokeDasharray="5 5"
          dot={false}
          name="reserve"
        />
      </ComposedChart>
    </ResponsiveContainer>
  );
}
