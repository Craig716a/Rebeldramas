#!/usr/bin/env node
/**
 * Copies the Rebel Dramas database between two Postgres servers.
 *
 * Source: SOURCE_DATABASE_URL (read-only use; the database being retired).
 * Target: TARGET_DATABASE_URL, or the app's active database
 *         (PRISMA_DATABASE_URL then DATABASE_URL).
 *
 * The schema is created from the definitions below, which mirror lib/db/schema.ts
 * plus the catalog_sync_state table created at runtime by lib/catalog-sync.ts.
 * The source schema is introspected first so an unexpected column or table stops
 * the run instead of silently dropping data.
 *
 * Usage:
 *   SOURCE_DATABASE_URL=postgres://... TARGET_DATABASE_URL=postgres://... \\
 *     node scripts/migrate-database.mjs
 *   DATABASE_URL=postgres://... node scripts/migrate-database.mjs --schema-only
 */
import fs from 'node:fs'
import path from 'node:path'
import { Client } from 'pg'

function loadEnv() {
  const envPath = path.join(process.cwd(), '.env.development.local')
  if (!fs.existsSync(envPath)) return
  for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
    const match = /^\s*([\w.-]+)\s*=\s*(.*)\s*$/.exec(line)
    if (!match) continue
    let value = match[2].trim()
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1)
    }
    process.env[match[1]] ??= value
  }
}

loadEnv()

const SOURCE_URL = process.env.SOURCE_DATABASE_URL
const TARGET_URL =
  process.env.TARGET_DATABASE_URL ?? process.env.PRISMA_DATABASE_URL ?? process.env.DATABASE_URL

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS dramas (
  id text PRIMARY KEY,
  source_id integer NOT NULL,
  title text NOT NULL,
  poster text NOT NULL,
  episode_count integer NOT NULL,
  synopsis text,
  featured_rank integer NOT NULL,
  release_date timestamptz,
  synced_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS dramas_source_id_idx ON dramas (source_id);
CREATE INDEX IF NOT EXISTS dramas_featured_rank_idx ON dramas (featured_rank);
CREATE INDEX IF NOT EXISTS dramas_episode_count_idx ON dramas (episode_count);

CREATE TABLE IF NOT EXISTS tropes (
  slug text PRIMARY KEY,
  name text NOT NULL,
  drama_count integer NOT NULL DEFAULT 0,
  featured_rank integer NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS drama_tropes (
  trope_slug text NOT NULL,
  drama_id text NOT NULL,
  position integer NOT NULL DEFAULT 0,
  PRIMARY KEY (trope_slug, drama_id)
);
CREATE INDEX IF NOT EXISTS drama_tropes_drama_idx ON drama_tropes (drama_id);

CREATE TABLE IF NOT EXISTS drama_episodes (
  drama_id text NOT NULL,
  number integer NOT NULL,
  host text NOT NULL,
  url text NOT NULL,
  fetched_at timestamptz NOT NULL DEFAULT now(),
  play_mode text,
  play_url text,
  checked_at timestamptz,
  PRIMARY KEY (drama_id, number)
);

CREATE TABLE IF NOT EXISTS viewers (
  id text PRIMARY KEY,
  display_name text NOT NULL DEFAULT 'Guest Viewer',
  coins integer NOT NULL DEFAULT 120,
  points integer NOT NULL DEFAULT 0,
  streak integer NOT NULL DEFAULT 1,
  bonus_claims integer NOT NULL DEFAULT 0,
  ad_claims integer NOT NULL DEFAULT 0,
  login_claimed boolean NOT NULL DEFAULT false,
  autoplay boolean NOT NULL DEFAULT true,
  subtitles boolean NOT NULL DEFAULT true,
  sound_on boolean NOT NULL DEFAULT true,
  notifications boolean NOT NULL DEFAULT true,
  vip boolean NOT NULL DEFAULT false,
  language text NOT NULL DEFAULT 'English',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS viewer_dramas (
  viewer_id text NOT NULL,
  drama_id text NOT NULL,
  liked boolean NOT NULL DEFAULT false,
  saved boolean NOT NULL DEFAULT false,
  following boolean NOT NULL DEFAULT false,
  progress_episode integer NOT NULL DEFAULT 0,
  progress_seconds double precision NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (viewer_id, drama_id)
);

CREATE TABLE IF NOT EXISTS reward_events (
  id serial PRIMARY KEY,
  viewer_id text NOT NULL,
  kind text NOT NULL,
  amount integer NOT NULL,
  note text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS catalog_sync_state (
  id integer PRIMARY KEY,
  last_checked_at timestamptz,
  last_new_at timestamptz,
  last_error text
);
`

// Parent rows first so the copy order stays readable; there are no foreign keys,
// so any order works.
const TABLES = [
  {
    name: 'dramas',
    columns: [
      'id',
      'source_id',
      'title',
      'poster',
      'episode_count',
      'synopsis',
      'featured_rank',
      'release_date',
      'synced_at',
    ],
  },
  { name: 'tropes', columns: ['slug', 'name', 'drama_count', 'featured_rank'] },
  { name: 'drama_tropes', columns: ['trope_slug', 'drama_id', 'position'] },
  {
    name: 'drama_episodes',
    columns: [
      'drama_id',
      'number',
      'host',
      'url',
      'fetched_at',
      'play_mode',
      'play_url',
      'checked_at',
    ],
  },
  {
    name: 'viewers',
    columns: [
      'id',
      'display_name',
      'coins',
      'points',
      'streak',
      'bonus_claims',
      'ad_claims',
      'login_claimed',
      'autoplay',
      'subtitles',
      'sound_on',
      'notifications',
      'vip',
      'language',
      'created_at',
      'updated_at',
    ],
  },
  {
    name: 'viewer_dramas',
    columns: [
      'viewer_id',
      'drama_id',
      'liked',
      'saved',
      'following',
      'progress_episode',
      'progress_seconds',
      'updated_at',
    ],
  },
  {
    name: 'reward_events',
    columns: ['id', 'viewer_id', 'kind', 'amount', 'note', 'created_at'],
  },
  { name: 'catalog_sync_state', columns: ['id', 'last_checked_at', 'last_new_at', 'last_error'] },
]

function fail(message) {
  console.error(`\n✖ ${message}\n`)
  process.exit(1)
}

function assertConnectionString(name, value) {
  if (!value) fail(`${name} is not set.`)
  if (value.startsWith('prisma+postgres://')) {
    fail(
      `${name} is a Prisma Accelerate URL. Use the direct database connection string ` +
        `(postgres://...@db.prisma.io:5432/?sslmode=require) so the app's pg driver can connect.`,
    )
  }
  if (!/^postgres(ql)?:\/\//.test(value)) {
    fail(`${name} must be a postgres:// or postgresql:// connection string.`)
  }
}

async function tableColumns(client, tableName) {
  const { rows } = await client.query(
    `SELECT column_name FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = $1
      ORDER BY ordinal_position`,
    [tableName],
  )
  return rows.map((row) => row.column_name)
}

async function listTables(client) {
  const { rows } = await client.query(
    `SELECT table_name FROM information_schema.tables
      WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
      ORDER BY table_name`,
  )
  return rows.map((row) => row.table_name)
}

async function countRows(client, tableName) {
  const { rows } = await client.query(`SELECT count(*)::int AS count FROM "${tableName}"`)
  return rows[0].count
}

async function copyTable(source, target, table, columns) {
  const projection = columns.map((column) => `"${column}"`).join(', ')
  const cursorName = `migration_${table.name}`
  const fetchSize = 2000
  let copied = 0

  await source.query(
    `DECLARE "${cursorName}" NO SCROLL CURSOR FOR
      SELECT ${projection} FROM "${table.name}" ORDER BY ${projection}`,
  )

  try {
    while (true) {
      const { rows } = await source.query(`FETCH FORWARD ${fetchSize} FROM "${cursorName}"`)
      if (rows.length === 0) break

      const params = []
      const tuples = rows.map((row) => {
        const placeholders = columns.map((column) => {
          params.push(row[column])
          return `$${params.length}`
        })
        return `(${placeholders.join(', ')})`
      })
      await target.query(
        `INSERT INTO "${table.name}" (${projection}) VALUES ${tuples.join(', ')}`,
        params,
      )
      copied += rows.length
    }
  } finally {
    await source.query(`CLOSE "${cursorName}"`)
  }

  return copied
}

async function main() {
  const schemaOnly = process.argv.includes('--schema-only')
  if (!schemaOnly) assertConnectionString('SOURCE_DATABASE_URL', SOURCE_URL)
  assertConnectionString('TARGET_DATABASE_URL', TARGET_URL)
  if (!schemaOnly && SOURCE_URL === TARGET_URL) fail('Source and target connection strings are identical.')

  const source = schemaOnly
    ? null
    : new Client({ connectionString: SOURCE_URL, ssl: { rejectUnauthorized: false } })
  const target = new Client({ connectionString: TARGET_URL, ssl: { rejectUnauthorized: false } })

  if (source) await source.connect()
  await target.connect()

  try {
    if (schemaOnly) {
      console.log('→ Ensuring target tables match the application schema without altering rows')
      await target.query('BEGIN')
      await target.query(SCHEMA_SQL)
      await target.query('INSERT INTO catalog_sync_state (id) VALUES (1) ON CONFLICT (id) DO NOTHING')
      const initialized = await listTables(target)
      for (const table of TABLES) {
        if (!initialized.includes(table.name)) fail(`Schema initialization did not create "${table.name}".`)
        const actual = await tableColumns(target, table.name)
        const missing = table.columns.filter((column) => !actual.includes(column))
        const extra = actual.filter((column) => !table.columns.includes(column))
        if (missing.length > 0 || extra.length > 0) {
          fail(
            `Column mismatch on "${table.name}". Missing: [${missing.join(', ')}] ` +
              `Unexpected: [${extra.join(', ')}].`,
          )
        }
      }
      await target.query('COMMIT')
      console.log(`✔ Schema verified (${TABLES.length} tables). Existing rows were preserved; no source data was copied.`)
      return
    }

    const expected = new Map(TABLES.map((table) => [table.name, table.columns]))
    const sourceTables = await listTables(source)
    const unexpected = sourceTables.filter((name) => !expected.has(name))
    if (unexpected.length > 0) {
      fail(
        `The source database has tables this script does not know about: ${unexpected.join(', ')}. ` +
          `Add them to TABLES before migrating so no data is left behind.`,
      )
    }

    const present = []
    for (const table of TABLES) {
      if (!sourceTables.includes(table.name)) continue
      const actual = await tableColumns(source, table.name)
      const missing = table.columns.filter((column) => !actual.includes(column))
      const extra = actual.filter((column) => !table.columns.includes(column))
      if (missing.length > 0 || extra.length > 0) {
        fail(
          `Column mismatch on "${table.name}". Missing: [${missing.join(', ')}] ` +
            `Unexpected: [${extra.join(', ')}]. Update TABLES so every column is copied.`,
        )
      }
      present.push(table)
    }

    const targetTables = await listTables(target)
    if (targetTables.length > 0) {
      fail(
        `Target database is not empty (found: ${targetTables.join(', ')}). ` +
          `Refusing to replace existing data; use a fresh, empty target database.`,
      )
    }

    console.log('→ Creating schema and copying rows in a single target transaction')
    await source.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY')
    await target.query('BEGIN')
    await target.query(SCHEMA_SQL)

    const copied = new Map()
    for (const table of present) {
      const rows = await copyTable(source, target, table, table.columns)
      copied.set(table.name, rows)
      console.log(`  ${table.name.padEnd(20)} ${rows} rows`)
    }

    await target.query(
      `SELECT setval(
         pg_get_serial_sequence('reward_events', 'id'),
         GREATEST(COALESCE((SELECT MAX(id) FROM reward_events), 1), 1),
         (SELECT COUNT(*) > 0 FROM reward_events)
       )`,
    )

    for (const table of TABLES) {
      const expectedCount = copied.get(table.name) ?? (await countRows(source, table.name).catch(() => 0))
      const actualCount = await countRows(target, table.name)
      if (error(actualCount, expectedCount)) {
        await target.query('ROLLBACK')
        fail(`Row count mismatch on "${table.name}": source ${expectedCount}, target ${actualCount}.`)
      }
    }

    await target.query('COMMIT')

    console.log('\n✔ Migration committed')
    for (const table of TABLES) {
      const actualCount = await countRows(target, table.name)
      console.log(`  ${table.name.padEnd(20)} ${actualCount}`)
    }
    console.log(
      '\nThe app reads PRISMA_DATABASE_URL before DATABASE_URL. Remove PRISMA_DATABASE_URL once the copied data is verified so the app uses the new target database.',
    )
  } catch (cause) {
    try {
      await target.query('ROLLBACK')
    } catch {
      // No transaction in flight.
    }
    throw cause
  } finally {
    await source?.end().catch(() => {})
    await target.end().catch(() => {})
  }
}

function error(actual, expected) {
  return actual !== expected
}

main().catch((cause) => {
  console.error(cause)
  process.exit(1)
})
