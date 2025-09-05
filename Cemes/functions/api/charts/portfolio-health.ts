import type { EventContext } from "@cloudflare/workers-types";
import { D1Storage } from "../../_shared/storage";

export async function onRequestGet({ request, env }: EventContext<any, any, any>): Promise<Response> {
  try {
    const storage = new D1Storage(env.DB);
    const url = new URL(request.url);
    const branchName = url.searchParams.get('branch') || undefined;
    // @ts-ignore
    const loans = await storage.getAllLoans(branchName);
    const portfolioHealth = loans.reduce((acc, loan) => {
      const today = new Date();
      const dueDate = new Date(loan.dueDate);
      const diffDays = Math.ceil((today.getTime() - dueDate.getTime()) / (1000 * 3600 * 24));

      let ageGroup = 'current';
      if (diffDays > 0 && diffDays <= 30) {
        ageGroup = '0-30 days';
      } else if (diffDays > 30 && diffDays <= 60) {
        ageGroup = '31-60 days';
      } else if (diffDays > 60 && diffDays <= 90) {
        ageGroup = '61-90 days';
      } else if (diffDays > 90) {
        ageGroup = '90+ days';
      }

      if (!acc[ageGroup]) {
        acc[ageGroup] = { current: 0, par: 0 };
      }

      const outstandingBalance = parseFloat(loan.loanAmount) - parseFloat(loan.repaidAmount);
      if (loan.status === 'active') {
        if (ageGroup === 'current') {
          acc[ageGroup].current += outstandingBalance;
        } else {
          acc[ageGroup].par += outstandingBalance;
        }
      }
      
      return acc;
    }, {} as Record<string, { current: number, par: number }>);

    const data = Object.entries(portfolioHealth).map(([ageGroup, { current, par }]) => ({
      ageGroup,
      current,
      par,
    }));

    return new Response(JSON.stringify(data), {
      headers: { "Content-Type": "application/json" },
    });
  } catch (error) {
    return new Response(JSON.stringify({ message: "Failed to fetch portfolio health data" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}
