import type { EventContext } from "@cloudflare/workers-types";
import { D1Storage, PostgresStorage } from "../../_shared/storage";
import { corsMiddleware } from "../../_shared/middleware";

async function handler({ request, env }: EventContext<any, any, any>): Promise<Response> {
  try {
    // Use PostgresStorage for production (Neon database)
    const storage = new PostgresStorage(env);
    const url = new URL(request.url);
    const branchName = url.searchParams.get('branch') || null;
    const entityUnitParam = url.searchParams.get('entityUnit');
    const entityUnit = entityUnitParam ? parseInt(entityUnitParam, 10) : null;
    const limit = url.searchParams.get('limit') ? parseInt(url.searchParams.get('limit')!, 10) : 50;
    
    // Use current date for live transactions
    const today = new Date();
    const endDate = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 23, 59, 59);
    const startDate = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1); // Show transactions from last 2 days
    
    // @ts-ignore
    const [collectionsData, disbursementsData] = await Promise.all([
      storage.getCollections(startDate, endDate, branchName || undefined),
      storage.getDisbursements(startDate, endDate, branchName || undefined)
    ]);

    const filteredCollections = entityUnit 
      ? collectionsData.filter(t => t.entityUnit === entityUnit) 
      : collectionsData;
    const filteredDisbursements = entityUnit 
      ? disbursementsData.filter(t => t.entityUnit === entityUnit) 
      : disbursementsData;

    const transactions = [
      ...filteredCollections.map(c => ({
        id: `collection-${c.id}`,
        type: 'collection' as const,
        amount: parseFloat(c.transAmount?.toString() || '0'),
        time: c.transTime,
        branchName: c.branchName,
        entityUnit: c.entityUnit,
        ro: c.ro || 'Unknown',
        loanId: c.loanId,
        details: `Collection via ${c.ro || 'RO'}`,
        reference: c.apiSyncId || `C-${c.id}`
      })),
      ...filteredDisbursements.map(d => ({
        id: `disbursement-${d.id}`,
        type: 'disbursement' as const,
        amount: parseFloat(d.disbursedAmount?.toString() || d.transAmount?.toString() || '0'),
        time: d.transTime,
        branchName: d.branchName,
        entityUnit: d.entityUnit,
        ro: d.ro || 'Unknown',
        loanId: d.loanId,
        details: `Loan disbursement via ${d.ro || 'RO'}`,
        reference: d.apiSyncId || `D-${d.id}`
      }))
    ];

    const sortedTransactions = transactions
      .sort((a, b) => new Date(b.time).getTime() - new Date(a.time).getTime())
      .slice(0, limit);

    const data = {
      transactions: sortedTransactions,
      total: transactions.length,
      date: today.toISOString().split('T')[0]
    };

    return new Response(JSON.stringify(data), {
      headers: { "Content-Type": "application/json" },
    });

  } catch (error) {
    console.error("Live transactions error:", error);
    return new Response(JSON.stringify({ message: "Failed to fetch live transactions" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}

export const onRequestGet = (context: EventContext<any, any, any>) => {
  return corsMiddleware(handler)(context);
};