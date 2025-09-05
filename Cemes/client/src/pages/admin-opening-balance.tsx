import React, { useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Calculator, History, Save, RefreshCw } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useBranch } from "@/lib/branch-context";
import { apiRequest } from "@/lib/queryClient";

interface OpeningBalanceEntry {
  id: string;
  branchName: string;
  entityUnit: number;
  amount: number;
  effectiveDate: string;
  createdAt: string;
  createdBy: string;
}

interface BranchData {
  name: string;
  entityUnit: number;
}

export default function AdminOpeningBalance() {
  const [selectedBranch, setSelectedBranch] = useState<string>("");
  const [selectedEntityUnit, setSelectedEntityUnit] = useState<number>(0);
  const [amount, setAmount] = useState<string>("");
  const [effectiveDate, setEffectiveDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [isRecalculating, setIsRecalculating] = useState(false);
  const [bulkCsv, setBulkCsv] = useState<string>("");
  const [bulkEffectiveDate, setBulkEffectiveDate] = useState<string>(new Date().toISOString().split('T')[0]);
  
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { branches } = useBranch();

  // Fetch existing opening balance entries
  const { data: openingBalances, isLoading: isLoadingBalances } = useQuery<OpeningBalanceEntry[]>({
    queryKey: ["/api/admin/opening-balances"],
    refetchInterval: 30000,
  });

  // Bulk upload mutation
  const bulkUploadMutation = useMutation({
    mutationFn: async (payload: { effectiveDate: string; rows: { branchName: string; amount: number }[] }) => {
      return await apiRequest("POST", "/api/admin/opening-balances/bulk", payload);
    },
    onSuccess: () => {
      toast({ title: "Bulk Upload Complete", description: "Opening balances processed." });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/opening-balances"] });
      queryClient.invalidateQueries({ queryKey: ["/api/cashflow/historical"] });
      setBulkCsv("");
      setBulkEffectiveDate(new Date().toISOString().split('T')[0]);
    },
    onError: () => {
      toast({ title: "Bulk Upload Failed", description: "Please check your CSV and try again.", variant: "destructive" });
    }
  });

  // Mismatch scan/fix
  const { data: mismatchScan, refetch: refetchMismatches } = useQuery<any>({
    queryKey: ["/api/admin/opening-balances/mismatches"],
    queryFn: async () => await apiRequest("GET", "/api/admin/opening-balances/mismatches"),
    refetchInterval: 60000,
  });

  const fixMismatchesMutation = useMutation({
    mutationFn: async () => await apiRequest("POST", "/api/admin/opening-balances/fix-mismatches", {}),
    onSuccess: () => {
      toast({ title: "Fixed mappings", description: "Branch to entity unit mismatches resolved." });
      refetchMismatches();
      queryClient.invalidateQueries({ queryKey: ["/api/admin/opening-balances"] });
    },
    onError: () => {
      toast({ title: "Fix failed", description: "Could not fix mismatches.", variant: "destructive" });
    }
  });

  // Defensive client-side dedupe: always show only the latest per branch
  const visibleOpeningBalances = useMemo(() => {
    if (!openingBalances || openingBalances.length === 0) return openingBalances || [];

    const normalize = (name: string) => (name || "").trim().toUpperCase();
    const toMs = (v: string | number) => {
      if (v == null) return 0;
      if (typeof v === "number") return v > 1e12 ? v : v * 1000;
      const ts = Date.parse(v);
      return isNaN(ts) ? 0 : ts;
    };

    const grouped = new Map<string, OpeningBalanceEntry[]>();
    for (const ob of openingBalances) {
      const key = normalize(ob.branchName);
      if (!grouped.has(key)) grouped.set(key, []);
      grouped.get(key)!.push(ob);
    }

    const pickLatest = (items: OpeningBalanceEntry[]) => {
      return items.reduce((best, cur) => {
        const bestEff = toMs(best.effectiveDate);
        const bestCre = toMs(best.createdAt);
        const curEff = toMs(cur.effectiveDate);
        const curCre = toMs(cur.createdAt);
        if (curEff > bestEff) return cur;
        if (curEff === bestEff && curCre > bestCre) return cur;
        return best;
      }, items[0]);
    };

    return Array.from(grouped.values()).map(pickLatest);
  }, [openingBalances]);

  // Create/Update opening balance mutation
  const createOpeningBalanceMutation = useMutation({
    mutationFn: async (data: {
      branchName: string;
      entityUnit: number;
      amount: number;
      effectiveDate: string;
    }) => {
      return await apiRequest("POST", "/api/admin/opening-balances", data);
    },
    onSuccess: () => {
      toast({
        title: "Opening Balance Updated",
        description: "The opening balance has been successfully updated.",
      });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/opening-balances"] });
      queryClient.invalidateQueries({ queryKey: ["/api/cashflow/historical"] });
      // Clear form
      setSelectedBranch("");
      setSelectedEntityUnit(0);
      setAmount("");
      setEffectiveDate(new Date().toISOString().split('T')[0]);
    },
    onError: (error) => {
      toast({
        title: "Error",
        description: "Failed to update opening balance. Please try again.",
        variant: "destructive",
      });
    },
  });

  // Recalculate historical data mutation
  const recalculateHistoricalMutation = useMutation({
    mutationFn: async (data: {
      branchName: string;
      entityUnit: number;
      fromDate: string;
    }) => {
      return await apiRequest("POST", "/api/admin/recalculate-historical", data);
    },
    onSuccess: () => {
      toast({
        title: "Historical Data Recalculated",
        description: "All historical closing balances have been recalculated successfully.",
      });
      queryClient.invalidateQueries({ queryKey: ["/api/cashflow/historical"] });
      setIsRecalculating(false);
    },
    onError: (error) => {
      toast({
        title: "Error",
        description: "Failed to recalculate historical data. Please try again.",
        variant: "destructive",
      });
      setIsRecalculating(false);
    },
  });

  const { data: dynamicOpeningBalance, isLoading: isLoadingDynamicBalance } = useQuery({
    queryKey: ["/api/admin/dynamic-opening-balance", selectedBranch, selectedEntityUnit],
    queryFn: async () => {
      if (!selectedBranch || !selectedEntityUnit) return null;
      return await apiRequest(`/api/admin/dynamic-opening-balance/${selectedBranch}/${selectedEntityUnit}`);
    },
    enabled: !!selectedBranch && !!selectedEntityUnit,
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!selectedBranch || !selectedEntityUnit || !amount || !effectiveDate) {
      toast({
        title: "Validation Error",
        description: "Please fill in all required fields.",
        variant: "destructive",
      });
      return;
    }

    const numericAmount = parseFloat(amount);
    if (isNaN(numericAmount) || numericAmount < 0) {
      toast({
        title: "Invalid Amount",
        description: "Please enter a valid positive number for the amount.",
        variant: "destructive",
      });
      return;
    }

    createOpeningBalanceMutation.mutate({
      branchName: selectedBranch,
      entityUnit: selectedEntityUnit,
      amount: numericAmount,
      effectiveDate,
    });
  };

  const handleRecalculate = (branchName: string, entityUnit: number, fromDate: string) => {
    setIsRecalculating(true);
    recalculateHistoricalMutation.mutate({
      branchName,
      entityUnit,
      fromDate,
    });
  };

  const handleBranchSelect = (branchName: string) => {
    setSelectedBranch(branchName);
    const branch = branches?.find(b => b.name === branchName);
    if (branch) {
      setSelectedEntityUnit(branch.entityUnit);
    }
  };

  const formatAmount = (amount: number) => {
    return `KES ${amount.toLocaleString()}`;
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric'
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Opening Balance Management</h1>
          <p className="text-gray-600">
            Manage branch opening balances and recalculate historical closing balances
          </p>
        </div>
        <Badge variant="secondary" className="bg-blue-100 text-blue-800">
          Admin Panel
        </Badge>
      </div>

      {/* Create/Update Opening Balance Form */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center space-x-2">
            <Calculator className="w-5 h-5" />
            <span>Set Opening Balance</span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="branch">Branch</Label>
                <Select value={selectedBranch} onValueChange={handleBranchSelect}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select a branch" />
                  </SelectTrigger>
                  <SelectContent>
                    {branches?.map((branch) => (
                      <SelectItem key={branch.entityUnit} value={branch.name}>
                        {branch.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              
              <div className="space-y-2">
                <Label htmlFor="amount">Opening Balance Amount (KES)</Label>
                <Input
                  id="amount"
                  type="number"
                  step="0.01"
                  min="0"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="Enter amount"
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="effectiveDate">Effective Date</Label>
              <Input
                id="effectiveDate"
                type="date"
                value={effectiveDate}
                onChange={(e) => setEffectiveDate(e.target.value)}
              />
              <p className="text-sm text-gray-500">
                Setting a past date will trigger recalculation of all historical closing balances from this date forward.
              </p>
            </div>

            <Button 
              type="submit" 
              disabled={createOpeningBalanceMutation.isPending}
              className="w-full md:w-auto"
            >
              <Save className="w-4 h-4 mr-2" />
              {createOpeningBalanceMutation.isPending ? "Saving..." : "Save Opening Balance"}
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* Bulk Upload Section */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center space-x-2">
            <span>Bulk Upload Opening Balances</span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-2 md:col-span-2">
                <Label htmlFor="bulkCsv">CSV (BRANCH, AMOUNT)</Label>
                <Input
                  id="bulkCsv"
                  type="file"
                  accept=".csv,text/csv"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const text = await file.text();
                    setBulkCsv(text);
                  }}
                />
                {!!bulkCsv && (
                  <p className="text-xs text-gray-500">Loaded {bulkCsv.split('\n').filter(Boolean).length} line(s)</p>
                )}
              </div>
              <div className="space-y-2">
                <Label htmlFor="bulkEffectiveDate">Effective Date</Label>
                <Input
                  id="bulkEffectiveDate"
                  type="date"
                  value={bulkEffectiveDate}
                  onChange={(e) => setBulkEffectiveDate(e.target.value)}
                />
              </div>
            </div>
            <div>
              <Button
                onClick={() => {
                  if (!bulkCsv || !bulkEffectiveDate) {
                    toast({ title: "Validation Error", description: "Provide CSV and effective date.", variant: "destructive" });
                    return;
                  }
                  const rows: { branchName: string; amount: number }[] = [];
                  for (const raw of bulkCsv.split('\n')) {
                    const line = raw.trim();
                    if (!line) continue;
                    const [branch, amountStr] = line.split(',');
                    if (!branch || amountStr == null) continue;
                    const amt = parseFloat(amountStr.replace(/,/g, '').trim());
                    if (isNaN(amt)) continue;
                    rows.push({ branchName: branch.trim(), amount: amt });
                  }
                  if (rows.length === 0) {
                    toast({ title: "CSV Empty", description: "No valid rows found.", variant: "destructive" });
                    return;
                  }
                  bulkUploadMutation.mutate({ effectiveDate: bulkEffectiveDate, rows });
                }}
                disabled={bulkUploadMutation.isPending}
              >
                {bulkUploadMutation.isPending ? 'Uploading…' : 'Upload CSV'}
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Mapping Mismatch Scanner */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center justify-between">
            <span>Branch Mapping Integrity</span>
            <div className="space-x-2">
              <Button variant="outline" onClick={() => refetchMismatches()}>Rescan</Button>
              <Button onClick={() => fixMismatchesMutation.mutate()} disabled={fixMismatchesMutation.isPending}>
                {fixMismatchesMutation.isPending ? 'Fixing…' : 'Fix Mismatches'}
              </Button>
            </div>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="text-sm text-gray-600 mb-3">Compares `opening_balances` with official branch → entityUnit mapping.</div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <h4 className="font-semibold mb-2">Mismatches</h4>
              <div className="text-sm">
                {mismatchScan?.mismatches?.length ? (
                  mismatchScan.mismatches.map((m: any) => (
                    <div key={m.branchName} className="border rounded p-2 mb-2">
                      <div className="font-medium">{m.branchName}</div>
                      <div>Official: {m.officialEntityUnit}</div>
                      <div>Rows with wrong unit: {m.count}</div>
                    </div>
                  ))
                ) : (
                  <div className="text-gray-500">No mismatches detected</div>
                )}
              </div>
            </div>
            <div>
              <h4 className="font-semibold mb-2">Duplicates (official unit)</h4>
              <div className="text-sm">
                {mismatchScan?.duplicates?.length ? (
                  mismatchScan.duplicates.map((d: any) => (
                    <div key={d.branchName} className="border rounded p-2 mb-2">
                      <div className="font-medium">{d.branchName}</div>
                      <div>Official: {d.officialEntityUnit}</div>
                      <div>Keeping ID: {d.keepId}</div>
                      <div>Deleting: {d.deleteIds.length} rows</div>
                    </div>
                  ))
                ) : (
                  <div className="text-gray-500">No duplicates detected</div>
                )}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Current Opening Balances Table */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center space-x-2">
            <History className="w-5 h-5" />
            <span>Current Opening Balances</span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {isLoadingBalances ? (
            <div className="animate-pulse space-y-4">
              {[...Array(5)].map((_, i) => (
                <div key={i} className="h-12 bg-gray-200 rounded"></div>
              ))}
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Branch</TableHead>
                  <TableHead>Entity Unit</TableHead>
                  <TableHead>Amount</TableHead>
                  <TableHead>Effective Date</TableHead>
                  <TableHead>Created</TableHead>
                  <TableHead>Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visibleOpeningBalances?.map((entry) => (
                  <TableRow key={entry.id}>
                    <TableCell className="font-medium">{entry.branchName}</TableCell>
                    <TableCell>{entry.entityUnit}</TableCell>
                    <TableCell>{formatAmount(entry.amount)}</TableCell>
                    <TableCell>{formatDate(entry.effectiveDate)}</TableCell>
                    <TableCell>{formatDate(entry.createdAt)}</TableCell>
                    <TableCell>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleRecalculate(entry.branchName, entry.entityUnit, entry.effectiveDate)}
                        disabled={isRecalculating || recalculateHistoricalMutation.isPending}
                      >
                        <RefreshCw className="w-4 h-4 mr-1" />
                        {isRecalculating ? "Recalculating..." : "Recalculate"}
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
                {(!openingBalances || openingBalances.length === 0) && (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center text-gray-500 py-8">
                      No opening balances configured yet
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* Information Card */}
      <Card>
        <CardHeader>
          <CardTitle>How It Works</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="text-sm text-gray-600">
            <p><strong>Opening Balance:</strong> The starting cash position for each branch at the beginning of a period.</p>
            <p><strong>Closing Balance Formula:</strong> Opening Balance - Disbursements - Transactional Expenses + Collections</p>
            <p><strong>Historical Recalculation:</strong> When you change an opening balance for a past date, all subsequent closing balances are automatically recalculated using the new opening balance.</p>
          </div>
        </CardContent>
      </Card>

      {/* Calculated Opening Balance Display */}
      {selectedBranch && (
        <Card>
          <CardHeader>
            <CardTitle>Calculated Opening Balance for {selectedBranch}</CardTitle>
          </CardHeader>
          <CardContent>
            {isLoadingDynamicBalance ? (
              <div className="animate-pulse h-8 bg-gray-200 rounded w-1/2"></div>
            ) : (
              <p className="text-2xl font-bold">{formatAmount(dynamicOpeningBalance?.dynamicOpeningBalance || 0)}</p>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}