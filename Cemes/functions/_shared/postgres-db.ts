import { drizzle } from 'drizzle-orm/neon-http';
import { neon } from '@neondatabase/serverless';

export function getPostgresDb(env: any) {
  // In Cloudflare Pages, environment variables come through context.env
  // In local development, it might be DATABASE_URL
  const NEON_CONNECTION_STRING = env.POSTGRES_URL || env.DATABASE_URL as string;
  
  if (!NEON_CONNECTION_STRING) {
    console.warn("POSTGRES_URL or DATABASE_URL environment variable is not set. PostgresStorage will not work properly.");
    // Return a mock object to prevent errors
    return {
      execute: () => Promise.resolve({ rows: [] })
    } as any;
  }
  
  const sql = neon(NEON_CONNECTION_STRING);
  // Don't pass schema since we'll use raw SQL for now
  return drizzle(sql);
}

export type PostgresDB = ReturnType<typeof getPostgresDb>;
