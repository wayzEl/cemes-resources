import type { EventContext } from "@cloudflare/workers-types";

interface FranchiseLoan {
  id: number;
  borrowerName: string;
  loanBalance: number;
  repaidAmount: number;
  interestRate: number;
  borrowDate: string;
  branch: string;
  expectedClearDate: string;
  status: string;
}

export async function onRequestGet({ request }: EventContext<any, any, any>): Promise<Response> {
  try {
    const url = new URL(request.url);
    const branchName = url.searchParams.get('branch');
    const startDate = url.searchParams.get('startDate') || "2025-06-01";
    const endDate = url.searchParams.get('endDate') || "2025-12-31";
    
    const branchMapping: { [key: string]: string } = {
      "52": "KAKAMEGA",
      "72": "KISII", 
      "53": "MALABA",
      "51": "KWALE"
    };
    
    let branches = branchName && branchMapping[branchName] ? [branchMapping[branchName]] : Object.values(branchMapping);
    
    const allLoans: FranchiseLoan[] = [];
    
    for (const branch of branches) {
      try {
        const response = await fetch(`https://api.cemesportal.com/api/Franchise/FranchiseLoans?BranchName=${branch}&startDate=${startDate}&endDate=${endDate}`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Accept': 'application/json'
          },
          body: '{}'
        });
        
        if (response.ok) {
          const branchLoans = await response.json();
          if (Array.isArray(branchLoans)) {
            allLoans.push(...branchLoans);
          }
        }
      } catch (error) {
        console.error(`Failed to fetch loans for branch ${branch}:`, error);
      }
    }
    
    return new Response(JSON.stringify(allLoans), {
      headers: { "Content-Type": "application/json" },
    });
  } catch (error) {
    console.error('Franchise loans error:', error);
    return new Response(JSON.stringify({ message: "Failed to fetch franchise loans data" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}
