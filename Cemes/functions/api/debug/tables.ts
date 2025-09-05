import type { EventContext } from "@cloudflare/workers-types";
import { corsMiddleware } from "../../_shared/middleware";
import { PostgresStorage } from "../../_shared/storage";

async function handler({ request, env }: EventContext<any, any, any>): Promise<Response> {
  try {
    const storage = new PostgresStorage(env);
    
    // List all tables
    const tables = await (storage as any).sql(`
      SELECT table_name 
      FROM information_schema.tables 
      WHERE table_schema = 'public'
      ORDER BY table_name
    `);

    // Check if cash_flow_snapshots exists
    const snapshotsExists = tables.some((t: any) => t.table_name === 'cash_flow_snapshots');

    return new Response(JSON.stringify({
      tables: tables.map((t: any) => t.table_name),
      snapshotsExists,
      message: snapshotsExists ? "cash_flow_snapshots table exists" : "cash_flow_snapshots table MISSING"
    }, null, 2), {
      headers: { 
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Credentials": "true"
      },
    });
  } catch (error) {
    console.error("Debug tables error:", error);
    return new Response(JSON.stringify({ 
      error: "Failed to fetch tables",
      message: error.message 
    }), {
      status: 500,
      headers: { 
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Credentials": "true"
      },
    });
  }
}

export const onRequestGet = (context: EventContext<any, any, any>) => {
  return corsMiddleware(handler)(context);
};

export const onRequestOptions = () => {
  return new Response(null, {
    status: 200,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Cookie",
      "Access-Control-Allow-Credentials": "true"
    }
  });
};

// Create missing table
async function createHandler({ request, env }: EventContext<any, any, any>): Promise<Response> {
  try {
    const storage = new PostgresStorage(env);
    
    await (storage as any).sql(`
      CREATE TABLE IF NOT EXISTS cash_flow_snapshots (
        id SERIAL PRIMARY KEY,
        branch_name VARCHAR(100) NOT NULL,
        entity_unit INTEGER NOT NULL,
        date DATE NOT NULL,
        opening_balance DECIMAL(15,2) DEFAULT 0,
        closing_balance DECIMAL(15,2) DEFAULT 0,
        net_cash_flow DECIMAL(15,2) DEFAULT 0,
        meta JSONB DEFAULT '{}',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(branch_name, entity_unit, date)
      )
    `);

    return new Response(JSON.stringify({
      success: true,
      message: "cash_flow_snapshots table created successfully"
    }), {
      headers: { 
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Credentials": "true"
      },
    });
  } catch (error) {
    console.error("Create table error:", error);
    return new Response(JSON.stringify({ 
      error: "Failed to create table",
      message: error.message 
    }), {
      status: 500,
      headers: { 
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Credentials": "true"
      },
    });
  }
}

export const onRequestPost = (context: EventContext<any, any, any>) => {
  return corsMiddleware(createHandler)(context);
};

















