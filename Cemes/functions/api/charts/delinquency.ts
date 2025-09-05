import type { EventContext } from "@cloudflare/workers-types";
import { D1Storage } from "../../_shared/storage";

export async function onRequestGet({ request, env }: EventContext<any, any, any>): Promise<Response> {
  try {
    const storage = new D1Storage(env.DB);
    const url = new URL(request.url);
    const branchName = url.searchParams.get('branch') || undefined;
    // @ts-ignore
    const loans = await storage.getAllLoans(branchName);
    const delinquencyData = loans.reduce((acc, loan) => {
      const month = new Date(loan.dueDate).toLocaleString('default', { month: 'short' });
      if (!acc[month]) {
        acc[month] = { total: 0, delinquent: 0 };
      }
      acc[month].total++;
      if (new Date(loan.dueDate) < new Date() && loan.status !== 'paid') {
        acc[month].delinquent++;
      }
      return acc;
    }, {} as Record<string, { total: number, delinquent: number }>);

    const data = Object.entries(delinquencyData).map(([month, { total, delinquent }]) => ({
      month,
      rate: total > 0 ? (delinquent / total) * 100 : 0,
    }));

    return new Response(JSON.stringify(data), {
      headers: { "Content-Type": "application/json" },
    });
  } catch (error) {
    return new Response(JSON.stringify({ message: "Failed to fetch delinquency data" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}
