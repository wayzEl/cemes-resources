import { useQuery } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ArrowUp, ArrowDown, Plus, Send, RotateCcw, MoreHorizontal, Filter, ArrowUpDown, CreditCard } from "lucide-react";
import { ComposedChart, Bar, Line, XAxis, YAxis, CartesianGrid, ResponsiveContainer } from "recharts";

export default function SequenceDashboard() {
  const { data: metrics } = useQuery({
    queryKey: ["/api/dashboard/metrics"],
  });

  // Sample data that matches the mockup
  const cashFlowData = [
    { date: '19 Oct', income: 4000, expense: -2000, target: 3500 },
    { date: '20 Oct', income: 5500, expense: -1800, target: 3500 },
    { date: '21 Oct', income: 3200, expense: -2200, target: 3500 },
    { date: '22 Oct', income: 2800, expense: -1500, target: 3500 },
    { date: '23 Oct', income: 4200, expense: -1900, target: 3500 },
    { date: '24 Oct', income: 6800, expense: -2800, target: 3500 },
    { date: '25 Oct', income: 5200, expense: -2100, target: 3500 },
    { date: '26 Oct', income: 4800, expense: -1700, target: 3500 },
    { date: '27 Oct', income: 3600, expense: -2400, target: 3500 },
    { date: '28 Oct', income: 5900, expense: -2600, target: 3500 },
    { date: '29 Oct', income: 4100, expense: -1600, target: 3500 },
    { date: '2 Nov', income: 6200, expense: -2900, target: 3500 },
    { date: '9 Nov', income: 4500, expense: -2000, target: 3500 },
  ];

  const recentActivity = [
    {
      name: "Theo Lawrence",
      date: "Oct 10, 2024",
      amount: "€ 50,000",
      status: "Pending",
      method: "Credit Card",
      type: "in"
    },
    {
      name: "Amy March",
      date: "May 05, 2024",
      amount: "- € 250.00",
      status: "Pending",
      method: "Bank Transfer",
      type: "out"
    }
  ];

  return (
    <div className="min-h-screen" style={{ backgroundColor: '#F8F9FA' }}>
      {/* Header */}
      <div className="bg-white border-b px-6 py-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-4">
            <h1 className="text-xl font-semibold text-gray-900">Dashboard</h1>
            <span className="text-sm text-gray-500">18 Oct 2024 - 18 Nov 2024</span>
            <span className="text-sm text-gray-500">Last 30 days</span>
          </div>
          <div className="flex items-center space-x-3">
            <Button variant="outline" size="sm">
              Export
            </Button>
          </div>
        </div>
      </div>

      <div className="p-6 space-y-6">
        {/* Total Balance Card */}
        <Card className="overflow-hidden" style={{ background: 'linear-gradient(135deg, #4A9B8E 0%, #3A7A6D 100%)' }}>
          <CardContent className="p-6">
            <div className="flex items-center justify-between text-white">
              <div>
                <p className="text-sm opacity-90 mb-1">Total Balance</p>
                <h2 className="text-3xl font-bold">€ 320,845.20</h2>
                <div className="flex items-center mt-2">
                  <ArrowUp className="w-4 h-4 mr-1" />
                  <span className="text-sm">15.8%</span>
                </div>
              </div>
              <div className="flex space-x-2">
                <Button size="sm" className="bg-green-500 hover:bg-green-600 text-white border-0">
                  <Plus className="w-4 h-4 mr-1" />
                  Add
                </Button>
                <Button size="sm" variant="outline" className="text-white border-white/30 hover:bg-white/10">
                  <Send className="w-4 h-4 mr-1" />
                  Send
                </Button>
                <Button size="sm" variant="outline" className="text-white border-white/30 hover:bg-white/10">
                  <RotateCcw className="w-4 h-4 mr-1" />
                  Request
                </Button>
                <Button size="sm" variant="ghost" className="text-white hover:bg-white/10 p-2">
                  <MoreHorizontal className="w-4 h-4" />
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Cash Flow Chart - Takes up 2 columns */}
          <div className="lg:col-span-2">
            <Card>
              <CardContent className="p-6">
                <div className="flex items-center justify-between mb-6">
                  <div className="flex items-center space-x-4">
                    <h3 className="text-lg font-semibold">Cash Flow</h3>
                    <div className="flex space-x-2">
                      <Button size="sm" variant="ghost" className="text-sm">Weekly</Button>
                      <Button size="sm" variant="ghost" className="text-sm bg-gray-100">Daily</Button>
                      <Button size="sm" variant="ghost" className="text-sm">Manage</Button>
                    </div>
                  </div>
                </div>

                <div className="h-80 mb-4">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={cashFlowData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                      <XAxis 
                        dataKey="date" 
                        stroke="#888"
                        fontSize={12}
                        tick={{ fontSize: 11 }}
                      />
                      <YAxis 
                        stroke="#888"
                        fontSize={12}
                        tick={{ fontSize: 11 }}
                        tickFormatter={(value) => `€ ${Math.abs(value / 1000)}K`}
                      />
                      <Bar 
                        dataKey="income" 
                        fill="#4A9B8E" 
                        radius={[2, 2, 0, 0]}
                        name="Income"
                      />
                      <Bar 
                        dataKey="expense" 
                        fill="#34D399" 
                        radius={[0, 0, 2, 2]}
                        name="Expense"
                      />
                      <Line 
                        type="monotone" 
                        dataKey="target" 
                        stroke="#4A9B8E" 
                        strokeWidth={2}
                        strokeDasharray="5 5"
                        dot={false}
                        name="Target"
                      />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Income and Expense Cards */}
          <div className="space-y-4">
            <Card>
              <CardContent className="p-4">
                <div className="flex items-center justify-center w-8 h-8 bg-teal-100 rounded-full mb-3">
                  <div className="w-2 h-2 bg-teal-600 rounded-full"></div>
                </div>
                <p className="text-sm text-gray-600 mb-1">Income</p>
                <p className="text-xl font-bold text-gray-900">€ 12,378.20</p>
                <div className="flex items-center text-sm text-green-600 mt-2">
                  <ArrowUp className="w-3 h-3 mr-1" />
                  +5.0%
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4">
                <div className="flex items-center justify-center w-8 h-8 bg-green-100 rounded-full mb-3">
                  <div className="w-2 h-2 bg-green-600 rounded-full"></div>
                </div>
                <p className="text-sm text-gray-600 mb-1">Expense</p>
                <p className="text-xl font-bold text-gray-900">€ 5,788.21</p>
                <div className="flex items-center text-sm text-red-600 mt-2">
                  <ArrowDown className="w-3 h-3 mr-1" />
                  -2.5%
                </div>
              </CardContent>
            </Card>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
          {/* Account Summary Cards */}
          <Card>
            <CardContent className="p-4">
              <div className="flex items-center space-x-3 mb-3">
                <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center">
                  <div className="w-3 h-3 bg-gray-400 rounded"></div>
                </div>
                <span className="text-sm text-gray-600">Business account</span>
              </div>
              <p className="text-lg font-bold text-gray-900">€ 8,672.20</p>
              <div className="flex items-center text-sm text-blue-600 mt-1">
                <ArrowUp className="w-3 h-3 mr-1" />
                +5.0%
              </div>
              <p className="text-xs text-gray-500 mt-1">vs. 7,120.14 Last Period</p>
              <p className="text-xs text-gray-400 mt-2">Last 30 days</p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-4">
              <div className="flex items-center space-x-3 mb-3">
                <div className="w-8 h-8 bg-blue-100 rounded-lg flex items-center justify-center">
                  <div className="w-3 h-3 bg-blue-400 rounded"></div>
                </div>
                <span className="text-sm text-gray-600">Total Saving</span>
              </div>
              <p className="text-lg font-bold text-gray-900">€ 3,765.35</p>
              <div className="flex items-center text-sm text-red-600 mt-1">
                <ArrowDown className="w-3 h-3 mr-1" />
                -6.2%
              </div>
              <p className="text-xs text-gray-500 mt-1">vs. 4,118.34 Last Period</p>
              <p className="text-xs text-gray-400 mt-2">Last 30 days</p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-4">
              <div className="flex items-center space-x-3 mb-3">
                <div className="w-8 h-8 bg-green-100 rounded-lg flex items-center justify-center">
                  <div className="w-3 h-3 bg-green-400 rounded"></div>
                </div>
                <span className="text-sm text-gray-600">Tax Reserve</span>
              </div>
              <p className="text-lg font-bold text-gray-900">€ 14,376.16</p>
              <div className="flex items-center text-sm text-green-600 mt-1">
                <ArrowUp className="w-3 h-3 mr-1" />
                +5.2%
              </div>
              <p className="text-xs text-gray-500 mt-1">vs. 13,236.46 Last Period</p>
              <p className="text-xs text-gray-400 mt-2">Last 30 days</p>
            </CardContent>
          </Card>

          {/* Credit Card */}
          <Card className="bg-gradient-to-br from-teal-600 to-teal-700 text-white">
            <CardContent className="p-4">
              <div className="flex justify-between items-start mb-8">
                <span className="text-sm font-medium">VISA</span>
                <CreditCard className="w-6 h-6" />
              </div>
              <div className="mb-4">
                <p className="text-sm opacity-75">•••• •••• •••• 2814</p>
              </div>
              <p className="text-xl font-bold">€ 4,540.20</p>
            </CardContent>
          </Card>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Recent Activity */}
          <Card>
            <CardContent className="p-6">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-semibold">Recent Activity</h3>
                <div className="flex items-center space-x-2">
                  <Button size="sm" variant="ghost">
                    <Filter className="w-4 h-4 mr-1" />
                    Filter
                  </Button>
                  <Button size="sm" variant="ghost">
                    <ArrowUpDown className="w-4 h-4 mr-1" />
                    Sort
                  </Button>
                  <Button size="sm" variant="ghost">
                    <MoreHorizontal className="w-4 h-4" />
                  </Button>
                </div>
              </div>

              <div className="space-y-4">
                <div className="grid grid-cols-4 gap-4 text-xs text-gray-500 uppercase tracking-wider pb-2 border-b">
                  <span>TYPE</span>
                  <span>AMOUNT</span>
                  <span>STATUS</span>
                  <span>METHOD</span>
                </div>

                {recentActivity.map((activity, index) => (
                  <div key={index} className="grid grid-cols-4 gap-4 py-3 border-b border-gray-100 last:border-0">
                    <div className="flex items-center space-x-3">
                      <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-medium ${
                        activity.type === 'in' ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'
                      }`}>
                        {activity.type === 'in' ? '+' : '-'}
                      </div>
                      <div>
                        <p className="font-medium text-sm">{activity.name}</p>
                        <p className="text-xs text-gray-500">{activity.date}</p>
                      </div>
                    </div>
                    <div className="flex items-center">
                      <span className="font-medium">{activity.amount}</span>
                    </div>
                    <div className="flex items-center">
                      <Badge variant="secondary" className="text-xs">
                        {activity.status}
                      </Badge>
                    </div>
                    <div className="flex items-center">
                      <span className="text-sm text-gray-600">{activity.method}</span>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* My Cards */}
          <Card>
            <CardContent className="p-6">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-semibold">My Cards</h3>
                <Button size="sm" variant="ghost" className="text-blue-600">
                  See All
                  <ArrowUpDown className="w-4 h-4 ml-1" />
                </Button>
              </div>

              <div className="bg-gradient-to-br from-teal-600 to-teal-700 rounded-xl p-6 text-white">
                <div className="flex justify-between items-start mb-8">
                  <span className="text-lg font-bold">VISA</span>
                  <CreditCard className="w-8 h-8" />
                </div>
                <div className="mb-6">
                  <p className="text-lg tracking-wider">•••• •••• •••• 2814</p>
                </div>
                <p className="text-2xl font-bold">€ 4,540.20</p>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}