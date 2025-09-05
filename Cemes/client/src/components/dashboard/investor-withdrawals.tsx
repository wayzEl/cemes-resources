import React from "react";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { LoadingOverlay } from '../ui/loading-dots';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../ui/table";
import { ArrowDownCircle, Building2, Calendar, TrendingDown } from "lucide-react";
import { useBranch } from "../../lib/branch-context";

interface Withdrawal {
  entityUnit: number;
  branchName: string;
  investorId: number;
  amount: number;
  mpesaCharges: number;
  createDate: string;
}

export default function InvestorWithdrawals() {
  const { selectedBranch, selectedEntityUnit } = useBranch();
  
  const apiBaseUrl = '';
  
  const { data: withdrawals, isLoading, error } = useQuery({
    queryKey: [`${apiBaseUrl}/api/cemes/withdrawals-hybrid`],
    refetchInterval: 300000, // Refresh every 5 minutes (since we have database caching)
    staleTime: 0,
  });

  // Debug logging
  console.log('Withdrawals Query Debug:', { 
    data: withdrawals, 
    isLoading, 
    error,
    dataLength: Array.isArray(withdrawals) ? withdrawals.length : 'not array',
    hasAPIData: Array.isArray(withdrawals) && withdrawals.length > 0
  });

  const formatAmount = (amount: number) => {
    return `KES ${amount.toLocaleString()}`;
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    });
  };

  // Filter withdrawals by selected branch if one is selected
  const filteredWithdrawals = Array.isArray(withdrawals) && selectedBranch
    ? withdrawals.filter(w => w.branchName === selectedBranch.name)
    : withdrawals || [];

  // Calculate totals from filtered data
  const totalWithdrawals = Array.isArray(filteredWithdrawals) 
    ? filteredWithdrawals.reduce((sum, w) => sum + w.amount, 0)
    : 0;
  
  const totalCharges = Array.isArray(filteredWithdrawals)
    ? filteredWithdrawals.reduce((sum, w) => sum + w.mpesaCharges, 0)
    : 0;

  if (isLoading) {
    return <LoadingOverlay message="Loading investor withdrawals..." />;
  }

  // API data status indicator
  const hasAPIData = Array.isArray(withdrawals) && withdrawals.length > 0;
  
  return (
    <div className="space-y-6">
      {/* Dashboard Header */}
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Investor Withdrawals</h2>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <Card>
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-600">Total Withdrawals</p>
                <p className="text-2xl font-bold text-red-600">
                  {formatAmount(totalWithdrawals)}
                </p>
              </div>
              <div className="h-8 w-8 bg-red-100 rounded-full flex items-center justify-center">
                <TrendingDown className="h-4 w-4 text-red-600" />
              </div>
            </div>
            <div className="flex items-center justify-between mt-2">
              <p className="text-xs text-gray-500">
                {selectedBranch ? `${selectedBranch.name} Branch` : 'All Branches'}
              </p>
              {hasAPIData && (
                <div className="flex items-center text-xs text-green-600">
                  <div className="w-2 h-2 bg-green-500 rounded-full mr-1 animate-pulse"></div>
                  Live
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-600">Transaction Count</p>
                <p className="text-2xl font-bold text-gray-900">
                  {Array.isArray(filteredWithdrawals) ? filteredWithdrawals.length : 0}
                </p>
              </div>
              <div className="h-8 w-8 bg-blue-100 rounded-full flex items-center justify-center">
                <Calendar className="h-4 w-4 text-blue-600" />
              </div>
            </div>
            <div className="flex items-center justify-between mt-2">
              <p className="text-xs text-gray-500">
                {selectedBranch ? `${selectedBranch.name} only` : 'All branches'}
              </p>
              {hasAPIData && (
                <div className="flex items-center text-xs text-green-600">
                  <div className="w-2 h-2 bg-green-500 rounded-full mr-1 animate-pulse"></div>
                  Live
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-600">M-Pesa Charges</p>
                <p className="text-2xl font-bold text-orange-600">
                  {formatAmount(totalCharges)}
                </p>
              </div>
              <div className="h-8 w-8 bg-orange-100 rounded-full flex items-center justify-center">
                <ArrowDownCircle className="h-4 w-4 text-orange-600" />
              </div>
            </div>
            <div className="flex items-center justify-between mt-2">
              <p className="text-xs text-gray-500">
                {selectedBranch ? `${selectedBranch.name} fees` : 'All branches'}
              </p>
              {hasAPIData && (
                <div className="flex items-center text-xs text-green-600">
                  <div className="w-2 h-2 bg-green-500 rounded-full mr-1 animate-pulse"></div>
                  Live
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Withdrawals Table */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <ArrowDownCircle className="w-5 h-5 text-red-600" />
              <span>Recent Withdrawals</span>
            </div>
            <Badge variant="outline" className="border-red-600 text-red-600">
              {Array.isArray(filteredWithdrawals) ? filteredWithdrawals.length : 0} Records
            </Badge>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Branch</TableHead>
                  <TableHead>Investor ID</TableHead>
                  <TableHead>Amount</TableHead>
                  <TableHead>M-Pesa Charges</TableHead>
                  <TableHead>Net Amount</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {Array.isArray(filteredWithdrawals) && filteredWithdrawals.slice(0, 10).map((withdrawal, index) => (
                  <TableRow key={index} className="hover:bg-gray-50">
                    <TableCell className="font-mono text-sm">
                      {formatDate(withdrawal.createDate)}
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center space-x-2">
                        <Building2 className="w-4 h-4 text-gray-400" />
                        <span className="text-sm">{withdrawal.branchName || `Branch ${withdrawal.entityUnit}`}</span>
                      </div>
                    </TableCell>
                    <TableCell className="font-mono text-sm">
                      {withdrawal.investorId}
                    </TableCell>
                    <TableCell className="font-semibold text-red-600">
                      {formatAmount(withdrawal.amount)}
                    </TableCell>
                    <TableCell className="text-orange-600">
                      {formatAmount(withdrawal.mpesaCharges)}
                    </TableCell>
                    <TableCell className="font-semibold">
                      {formatAmount(withdrawal.amount - withdrawal.mpesaCharges)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          
          {Array.isArray(filteredWithdrawals) && filteredWithdrawals.length === 0 && (
            <div className="text-center py-8">
              <ArrowDownCircle className="w-12 h-12 text-gray-400 mx-auto mb-4" />
              <p className="text-gray-500">
                {selectedBranch 
                  ? "No withdrawal records found for selected branch" 
                  : "No withdrawal records found"}
              </p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}