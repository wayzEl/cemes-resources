import { useQuery } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { Skeleton } from '../ui/skeleton';
import { TrendingUp, Building2, Users, Banknote } from 'lucide-react';
import { useBranch } from '@/lib/branch-context';

interface InterestProjectionData {
  summary: {
    totalProjectedInterest: number;
    totalBranches: number;
    totalROs: number;
    averageInterestPerBranch: number;
    month: string;
  };
  branchProjections: Array<{
    branchName: string;
    totalInterest: number;
    roCount: number;
    entityUnit: number;
  }>;
  roPerformance: Array<{
    ro: string;
    totalInterest: number;
    branchCount: number;
  }>;
}

function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('en-KE', {
    style: 'currency',
    currency: 'KES',
    minimumFractionDigits: 0,
  }).format(amount);
}

export function InterestProjectionWidget() {
  const { selectedBranch } = useBranch();
  
  const { data, isLoading, error } = useQuery<InterestProjectionData>({
    queryKey: ['interest-projection', selectedBranch?.name],
    queryFn: async () => {
      const response = await fetch('/api/cemes/interest-projection');
      if (!response.ok) {
        throw new Error('Failed to fetch interest projections');
      }
      const fullData = await response.json();
      
      // Filter data by selected branch if one is selected
      if (selectedBranch) {
        const branchProjections = fullData.branchProjections.filter(
          (branch: any) => branch.branchName.toLowerCase() === selectedBranch.name.toLowerCase()
        );
        
        const roPerformance = fullData.rawProjections
          ? fullData.rawProjections
              .filter((projection: any) => projection.branchName.toLowerCase() === selectedBranch.name.toLowerCase())
              .reduce((acc: any, projection: any) => {
                if (!acc[projection.ro]) {
                  acc[projection.ro] = {
                    ro: projection.ro,
                    totalInterest: 0,
                    branchCount: 1
                  };
                }
                acc[projection.ro].totalInterest += projection.interestToPay;
                return acc;
              }, {})
          : [];
          
        const roPerformanceArray = Object.values(roPerformance).sort((a: any, b: any) => b.totalInterest - a.totalInterest);
        
        const branchTotal = branchProjections.reduce((sum: number, branch: any) => sum + branch.totalInterest, 0);
        const roCount = roPerformanceArray.length;
        
        return {
          summary: {
            totalProjectedInterest: branchTotal,
            totalBranches: branchProjections.length,
            totalROs: roCount,
            averageInterestPerBranch: branchTotal,
            month: fullData.summary.month
          },
          branchProjections,
          roPerformance: roPerformanceArray,
          rawProjections: fullData.rawProjections?.filter((p: any) => p.branchName.toLowerCase() === selectedBranch.name.toLowerCase()) || []
        };
      }
      
      return fullData;
    },
    refetchInterval: 5 * 60 * 1000, // Refresh every 5 minutes
  });

  if (isLoading) {
    return (
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {[1, 2, 3, 4].map((i) => (
          <Card key={i}>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <Skeleton className="h-4 w-[100px]" />
              <Skeleton className="h-4 w-4" />
            </CardHeader>
            <CardContent>
              <Skeleton className="h-8 w-[120px]" />
              <Skeleton className="h-3 w-[80px] mt-2" />
            </CardContent>
          </Card>
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <Card>
        <CardContent className="p-6">
          <div className="text-center text-red-500">
            Failed to load interest projections
          </div>
        </CardContent>
      </Card>
    );
  }

  if (!data) return null;

  return (
    <div className="space-y-6">
      {/* Summary Cards */}
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              {selectedBranch ? `${selectedBranch.name} Interest Projection` : 'Total Projected Interest'}
            </CardTitle>
            <Banknote className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-green-600">
              {formatCurrency(data.summary.totalProjectedInterest)}
            </div>
            <p className="text-xs text-muted-foreground">
              For {data.summary.month} {selectedBranch ? `- ${selectedBranch.name} branch` : '- All branches'}
            </p>
          </CardContent>
        </Card>



        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Relationship Officers
            </CardTitle>
            <Users className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {data.summary.totalROs}
            </div>
            <p className="text-xs text-muted-foreground">
              Managing portfolios
            </p>
          </CardContent>
        </Card>


      </div>



      {/* Top ROs */}
      <Card>
        <CardHeader>
          <CardTitle>Top Performing Relationship Officers</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-3">
            {data.roPerformance.slice(0, 6).map((ro, index) => (
              <div key={ro.ro} className="flex items-center justify-between p-2 hover:bg-gray-50 rounded">
                <div className="flex items-center space-x-3">
                  <div className="flex h-6 w-6 items-center justify-center rounded-full bg-green-100 text-xs font-semibold">
                    {index + 1}
                  </div>
                  <div>
                    <p className="font-medium text-sm">{ro.ro}</p>
                    <p className="text-xs text-muted-foreground">
                      {ro.branchCount} branch{ro.branchCount !== 1 ? 'es' : ''}
                    </p>
                  </div>
                </div>
                <div className="text-right">
                  <p className="font-semibold text-sm text-green-600">
                    {formatCurrency(ro.totalInterest)}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
