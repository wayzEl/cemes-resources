import React from "react";
import { useQuery } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { LoadingDots } from "@/components/ui/loading-dots";
import { Activity, Wifi, AlertTriangle, CheckCircle, Clock, XCircle } from "lucide-react";

// Local interface for type safety
interface CemesStatus {
  connected: boolean;
  timestamp: string;
  investorId?: number;
  error?: string;
}

export default function LiveDataIndicator() {
  const { data: statusData, isLoading } = useQuery<CemesStatus>({
    queryKey: ["/api/cemes/status"],
    refetchInterval: 30000,
  });

  // Safe type checking for status
  const status = statusData as CemesStatus | undefined;

  const { data: collections } = useQuery({
    queryKey: ["/api/cemes/collections-today"],
    refetchInterval: 60000,
    enabled: status?.connected,
  });

  const { data: disbursements } = useQuery({
    queryKey: ["/api/cemes/disbursements-today"],
    refetchInterval: 60000,
    enabled: status?.connected,
  });

  if (isLoading) {
    return (
      <Card className="border-orange-200">
        <CardContent className="p-4">
          <div className="flex items-center justify-center">
            <LoadingDots size={15} />
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className={`border-2 ${status?.connected ? 'border-green-200 bg-green-50' : 'border-red-200 bg-red-50'}`}>
      <CardContent className="p-4">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center space-x-2">
            {status?.connected ? (
              <CheckCircle className="w-5 h-5 text-green-600" />
            ) : (
              <XCircle className="w-5 h-5 text-red-600" />
            )}
            <h3 className="font-semibold text-sm">
              Cemes API {status?.connected ? 'Connected' : 'Disconnected'}
            </h3>
          </div>
          <Badge variant={status?.connected ? 'default' : 'destructive'} className="text-xs">
            {status?.connected ? 'Live' : 'Offline'}
          </Badge>
        </div>
        
        {status?.connected && (
          <div className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-gray-600">Today's Collections:</span>
              <span className="font-medium text-[#ffba34]">
                KES {collections && Array.isArray(collections) 
                  ? collections.reduce((sum, t) => sum + (t.transAmount || 0), 0).toLocaleString()
                  : (collections as any)?.amount ? parseFloat((collections as any).amount).toLocaleString() : '0'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-600">Today's Disbursements:</span>
              <span className="font-medium text-[#ffba34]">
                KES {disbursements && Array.isArray(disbursements)
                  ? disbursements.reduce((sum, t) => sum + (t.transAmount || 0), 0).toLocaleString()
                  : (disbursements as any)?.amount ? parseFloat((disbursements as any).amount).toLocaleString() : '0'}
              </span>
            </div>
            <div className="flex justify-between pt-2 border-t border-green-200">
              <span className="text-gray-600">Net Cash Flow:</span>
              <span className="font-bold text-green-600">
                KES {(() => {
                  const collectionsTotal = collections && Array.isArray(collections) 
                    ? collections.reduce((sum, t) => sum + (t.transAmount || 0), 0)
                    : (collections as any)?.amount || 0;
                  const disbursementsTotal = disbursements && Array.isArray(disbursements)
                    ? disbursements.reduce((sum, t) => sum + (t.transAmount || 0), 0)
                    : (disbursements as any)?.amount || 0;
                  return (collectionsTotal - disbursementsTotal).toLocaleString();
                })()}
              </span>
            </div>
          </div>
        )}
        
        <div className="mt-3 text-xs text-gray-500">
          Investor ID: {status?.investorId || '35034'} • 
          Transactions: {collections && Array.isArray(collections) ? collections.length : 0} collections, {disbursements && Array.isArray(disbursements) ? disbursements.length : 0} disbursements •
          Last updated: {status?.timestamp ? new Date(status.timestamp).toLocaleTimeString() : 'Unknown'}
        </div>
      </CardContent>
    </Card>
  );
}