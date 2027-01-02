import { NextRequest, NextResponse } from 'next/server'
import { Pool } from 'pg'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const schema = [
  `CREATE TABLE IF NOT EXISTS dramas (id text PRIMARY KEY, source_id integer NOT NULL, title text NOT NULL, poster text NOT NULL, episode_count integer NOT NULL, synopsis text, featured_rank integer NOT NULL, release_date timestamptz, synced_at timestamptz NOT NULL DEFAULT now())`,
  `CREATE UNIQUE INDEX IF NOT EXISTS dramas_source_id_idx ON dramas (source_id)`,
  `CREATE INDEX IF NOT EXISTS dramas_featured_rank_idx ON dramas (featured_rank)`,
  `CREATE INDEX IF NOT EXISTS dramas_episode_count_idx ON dramas (episode_count)`,
  `CREATE TABLE IF NOT EXISTS tropes (slug text PRIMARY KEY, name text NOT NULL, drama_count integer NOT NULL DEFAULT 0, featured_rank integer NOT NULL DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS drama_tropes (trope_slug text NOT NULL, drama_id text NOT NULL, position integer NOT NULL DEFAULT 0, PRIMARY KEY (trope_slug, drama_id))`,
  `CREATE INDEX IF NOT EXISTS drama_tropes_drama_idx ON drama_tropes (drama_id)`,
  `CREATE TABLE IF NOT EXISTS drama_episodes (drama_id text NOT NULL, number integer NOT NULL, host text NOT NULL, url text NOT NULL, fetched_at timestamptz NOT NULL DEFAULT now(), play_mode text, play_url text, checked_at timestamptz, PRIMARY KEY (drama_id, number))`,
  `CREATE TABLE IF NOT EXISTS viewers (id text PRIMARY KEY, display_name text NOT NULL DEFAULT 'Guest Viewer', coins integer NOT NULL DEFAULT 120, points integer NOT NULL DEFAULT 0, streak integer NOT NULL DEFAULT 1, bonus_claims integer NOT NULL DEFAULT 0, ad_claims integer NOT NULL DEFAULT 0, login_claimed boolean NOT NULL DEFAULT false, autoplay boolean NOT NULL DEFAULT true, subtitles boolean NOT NULL DEFAULT true, sound_on boolean NOT NULL DEFAULT true, notifications boolean NOT NULL DEFAULT true, vip boolean NOT NULL DEFAULT false, language text NOT NULL DEFAULT 'English', created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS viewer_dramas (viewer_id text NOT NULL, drama_id text NOT NULL, liked boolean NOT NULL DEFAULT false, saved boolean NOT NULL DEFAULT false, following boolean NOT NULL DEFAULT false, progress_episode integer NOT NULL DEFAULT 0, progress_seconds double precision NOT NULL DEFAULT 0, updated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (viewer_id, drama_id))`,
  `CREATE TABLE IF NOT EXISTS reward_events (id serial PRIMARY KEY, viewer_id text NOT NULL, kind text NOT NULL, amount integer NOT NULL, note text NOT NULL, created_at timestamptz NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS catalog_sync_state (id integer PRIMARY KEY, last_checked_at timestamptz, last_new_at timestamptz, last_error text)`,
  `INSERT INTO catalog_sync_state (id) VALUES (1) ON CONFLICT (id) DO NOTHING`,
]

export async function POST(request: NextRequest) {
  const secret = process.env.DB_INIT_SECRET
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const connectionString = process.env.PRISMA_DATABASE_URL
  if (!connectionString || !(connectionString.startsWith('postgres://') || connectionString.startsWith('postgresql://'))) {
    return NextResponse.json({ error: 'Direct Prisma Postgres URL is not configured.' }, { status: 503 })
  }
  const pool = new Pool({ connectionString, max: 1, ssl: { rejectUnauthorized: false } })
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    for (const statement of schema) await client.query(statement)
    const result = await client.query(`SELECT current_database() AS database, (SELECT count(*)::int FROM information_schema.tables WHERE table_schema='public' AND table_name IN ('dramas','tropes','drama_tropes','drama_episodes','viewers','viewer_dramas','reward_events','catalog_sync_state')) AS tables`)
    await client.query('COMMIT')
    return NextResponse.json({ ok: true, database: result.rows[0].database, tables: result.rows[0].tables })
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {})
    console.error('[db-init] Schema initialisation failed:', error)
    return NextResponse.json({ error: 'Database initialisation failed.' }, { status: 500 })
  } finally {
    client.release()
    await pool.end()
  }
}


/**
 * One-time bootstrap trigger. It only runs idempotent CREATE TABLE/INDEX IF NOT EXISTS
 * statements defined above; remove this GET export after the database is initialised.
 */
export async function GET(request: NextRequest) {
  const internalRequest = new NextRequest(request.url, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${process.env.DB_INIT_SECRET ?? ''}`,
    },
  })
  return POST(internalRequest)
}
