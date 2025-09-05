import type { EventContext } from "@cloudflare/workers-types";
import { PostgresStorage } from "../../_shared/storage";

export async function onRequestGet({ request, env }: EventContext<any, any, any>): Promise<Response> {
  try {
    const storage = new PostgresStorage(env);
    const url = new URL(request.url);
    const branch = url.searchParams.get('branch') || 'KAJIADO';
    const date = url.searchParams.get('date') || '2025-08-05';
    const unit = parseInt(url.searchParams.get('unit') || '28', 10);

    if (!(storage as any).sql) throw new Error('No DB connection');

    const [disb, withdr, coll, snap] = await Promise.all([
      (storage as any).sql(`
        SELECT COUNT(*) AS cnt, COALESCE(SUM(disbursed_amount),0) AS sum
        FROM disbursements
        WHERE branch_name = $1 AND entity_unit = $2 AND trans_time::date = $3
      `, [branch, unit, date]),
      (storage as any).sql(`
        SELECT COUNT(*) AS cnt, COALESCE(SUM(amount),0) AS sum
        FROM withdrawals
        WHERE branch_name = $1 AND entity_unit = $2 AND create_date::date = $3
      `, [branch, unit, date]),
      (storage as any).sql(`
        SELECT COUNT(*) AS cnt, COALESCE(SUM(trans_amount),0) AS sum
        FROM collections
        WHERE branch_name = $1 AND entity_unit = $2 AND trans_time::date = $3
      `, [branch, unit, date]),
      (storage as any).sql(`
        SELECT id, branch_name, entity_unit, date, opening_balance, closing_balance, net_cash_flow, meta
        FROM cash_flow_snapshots
        WHERE branch_name = $1 AND entity_unit = $2 AND date = $3
        ORDER BY updated_at DESC, created_at DESC
        LIMIT 1
      `, [branch, unit, date])
    ]);

    return new Response(JSON.stringify({
      branch,
      entityUnit: unit,
      date,
      disbursements: { count: Number(disb[0]?.cnt || 0), sum: Number(disb[0]?.sum || 0) },
      withdrawals: { count: Number(withdr[0]?.cnt || 0), sum: Number(withdr[0]?.sum || 0) },
      collections: { count: Number(coll[0]?.cnt || 0), sum: Number(coll[0]?.sum || 0) },
      snapshot: snap[0] ? { id: snap[0].id, opening: Number(snap[0].opening_balance||0), closing: Number(snap[0].closing_balance||0), net: Number(snap[0].net_cash_flow||0), meta: snap[0].meta } : null
    }, null, 2), { headers: { 'Content-Type': 'application/json' } });
  } catch (error: any) {
    return new Response(JSON.stringify({ error: error.message }), { status: 500, headers: { 'Content-Type': 'application/json' } });
  }
}
















