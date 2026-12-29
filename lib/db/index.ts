import { getCloudflareContext } from '@opennextjs/cloudflare'
import { cache } from 'react'
import { drizzle } from 'drizzle-orm/node-postgres'
import { Pool } from 'pg'
import * as schema from './schema'

type CloudflareDatabaseEnv = {
  HYPERDRIVE?: {
    connectionString: string
  }
}

/**
 * Create a request-scoped Drizzle client.
 *
 * Cloudflare uses Hyperdrive for pooled connections to Neon. Vercel and local
 * development continue to use DATABASE_URL, so the existing deployment remains
 * compatible while the Cloudflare version is tested separately.
 */
export const getDb = cache(() => {
  let connectionString = process.env.DATABASE_URL

  try {
    const { env } = getCloudflareContext()
    const hyperdrive = (env as unknown as CloudflareDatabaseEnv).HYPERDRIVE
    if (hyperdrive?.connectionString) {
      connectionString = hyperdrive.connectionString
    }
  } catch {
    // Outside an OpenNext Cloudflare request, use DATABASE_URL.
  }

  if (!connectionString) {
    throw new Error('Database connection is not configured. Set HYPERDRIVE or DATABASE_URL.')
  }

  const pool = new Pool({
    connectionString,
    max: 1,
    maxUses: 1,
  })

  return drizzle({ client: pool, schema })
})
