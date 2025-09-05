import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Lightbulb, TrendingUp, Users, AlertTriangle, Loader2, Sparkles, Target, Shield } from "lucide-react";
import { apiRequest } from "@/lib/queryClient";
import { useBranch } from "@/lib/branch-context";
import { useToast } from "@/hooks/use-toast";

interface InsightResponse {
  success: boolean;
  generatedAt: string;
  fromCache?: boolean;
  hoursOld?: string;
  regeneratePrompt?: string;
  expiresAt?: string;
  dataPoints?: {
    collections: number;
    disbursements: number;
    withdrawals: number;
    loans: number;
    branches: number;
  };
  insights: {
    branchAnalysis: {
      topPerformer: string;
      comparison: string;
      bestPractices: string[];
    };
    roAnalysis: {
      coaching: string[];
      teamOptimization: string[];
      workloadAnalysis: string[];
    };
    riskAssessment: {
      branchRisks: Array<{
        branch: string;
        riskLevel: string;
        factors: string[];
      }>;
      recommendations: string[];
    };
  };
}

export default function InsightsComponent() {
  const [insights, setInsights] = useState<InsightResponse | null>(null);
  const queryClient = useQueryClient();
  const { selectedBranch } = useBranch();
  const { toast } = useToast();

  const apiBaseUrl = import.meta.env.VITE_API_BASE_URL || '';

  // Generate Insights Mutation
  const generateInsightsMutation = useMutation({
    mutationFn: async () => {
      const response = await fetch(`${apiBaseUrl}/api/insights/generate`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        credentials: 'include', // Include authentication cookies
        body: JSON.stringify({ branchFilter: selectedBranch?.name || null }),
      });
      
      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(errorText || `HTTP ${response.status}: Failed to generate insights`);
      }
      
      return response.json();
    },
    onSuccess: (data) => {
      setInsights(data);
      queryClient.invalidateQueries({ queryKey: ['/api/insights'] });
      toast({
        title: "Success",
        description: "AI insights generated successfully!",
      });
    },
    onError: (error: Error) => {
      console.error("Failed to generate insights:", error);
      toast({
        title: "Error",
        description: error.message || "Failed to generate insights. Please try again.",
        variant: "destructive",
      });
    }
  });

  const generateNewInsights = async () => {
    try {
      const response = await fetch(`${apiBaseUrl}/api/insights/generate`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        credentials: 'include', // Include authentication cookies
        body: JSON.stringify({ branchFilter: selectedBranch?.name || null }),
      });
      if (response.ok) {
        const data = await response.json();
        setInsights(data);
      }
    } catch (error) {
      console.error("Failed to generate insights:", error);
    }
  };

  const getRiskLevelColor = (level: string) => {
    switch (level.toLowerCase()) {
      case 'high': return 'bg-red-100 text-red-800 border-red-200';
      case 'medium': return 'bg-yellow-100 text-yellow-800 border-yellow-200';
      case 'low': return 'bg-green-100 text-green-800 border-green-200';
      default: return 'bg-gray-100 text-gray-800 border-gray-200';
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">AI Insights</h1>
          <p className="text-gray-600 mt-1">Powered by Gemini 2.5 Pro for branch performance analysis</p>
        </div>
        <Button 
          onClick={() => generateInsightsMutation.mutate()}
          disabled={generateInsightsMutation.isPending}
          className="bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-700 hover:to-purple-700 text-white"
        >
          {generateInsightsMutation.isPending ? (
            <>
              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              Generating...
            </>
          ) : (
            <>
              <Sparkles className="w-4 h-4 mr-2" />
              Generate Insights
            </>
          )}
        </Button>
      </div>

      {/* Data Points Overview */}
      {insights && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center">
              <Target className="w-5 h-5 mr-2 text-blue-600" />
              Analysis Overview
            </CardTitle>
            <CardDescription>
              Generated on {new Date(insights.generatedAt).toLocaleString()}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {/* Cache Status and Regeneration Prompt */}
            <div className="mb-4">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center space-x-2">
                  {insights.fromCache ? (
                    <Badge variant="outline" className="bg-yellow-50 text-yellow-800 border-yellow-300">
                      Cached ({insights.hoursOld}h old)
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="bg-green-50 text-green-800 border-green-300">
                      Fresh Analysis
                    </Badge>
                  )}
                  {insights.expiresAt && (
                    <span className="text-sm text-gray-500">
                      Expires: {new Date(insights.expiresAt).toLocaleString()}
                    </span>
                  )}
                </div>
                {insights.regeneratePrompt && (
                  <div className="text-sm text-amber-600">
                    {insights.regeneratePrompt}
                  </div>
                )}
              </div>
            </div>

            {/* Data Points Grid */}
            {insights.dataPoints && (
              <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
                <div className="text-center">
                  <div className="text-2xl font-bold text-green-600">{insights.dataPoints.collections}</div>
                  <div className="text-sm text-gray-600">Collections</div>
                </div>
                <div className="text-center">
                  <div className="text-2xl font-bold text-orange-600">{insights.dataPoints.disbursements}</div>
                  <div className="text-sm text-gray-600">Disbursements</div>
                </div>
                <div className="text-center">
                  <div className="text-2xl font-bold text-purple-600">{insights.dataPoints.withdrawals}</div>
                  <div className="text-sm text-gray-600">Withdrawals</div>
                </div>
                <div className="text-center">
                  <div className="text-2xl font-bold text-blue-600">{insights.dataPoints.loans}</div>
                  <div className="text-sm text-gray-600">Active Loans</div>
                </div>
                <div className="text-center">
                  <div className="text-2xl font-bold text-indigo-600">{insights.dataPoints.branches}</div>
                  <div className="text-sm text-gray-600">Branches</div>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Insights Display */}
      {insights && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Branch Analysis */}
          <Card className="lg:col-span-1">
            <CardHeader>
              <CardTitle className="flex items-center">
                <TrendingUp className="w-5 h-5 mr-2 text-green-600" />
                Branch Performance Analysis
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="p-4 bg-green-50 rounded-lg border border-green-200">
                <h4 className="font-semibold text-green-800 mb-2">Top Performer</h4>
                <p className="text-green-700">{insights.insights.branchAnalysis.topPerformer}</p>
              </div>
              
              <div className="p-4 bg-blue-50 rounded-lg border border-blue-200">
                <h4 className="font-semibold text-blue-800 mb-2">Comparative Analysis</h4>
                <p className="text-blue-700">{insights.insights.branchAnalysis.comparison}</p>
              </div>

              <div className="p-4 bg-purple-50 rounded-lg border border-purple-200">
                <h4 className="font-semibold text-purple-800 mb-2">Best Practices</h4>
                <ul className="space-y-1">
                  {insights.insights.branchAnalysis.bestPractices.map((practice, index) => (
                    <li key={index} className="text-purple-700 flex items-start">
                      <span className="text-purple-500 mr-2">•</span>
                      {practice}
                    </li>
                  ))}
                </ul>
              </div>
            </CardContent>
          </Card>

          {/* RO Analysis */}
          <Card className="lg:col-span-1">
            <CardHeader>
              <CardTitle className="flex items-center">
                <Users className="w-5 h-5 mr-2 text-blue-600" />
                Relationship Officer Analysis
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="p-4 bg-yellow-50 rounded-lg border border-yellow-200">
                <h4 className="font-semibold text-yellow-800 mb-2">Performance Coaching</h4>
                <ul className="space-y-1">
                  {insights.insights.roAnalysis.coaching.map((item, index) => (
                    <li key={index} className="text-yellow-700 flex items-start">
                      <span className="text-yellow-500 mr-2">•</span>
                      {item}
                    </li>
                  ))}
                </ul>
              </div>

              <div className="p-4 bg-indigo-50 rounded-lg border border-indigo-200">
                <h4 className="font-semibold text-indigo-800 mb-2">Team Optimization</h4>
                <ul className="space-y-1">
                  {insights.insights.roAnalysis.teamOptimization.map((item, index) => (
                    <li key={index} className="text-indigo-700 flex items-start">
                      <span className="text-indigo-500 mr-2">•</span>
                      {item}
                    </li>
                  ))}
                </ul>
              </div>

              <div className="p-4 bg-pink-50 rounded-lg border border-pink-200">
                <h4 className="font-semibold text-pink-800 mb-2">Workload Analysis</h4>
                <ul className="space-y-1">
                  {insights.insights.roAnalysis.workloadAnalysis.map((item, index) => (
                    <li key={index} className="text-pink-700 flex items-start">
                      <span className="text-pink-500 mr-2">•</span>
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
            </CardContent>
          </Card>

          {/* Risk Assessment */}
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle className="flex items-center">
                <Shield className="w-5 h-5 mr-2 text-red-600" />
                Risk Assessment
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-3">
                  <h4 className="font-semibold text-gray-800">Branch Risk Levels</h4>
                  {insights.insights.riskAssessment.branchRisks.map((risk, index) => (
                    <div key={index} className="p-3 bg-white rounded-lg border border-gray-200">
                      <div className="flex items-center justify-between mb-2">
                        <span className="font-medium text-gray-900">{risk.branch}</span>
                        <Badge className={`${getRiskLevelColor(risk.riskLevel)} text-xs`}>
                          {risk.riskLevel}
                        </Badge>
                      </div>
                      <ul className="space-y-1">
                        {risk.factors.map((factor, factorIndex) => (
                          <li key={factorIndex} className="text-sm text-gray-600 flex items-start">
                            <span className="text-gray-400 mr-2">•</span>
                            {factor}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>

                <div className="space-y-3">
                  <h4 className="font-semibold text-gray-800">Recommendations</h4>
                  <div className="p-4 bg-red-50 rounded-lg border border-red-200">
                    <ul className="space-y-2">
                      {insights.insights.riskAssessment.recommendations.map((rec, index) => (
                        <li key={index} className="text-red-700 flex items-start">
                          <AlertTriangle className="w-4 h-4 mr-2 mt-0.5 text-red-500 flex-shrink-0" />
                          {rec}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Loading State */}
      {generateInsightsMutation.isPending && (
        <Card className="text-center py-12">
          <CardContent>
            <Loader2 className="w-16 h-16 mx-auto text-blue-600 mb-4 animate-spin" />
            <h3 className="text-lg font-semibold text-gray-900 mb-2">Generating AI Insights</h3>
            <p className="text-gray-600 mb-6">
              Analyzing your transaction data with Gemini AI... This may take up to 30 seconds.
            </p>
            <div className="w-full bg-gray-200 rounded-full h-2">
              <div className="bg-blue-600 h-2 rounded-full animate-pulse" style={{ width: '60%' }}></div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Initial State */}
      {!insights && !generateInsightsMutation.isPending && (
        <Card className="text-center py-12">
          <CardContent>
            <Lightbulb className="w-16 h-16 mx-auto text-gray-400 mb-4" />
            <h3 className="text-lg font-semibold text-gray-900 mb-2">Generate AI Insights</h3>
            <p className="text-gray-600 mb-6">
              Click "Generate Insights" to analyze your branch performance, RO effectiveness, and risk assessment using AI
            </p>
            <Button 
              onClick={() => generateInsightsMutation.mutate()}
              className="bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-700 hover:to-purple-700 text-white"
            >
              <Sparkles className="w-4 h-4 mr-2" />
              Generate Insights
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Error State */}
      {generateInsightsMutation.isError && (
        <Card className="border-red-200 bg-red-50">
          <CardContent className="pt-6">
            <div className="flex items-center justify-between">
              <div className="flex items-center">
                <AlertTriangle className="w-5 h-5 text-red-600 mr-2" />
                <span className="text-red-800">
                  Failed to generate insights. Please try again.
                </span>
              </div>
              <Button 
                onClick={() => generateInsightsMutation.mutate()}
                variant="outline"
                className="ml-4"
              >
                Retry
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}