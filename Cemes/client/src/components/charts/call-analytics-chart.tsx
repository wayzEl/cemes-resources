import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";

const callAnalyticsData = [
  { day: 'Mon', calls: 45, resolutions: 35 },
  { day: 'Tue', calls: 52, resolutions: 41 },
  { day: 'Wed', calls: 48, resolutions: 38 },
  { day: 'Thu', calls: 58, resolutions: 46 },
  { day: 'Fri', calls: 42, resolutions: 33 },
];

export default function CallAnalyticsChart() {
  return (
    <ResponsiveContainer width="100%" height={256}>
      <BarChart data={callAnalyticsData}>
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
          formatter={(value, name) => [
            value, 
            name === 'calls' ? 'Total Calls' : 'Resolutions'
          ]}
        />
        <Bar 
          dataKey="calls" 
          fill="#0052FF" 
          radius={[4, 4, 0, 0]}
          name="calls"
        />
        <Bar 
          dataKey="resolutions" 
          fill="#28A745" 
          radius={[4, 4, 0, 0]}
          name="resolutions"
        />
      </BarChart>
    </ResponsiveContainer>
  );
}
