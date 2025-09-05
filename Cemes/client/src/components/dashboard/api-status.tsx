import React from "react";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { LoadingOverlay } from "@/components/ui/loading-dots";
import { CheckCircle, XCircle, Clock, Activity, Building2, ArrowDownCircle, Banknote } from "lucide-react";

// Type definitions for API responses
interface DashboardMetrics {
  cemesApiStatus?: {
    collections: boolean;
    disbursements: boolean;
    withdrawals: boolean;
    royalty?: boolean;
  };
}

interface CemesStatus {
  connected: boolean;
  timestamp: string;
  investorId?: number;
  error?: string;
}

interface Transaction {
  entityUnit: number;
  transAmount: number;
  transTime: string;
  disbursedAmount?: number;
  mpesaCharges?: number;
}

interface WithdrawalData {
  entityUnit: number;
  branchName: string;
  investorId: number;
  amount: number;
  createDate: string;
}

export default function ApiStatus() {
  const { data: status, isLoading } = useQuery<CemesStatus>({
    queryKey: ["/api/cemes/status"],
    refetchInterval: 30000,
  });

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

  const { data: withdrawals } = useQuery<WithdrawalData[]>({
    queryKey: ["/api/cemes/withdrawals-daily"],
    refetchInterval: 120000,
  });

  const apiEndpoints = [
    {
      name: "Collections Today",
      status: metrics?.cemesApiStatus?.collections,
      icon: ArrowDownCircle,
      color: "text-green-600",
      bgColor: "bg-green-100",
      data: Array.isArray(collections) ? collections.length : 0,
      label: "transactions"
    },
    {
      name: "Disbursements Today", 
      status: metrics?.cemesApiStatus?.disbursements,
      icon: Banknote,
      color: "text-blue-600",
      bgColor: "bg-blue-100",
      data: Array.isArray(disbursements) ? disbursements.length : 0,
      label: "loans"
    },
    {
      name: "Withdrawals Daily",
      status: metrics?.cemesApiStatus?.withdrawals,
      icon: Building2,
      color: "text-orange-600", 
      bgColor: "bg-orange-100",
      data: Array.isArray(withdrawals) ? withdrawals.length : 0,
      label: "records"
    },
    {
      name: "Royalty Data",
      status: metrics?.cemesApiStatus?.royalty,
      icon: Activity,
      color: "text-purple-600",
      bgColor: "bg-purple-100", 
      data: "N/A",
      label: "endpoint"
    }
  ];

  if (isLoading) {
    return <LoadingOverlay message="Checking API status..." />;
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <Activity className="w-5 h-5 text-[#ffba34]" />
            <span>Cemes API Status</span>
          </div>
          <div className="flex items-center space-x-2">
            {status?.connected ? (
              <div className="w-2 h-2 bg-green-500 rounded-full animate-pulse"></div>
            ) : (
              <div className="w-2 h-2 bg-red-500 rounded-full"></div>
            )}
            <Badge variant={status?.connected ? "default" : "destructive"}>
              {status?.connected ? "Connected" : "Disconnected"}
            </Badge>
          </div>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="space-y-4">
          {/* Connection Info */}
          <div className="p-4 bg-gray-50 rounded-lg">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
              <div>
                <span className="text-gray-600">Investor ID:</span>
                <span className="ml-2 font-mono">{status?.investorId || "35034"}</span>
              </div>
              <div>
                <span className="text-gray-600">Last Updated:</span>
                <span className="ml-2">
                  {status?.timestamp 
                    ? new Date(status.timestamp).toLocaleTimeString()
                    : "Unknown"
                  }
                </span>
              </div>
            </div>
          </div>

          {/* API Endpoints Status */}
          <div className="space-y-3">
            {apiEndpoints.map((endpoint, index) => (
              <div key={index} className="flex items-center justify-between p-3 border rounded-lg hover:bg-gray-50 transition-colors">
                <div className="flex items-center space-x-3">
                  <div className={`w-8 h-8 ${endpoint.bgColor} rounded-full flex items-center justify-center`}>
                    <endpoint.icon className={`w-4 h-4 ${endpoint.color}`} />
                  </div>
                  <div>
                    <p className="font-medium">{endpoint.name}</p>
                    <p className="text-sm text-gray-600">
                      {endpoint.data} {endpoint.label}
                    </p>
                  </div>
                </div>
                <div className="flex items-center space-x-2">
                  {endpoint.status ? (
                    <CheckCircle className="w-5 h-5 text-green-600" />
                  ) : (
                    <XCircle className="w-5 h-5 text-red-600" />
                  )}
                  <Badge variant={endpoint.status ? "default" : "destructive"} className="text-xs">
                    {endpoint.status ? "Active" : "Error"}
                  </Badge>
                </div>
              </div>
            ))}
          </div>

          {/* System Info */}
          <div className="mt-6 p-4 bg-blue-50 rounded-lg">
            <div className="flex items-center space-x-2 mb-2">
              <Clock className="w-4 h-4 text-blue-600" />
              <span className="text-sm font-medium text-blue-900">System Information</span>
            </div>
            <div className="text-sm text-blue-800 space-y-1">
              <p>• API Base URL: api.cemesportal.com</p>
              <p>• Authentication: Active session with Test user</p>
              <p>• Branch Access: 4 locations (52, 119, 154, 168)</p>
              <p>• Data Refresh: Every 30-120 seconds</p>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}