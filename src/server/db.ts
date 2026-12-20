/**
 * Server-only Postgres client. When DATABASE_URL is set the app stores profiles and events in
 * Postgres through Drizzle; when it is not set the POC falls back to an in-process store that is
 * mirrored into chunked cookies so a serverless deploy still works with zero configuration.
 */
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres'
import { Pool } from 'pg'
import * as schema from '~/lib/db/schema'

type DbBundle = { db: NodePgDatabase<typeof schema>; pool: Pool }

const g = globalThis as unknown as { __flowcareDb?: DbBundle | null }

export function hasDatabase(): boolean {
  return Boolean(process.env.DATABASE_URL)
}

export function getDb(): NodePgDatabase<typeof schema> | null {
  const url = process.env.DATABASE_URL
  if (!url) return null
  if (!g.__flowcareDb) {
    const pool = new Pool({ connectionString: url, max: 3, idleTimeoutMillis: 10_000 })
    g.__flowcareDb = { db: drizzle(pool, { schema }), pool }
  }
  return g.__flowcareDb.db
}

export function dbKind(): 'postgres' | 'memory' {
  return hasDatabase() ? 'postgres' : 'memory'
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
