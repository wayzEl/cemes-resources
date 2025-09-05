import React from "react";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { LoadingOverlay } from '../ui/loading-dots';
import { Activity, ArrowUp, ArrowDown, Clock } from "lucide-react";
import { useBranch } from "../../lib/branch-context";

interface Transaction {
  id: string;
  type: 'collection' | 'disbursement';
  amount: number;
  time: string;
  branchName: string;
  entityUnit: number;
  ro: string;
  loanId: number | null;
  details: string;
  reference: string;
}

interface LiveTransactionsResponse {
  transactions: Transaction[];
  total: number;
  date: string;
}

export default function LiveTransactionsTable() {
  const { selectedBranch } = useBranch();
  
  // Get today's date for filtering
  const today = new Date().toISOString().split('T')[0]; // YYYY-MM-DD format
  const branchId = selectedBranch?.entityUnit;
  const apiBaseUrl = (import.meta as any).env?.VITE_API_BASE_URL ?? '';

  // Fetch Collections from external API (same as Cash Flow chart)
  const { data: collectionsData, isLoading: isLoadingCollections } = useQuery<any[]>({
    queryKey: ['external-collections-raw', branchId, today],
    enabled: !!branchId,
    queryFn: async () => {
      const url = `${apiBaseUrl}/api/cemes/collections-today?investorId=33906&branch=${branchId}&startDate=${today}&endDate=${today}`;
      const resp = await fetch(url, { method: 'GET' });
      if (!resp.ok) throw new Error('Failed to fetch collections');
      const json = await resp.json();
      return Array.isArray(json) ? json : (Array.isArray(json?.data) ? json.data : []);
    },
    refetchInterval: 30000,
    staleTime: 0,
  });

  // Fetch Disbursements from external API (same as Cash Flow chart)
  const { data: disbursementsData, isLoading: isLoadingDisbursements } = useQuery<any[]>({
    queryKey: ['external-disbursements-raw', branchId, today],
    enabled: !!branchId,
    queryFn: async () => {
      const url = `${apiBaseUrl}/api/cemes/disbursements-today?investorId=33906&branch=${branchId}&startDate=${today}&endDate=${today}`;
      const resp = await fetch(url, { method: 'GET' });
      if (!resp.ok) throw new Error('Failed to fetch disbursements');
      const json = await resp.json();
      return Array.isArray(json) ? json : (Array.isArray(json?.data) ? json.data : []);
    },
    refetchInterval: 30000,
    staleTime: 0,
  });

  const isLoading = isLoadingCollections || isLoadingDisbursements;
  const error = null; // Handle errors from individual queries if needed

  // Transform external data to transaction format
  const transactionsData: LiveTransactionsResponse = React.useMemo(() => {
    const transactions: Transaction[] = [];
    
    // Add collections
    (collectionsData || []).forEach((item, index) => {
      const time = item?.transTime ?? item?.transactionTime ?? item?.dateTime ?? item?.date ?? item?.createdAt;
      const amount = Number(item?.transAmount ?? item?.transactionAmount ?? item?.amountCollected ?? item?.amount ?? item?.value ?? 0);
      if (time && amount > 0) {
        transactions.push({
          id: `collection-${index}-${time}`,
          type: 'collection',
          amount,
          time,
          branchName: selectedBranch?.name || 'Unknown',
          entityUnit: branchId || 0,
          ro: item?.ro || item?.officer || 'Unknown RO',
          loanId: item?.loanId || null,
          details: `Collection - ${item?.customerName || item?.customer || 'Loan Payment'}`,
          reference: item?.reference || item?.transactionId || `COL-${index}`
        });
      }
    });

    // Add disbursements
    (disbursementsData || []).forEach((item, index) => {
      const time = item?.disbursmentDate ?? item?.disbursementDate ?? item?.dateTime ?? item?.date ?? item?.createdAt;
      const amount = Number(item?.disbursedAmount ?? item?.amount ?? item?.value ?? 0);
      if (time && amount > 0) {
        transactions.push({
          id: `disbursement-${index}-${time}`,
          type: 'disbursement',
          amount,
          time,
          branchName: selectedBranch?.name || 'Unknown',
          entityUnit: branchId || 0,
          ro: item?.ro || item?.officer || 'Unknown RO',
          loanId: item?.loanId || null,
          details: `Disbursement - ${item?.customerName || item?.customer || 'Loan Disbursement'}`,
          reference: item?.reference || item?.transactionId || `DISB-${index}`
        });
      }
    });

    return {
      transactions,
      total: transactions.length,
      date: today
    };
  }, [collectionsData, disbursementsData, selectedBranch, branchId, today]);

  const formatAmount = (amount: number) => {
    return new Intl.NumberFormat('en-KE', {
      style: 'currency',
      currency: 'KES',
      minimumFractionDigits: 0,
    }).format(amount);
  };

  const formatTime = (time: string) => {
    return new Date(time).toLocaleTimeString('en-KE', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true
    });
  };

  const formatDate = (time: string) => {
    return new Date(time).toLocaleDateString('en-KE', {
      month: 'short',
      day: 'numeric'
    });
  };

  if (error) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center space-x-2">
            <Activity className="w-5 h-5 text-red-500" />
            <span>Live Transactions</span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="text-center py-8">
            <p className="text-red-600 font-medium">Failed to load transactions</p>
            <p className="text-sm text-gray-500">Please try refreshing the page</p>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <Activity className="w-5 h-5 text-[#ffba34]" />
            <span>Today's Transactions</span>
          </div>
          <Badge variant="outline" className="border-green-600 text-green-600">
            {(transactionsData?.transactions || []).filter(t => t.type === 'collection' || t.type === 'disbursement').length} Today
          </Badge>
        </CardTitle>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <LoadingOverlay message="Loading transactions..." />
        ) : (transactionsData?.transactions || []).filter(t => t.type === 'collection' || t.type === 'disbursement').length === 0 ? (
          <div className="text-center py-8">
            <Activity className="w-12 h-12 text-gray-400 mx-auto mb-4" />
            <p className="text-gray-600 font-medium">No transactions today</p>
            <p className="text-sm text-gray-500">
              {selectedBranch 
                ? `No collections or disbursements found for ${selectedBranch.name} today`
                : "No collections or disbursements found today"
              }
            </p>
            <div className="mt-4 p-3 bg-green-50 rounded-lg">
              <p className="text-xs text-green-600 mb-2">
                ✅ Now using same external APIs as Cash Flow chart
              </p>
              <ul className="text-xs text-green-600 space-y-1">
                <li>• Collections: CEMES Franchise API</li>
                <li>• Disbursements: CEMES Franchise API</li>
                <li>• Real-time data synchronized with widgets</li>
              </ul>
            </div>
            {selectedBranch && (
              <div className="mt-4">
                <p className="text-xs text-gray-400 mb-2">Try switching to a branch with recent activity:</p>
                <div className="flex justify-center space-x-2 text-xs">
                  <span className="bg-blue-100 text-blue-600 px-2 py-1 rounded">KWALE</span>
                  <span className="bg-blue-100 text-blue-600 px-2 py-1 rounded">MALABA</span>
                  <span className="bg-blue-100 text-blue-600 px-2 py-1 rounded">KAKAMEGA</span>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-2 max-h-96 overflow-y-auto">
            {transactionsData?.transactions
              .filter((transaction) => 
                // Only show disbursements and collections
                transaction.type === 'collection' || transaction.type === 'disbursement'
              )
              .sort((a, b) => new Date(b.time).getTime() - new Date(a.time).getTime()) // Sort by time descending (newest first)
              .map((transaction) => (
              <div
                key={transaction.id}
                className="flex items-center space-x-3 p-3 rounded-lg hover:bg-gray-50 transition-colors"
              >
                <div className={`w-8 h-8 rounded-full flex items-center justify-center ${
                  transaction.type === 'collection' 
                    ? 'bg-green-100 text-green-600' 
                    : 'bg-red-100 text-red-600'
                }`}>
                  {transaction.type === 'collection' ? (
                    <ArrowUp className="w-4 h-4" />
                  ) : (
                    <ArrowDown className="w-4 h-4" />
                  )}
                </div>
                
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-medium text-gray-900 truncate">
                      {transaction.details}
                    </p>
                    <span className={`text-sm font-semibold ${
                      transaction.type === 'collection' ? 'text-green-600' : 'text-red-600'
                    }`}>
                      {transaction.type === 'collection' ? '+' : '-'}{formatAmount(transaction.amount)}
                    </span>
                  </div>
                  
                  <div className="flex items-center space-x-4 mt-1">
                    <span className="text-xs text-gray-500 flex items-center">
                      <Clock className="w-3 h-3 mr-1" />
                      {formatTime(transaction.time)} • {formatDate(transaction.time)}
                    </span>
                    <span className="text-xs text-gray-500">
                      {transaction.branchName}
                    </span>
                    <span className="text-xs text-gray-500">
                      {transaction.ro}
                    </span>
                    <span className="text-xs text-gray-500">
                      Ref: {transaction.reference}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}