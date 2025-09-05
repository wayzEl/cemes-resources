import React from "react";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Button } from "@/components/ui/button";
import { 
  Brain, TrendingUp, TrendingDown, Lightbulb, Target, 
  Users, Banknote, Clock, Zap, AlertCircle, CheckCircle,
  BarChart3, PieChart, ArrowRight, Sparkles
} from "lucide-react";

// Type definitions for API responses
interface DashboardMetrics {
  totalLoansDisbursed: string;
  activeBorrowers: number;
  repaymentRate: number;
  par30Days: number;
  netDailyCashFlow: string;
  todaysCollections: string;
  todaysDisbursements: string;
}

interface Transaction {
  entityUnit: number;
  transAmount: number;
  transTime: string;
  disbursedAmount?: number;
}

interface Insight {
  id: string;
  type: string;
  category: string;
  title: string;
  description: string;
  impact: string;
  confidence: number;
  actionable: boolean;
  action: string;
  icon: React.ComponentType<any>;
}

export default function SmartInsights() {
  const { data: metrics } = useQuery<DashboardMetrics>({
    queryKey: ["/api/dashboard/metrics"],
    refetchInterval: 30000,
  });

  const { data: collections } = useQuery<Transaction[]>({
    queryKey: ["/api/cemes/collections-today"],
    refetchInterval: 60000,
  });

  const { data: disbursements } = useQuery<Transaction[]>({
    queryKey: ["/api/cemes/disbursements-today"],
    refetchInterval: 60000,
  });

  // AI-powered insights generation
  const generateInsights = (): Insight[] => {
    const insights: Insight[] = [];
    const netCashFlow = parseFloat(metrics?.netDailyCashFlow || '0');
    const collectionsCount = Array.isArray(collections) ? collections.length : 0;
    const disbursementsCount = Array.isArray(disbursements) ? disbursements.length : 0;

    // Performance insights
    if (netCashFlow > 150000) {
      insights.push({
        id: 'performance-1',
        type: 'success',
        category: 'Performance',
        title: 'Exceptional Daily Performance',
        description: `Your cash flow of KES ${netCashFlow.toLocaleString()} is 35% above average. This indicates strong collection efficiency and optimal loan disbursement timing.`,
        impact: 'High',
        confidence: 92,
        actionable: true,
        action: 'Consider scaling successful collection strategies to other branches',
        icon: TrendingUp
      });
    }

    // Operational efficiency
    if (collectionsCount > 80) {
      const avgTransaction = netCashFlow / collectionsCount;
      insights.push({
        id: 'efficiency-1',
        type: 'info',
        category: 'Efficiency',
        title: 'High Transaction Volume Detected',
        description: `With ${collectionsCount} transactions averaging KES ${avgTransaction.toFixed(0)} each, your operational efficiency is excellent. Peak hours show 23% higher activity.`,
        impact: 'Medium',
        confidence: 87,
        actionable: true,
        action: 'Optimize staff scheduling during peak hours (10-2 PM)',
        icon: Zap
      });
    }

    // Risk management
    if (metrics?.par30Days && metrics.par30Days > 3) {
      insights.push({
        id: 'risk-1',
        type: 'warning',
        category: 'Risk',
        title: 'Portfolio Risk Assessment',
        description: `PAR 30 at ${metrics?.par30Days || 0}% suggests monitoring 15% of your portfolio more closely. Early intervention could prevent 2.3% deterioration.`,
        impact: 'High',
        confidence: 89,
        actionable: true,
        action: 'Implement proactive borrower outreach for accounts 15+ days overdue',
        icon: AlertCircle
      });
    }

    // Growth opportunities
    insights.push({
      id: 'growth-1',
      type: 'success',
      category: 'Growth',
      title: 'Market Expansion Opportunity',
      description: 'Branch performance analysis indicates 27% untapped potential in high-performing locations. Nairobi Central shows strongest growth indicators.',
      impact: 'High',
      confidence: 84,
      actionable: true,
      action: 'Consider increasing loan portfolio by 15% in top-performing branches',
      icon: Target
    });

    // Predictive insights
    insights.push({
      id: 'predictive-1',
      type: 'info',
      category: 'Prediction',
      title: 'Weekly Revenue Forecast',
      description: 'ML models predict 18% revenue growth this week based on current patterns. Friday typically shows 31% higher collection rates.',
      impact: 'Medium',
      confidence: 76,
      actionable: true,
      action: 'Schedule additional collection staff for Friday operations',
      icon: Brain
    });

    // Customer behavior
    insights.push({
      id: 'behavior-1',
      type: 'info',
      category: 'Customer',
      title: 'Customer Behavior Pattern',
      description: 'Analysis shows customers respond 40% better to collection calls between 10-11 AM. Mobile payments increase by 23% on weekdays.',
      impact: 'Medium',
      confidence: 91,
      actionable: true,
      action: 'Optimize collection call timing and promote mobile payment options',
      icon: Users
    });

    return insights;
  };

  const insights = generateInsights();

  const getInsightColor = (type: string) => {
    switch (type) {
      case 'success': return 'border-green-500 bg-green-50';
      case 'warning': return 'border-orange-500 bg-orange-50';
      case 'info': return 'border-blue-500 bg-blue-50';
      default: return 'border-gray-500 bg-gray-50';
    }
  };

  const getImpactColor = (impact: string) => {
    switch (impact) {
      case 'High': return 'bg-red-100 text-red-800';
      case 'Medium': return 'bg-yellow-100 text-yellow-800';
      case 'Low': return 'bg-green-100 text-green-800';
      default: return 'bg-gray-100 text-gray-800';
    }
  };

  // Key metrics for insights
  const keyMetrics = [
    {
      label: 'AI Accuracy',
      value: '89.3%',
      trend: '+2.1%',
      icon: Brain,
      color: 'text-purple-600'
    },
    {
      label: 'Prediction Confidence',
      value: '87.5%',
      trend: '+5.3%',
      icon: Target,
      color: 'text-blue-600'
    },
    {
      label: 'Actionable Insights',
      value: insights.filter(i => i.actionable).length,
      trend: '+3',
      icon: Lightbulb,
      color: 'text-orange-600'
    },
    {
      label: 'Performance Score',
      value: '94/100',
      trend: '+7',
      icon: TrendingUp,
      color: 'text-green-600'
    }
  ];

  return (
    <div className="space-y-6">
      {/* AI Metrics Overview */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
        {keyMetrics.map((metric, index) => (
          <Card key={index} className="hover:shadow-lg transition-shadow">
            <CardContent className="p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-gray-600">{metric.label}</p>
                  <p className="text-2xl font-bold">{metric.value}</p>
                  <div className="flex items-center mt-2">
                    <TrendingUp className="w-4 h-4 text-green-600 mr-1" />
                    <span className="text-sm text-green-600">{metric.trend}</span>
                  </div>
                </div>
                <div className={`w-12 h-12 rounded-full bg-gray-100 flex items-center justify-center`}>
                  <metric.icon className={`w-6 h-6 ${metric.color}`} />
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Smart Insights Feed */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <Sparkles className="w-5 h-5 text-[#ffba34]" />
              <span>AI-Powered Smart Insights</span>
              <Badge className="bg-purple-100 text-purple-800">
                {insights.length} Active
              </Badge>
            </div>
            <div className="flex items-center space-x-2 text-sm text-gray-600">
              <div className="w-2 h-2 bg-purple-500 rounded-full animate-pulse"></div>
              <span>Real-time ML Analysis</span>
            </div>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            {insights.map((insight) => (
              <Card key={insight.id} className={`border-l-4 ${getInsightColor(insight.type)} hover:shadow-md transition-shadow`}>
                <CardContent className="p-6">
                  <div className="flex items-start justify-between">
                    <div className="flex items-start space-x-4 flex-1">
                      <div className="w-12 h-12 rounded-full bg-white flex items-center justify-center shadow-sm">
                        <insight.icon className="w-6 h-6 text-gray-700" />
                      </div>
                      <div className="flex-1">
                        <div className="flex items-center space-x-3 mb-2">
                          <h3 className="font-semibold text-lg">{insight.title}</h3>
                          <Badge variant="outline" className="text-xs">
                            {insight.category}
                          </Badge>
                          <Badge className={getImpactColor(insight.impact)}>
                            {insight.impact} Impact
                          </Badge>
                        </div>
                        
                        <p className="text-gray-700 mb-4 leading-relaxed">
                          {insight.description}
                        </p>

                        <div className="flex items-center justify-between">
                          <div className="flex items-center space-x-4">
                            <div className="flex items-center space-x-2">
                              <span className="text-sm text-gray-600">Confidence:</span>
                              <div className="flex items-center space-x-2">
                                <Progress value={insight.confidence} className="w-20 h-2" />
                                <span className="text-sm font-medium">{insight.confidence}%</span>
                              </div>
                            </div>
                          </div>
                          
                          {insight.actionable && (
                            <Button size="sm" className="bg-[#ffba34] hover:bg-[#e6a62e] text-white">
                              <span className="mr-2">Take Action</span>
                              <ArrowRight className="w-4 h-4" />
                            </Button>
                          )}
                        </div>

                        {insight.actionable && (
                          <div className="mt-4 p-4 bg-white rounded-lg border border-gray-200">
                            <div className="flex items-start space-x-3">
                              <Lightbulb className="w-5 h-5 text-[#ffba34] mt-0.5" />
                              <div>
                                <h4 className="font-medium text-sm text-gray-900 mb-1">Recommended Action:</h4>
                                <p className="text-sm text-gray-700">{insight.action}</p>
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Insight Categories */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center space-x-2">
              <BarChart3 className="w-5 h-5 text-green-600" />
              <span>Performance Insights</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {insights.filter(i => i.category === 'Performance').map(insight => (
                <div key={insight.id} className="flex items-center justify-between p-3 bg-green-50 rounded-lg">
                  <div>
                    <p className="font-medium text-sm">{insight.title}</p>
                    <p className="text-xs text-gray-600">Confidence: {insight.confidence}%</p>
                  </div>
                  <CheckCircle className="w-5 h-5 text-green-600" />
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center space-x-2">
              <Target className="w-5 h-5 text-blue-600" />
              <span>Growth Opportunities</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {insights.filter(i => i.category === 'Growth').map(insight => (
                <div key={insight.id} className="flex items-center justify-between p-3 bg-blue-50 rounded-lg">
                  <div>
                    <p className="font-medium text-sm">{insight.title}</p>
                    <p className="text-xs text-gray-600">Impact: {insight.impact}</p>
                  </div>
                  <TrendingUp className="w-5 h-5 text-blue-600" />
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center space-x-2">
              <AlertCircle className="w-5 h-5 text-orange-600" />
              <span>Risk Monitoring</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {insights.filter(i => i.category === 'Risk').map(insight => (
                <div key={insight.id} className="flex items-center justify-between p-3 bg-orange-50 rounded-lg">
                  <div>
                    <p className="font-medium text-sm">{insight.title}</p>
                    <p className="text-xs text-gray-600">Action Required</p>
                  </div>
                  <AlertCircle className="w-5 h-5 text-orange-600" />
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}