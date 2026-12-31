import { inArray, sql } from 'drizzle-orm'
import { seedMissingEpisodes } from './catalog'
import { getDb } from './db'
import { dramas } from './db/schema'
import { evaluatePendingPlayback } from './playback'

const ORIGIN = 'https://dramabee.app'
const USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

const REVALIDATE_AFTER_SECONDS = 45
const REQUEST_BUDGET_MS = 1800
const REQUEST_PAGE_LIMIT = 8
const FULL_BUDGET_MS = 50_000
const FULL_PAGE_LIMIT = 40
const FULL_MIN_INTERVAL_SECONDS = 10
const REQUEST_SEED_BUDGET_MS = 900
const FULL_SEED_BUDGET_MS = 8000
const PAGE_TIMEOUT_MS = 5000
const UPDATE_CHUNK = 200
const INSERT_CHUNK = 200

const CARD_PATTERN =
  /<article class="card" data-id="(\d+)" data-eps="(\d+)">\s*<a href="\/drama\/([^"]+)">\s*<div class="poster"><img src="([^"]+)" alt="([^"]*)"/g

type UpstreamCard = {
  id: string
  sourceId: number
  title: string
  poster: string
  episodeCount: number
}

export type CatalogSyncResult = {
  added: number
  updated: number
  pages: number
  caughtUp: boolean
  skipped?: boolean
}

let inFlight: Promise<CatalogSyncResult> | null = null
let schemaReady: Promise<void> | null = null

function decodeEntities(value: string): string {
  return value
    .replace(/&#0?39;|&#x27;/gi, "'")
    .replace(/&quot;|&#34;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
}

function parseCards(html: string): UpstreamCard[] {
  const cards: UpstreamCard[] = []
  for (const match of html.matchAll(CARD_PATTERN)) {
    cards.push({
      sourceId: Number(match[1]),
      episodeCount: Number(match[2]),
      id: match[3],
      poster: match[4],
      title: decodeEntities(match[5]),
    })
  }
  return cards
}

async function fetchNewPage(page: number, timeoutMs: number): Promise<string> {
  const url = page === 1 ? `${ORIGIN}/new` : `${ORIGIN}/new/${page}`
  const response = await fetch(url, {
    headers: {
      'User-Agent': USER_AGENT,
      Accept: 'text/html,application/xhtml+xml',
      'Accept-Language': 'en-US,en;q=0.9',
      Referer: `${ORIGIN}/`,
    },
    cache: 'no-store',
    signal: AbortSignal.timeout(timeoutMs),
  })
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`)
  return response.text()
}

function ensureSyncStateTable(): Promise<void> {
  schemaReady ??= (async () => {
    await getDb().execute(sql`
      CREATE TABLE IF NOT EXISTS catalog_sync_state (
        id integer PRIMARY KEY,
        last_checked_at timestamptz,
        last_new_at timestamptz,
        last_error text
      )
    `)
    await getDb().execute(
      sql`INSERT INTO catalog_sync_state (id) VALUES (1) ON CONFLICT (id) DO NOTHING`,
    )
  })().catch((error) => {
    schemaReady = null
    throw error
  })
  return schemaReady
}

async function claimSyncSlot(): Promise<boolean> {
  await ensureSyncStateTable()
  const result = await getDb().execute(sql`
    UPDATE catalog_sync_state
    SET last_checked_at = now(), last_error = NULL
    WHERE id = 1
      AND (
        last_checked_at IS NULL
        OR last_checked_at < now() - (${REVALIDATE_AFTER_SECONDS}::int * interval '1 second')
      )
    RETURNING id
  `)
  return result.rows.length > 0
}

async function recordFailure(error: unknown): Promise<void> {
  const message = error instanceof Error ? error.message : String(error)
  try {
    await ensureSyncStateTable()
    await getDb().execute(
      sql`UPDATE catalog_sync_state SET last_error = ${message.slice(0, 500)} WHERE id = 1`,
    )
  } catch {
    // The next sync attempt will record its own outcome.
  }
}

async function applyEpisodeUpdates(updates: Array<{ id: string; episodeCount: number }>) {
  for (let offset = 0; offset < updates.length; offset += UPDATE_CHUNK) {
    const chunk = updates.slice(offset, offset + UPDATE_CHUNK)
    await getDb().execute(sql`
      UPDATE dramas AS d
      SET episode_count = u.episode_count
      FROM (
        VALUES ${sql.join(
          chunk.map((item) => sql`(${item.id}::text, ${item.episodeCount}::int)`),
          sql`, `,
        )}
      ) AS u(id, episode_count)
      WHERE d.id = u.id
    `)
  }
}

async function insertNewDramas(cards: UpstreamCard[]) {
  await getDb().transaction(async (tx) => {
    await tx.execute(sql`UPDATE dramas SET featured_rank = featured_rank + ${cards.length}`)
    for (let offset = 0; offset < cards.length; offset += INSERT_CHUNK) {
      const chunk = cards.slice(offset, offset + INSERT_CHUNK)
      await tx
        .insert(dramas)
        .values(
          chunk.map((card, index) => ({
            id: card.id,
            sourceId: card.sourceId,
            title: card.title,
            poster: card.poster,
            episodeCount: card.episodeCount,
            featuredRank: offset + index,
          })),
        )
        .onConflictDoNothing()
    }
  })
}

async function runSyncPass(
  budgetMs: number,
  maxPages: number,
  seedBudgetMs: number,
): Promise<CatalogSyncResult> {
  const deadline = Date.now() + budgetMs
  const newCards: UpstreamCard[] = []
  const newIds = new Set<string>()
  const episodeUpdates: Array<{ id: string; episodeCount: number }> = []
  let pages = 0
  let caughtUp = false

  for (let page = 1; page <= maxPages; page += 1) {
    const remaining = deadline - Date.now()
    if (page > 1 && remaining < 600) break

    let html: string
    try {
      html = await fetchNewPage(
        page,
        page === 1 ? PAGE_TIMEOUT_MS : Math.min(PAGE_TIMEOUT_MS, Math.max(1200, remaining)),
      )
    } catch (error) {
      if (pages === 0) throw error
      break
    }

    const cards = parseCards(html)
    pages += 1
    if (cards.length === 0) {
      caughtUp = true
      break
    }

    const ids = [...new Set(cards.map((card) => card.id))]
    const knownRows = await getDb()
      .select({ id: dramas.id, episodeCount: dramas.episodeCount })
      .from(dramas)
      .where(inArray(dramas.id, ids))
    const known = new Map(knownRows.map((row) => [row.id, row.episodeCount]))

    let fresh = 0
    for (const card of cards) {
      const currentEpisodes = known.get(card.id)
      if (currentEpisodes !== undefined) {
        if (currentEpisodes !== card.episodeCount) {
          episodeUpdates.push({ id: card.id, episodeCount: card.episodeCount })
        }
      } else if (!newIds.has(card.id)) {
        newIds.add(card.id)
        newCards.push(card)
        fresh += 1
      }
    }

    if (fresh === 0) {
      caughtUp = true
      break
    }
  }

  if (episodeUpdates.length > 0) await applyEpisodeUpdates(episodeUpdates)
  if (newCards.length > 0) await insertNewDramas(newCards)
  if (newCards.length > 0 && seedBudgetMs > 0) {
    try {
      await seedMissingEpisodes(newCards.length, seedBudgetMs)
      await evaluatePendingPlayback(newCards.length, Math.min(seedBudgetMs, 2500))
    } catch (error) {
      console.error('[v0] Episode seeding failed:', error)
    }
  }

  await getDb().execute(sql`
    UPDATE catalog_sync_state
    SET last_new_at = CASE WHEN ${newCards.length} > 0 THEN now() ELSE last_new_at END,
        last_error = NULL
    WHERE id = 1
  `)

  return { added: newCards.length, updated: episodeUpdates.length, pages, caughtUp }
}

function startPass(
  budgetMs: number,
  maxPages: number,
  seedBudgetMs: number,
): Promise<CatalogSyncResult> {
  const pass = runSyncPass(budgetMs, maxPages, seedBudgetMs)
    .catch(async (error) => {
      await recordFailure(error)
      throw error
    })
    .finally(() => {
      inFlight = null
    })
  inFlight = pass
  return pass
}

/**
 * Pulls dramas published on the source site since the last check, then returns.
 * Safe to call on every catalog read: work is throttled and never throws.
 */
export async function refreshCatalogIfStale(): Promise<CatalogSyncResult | null> {
  if (inFlight) return inFlight.catch(() => null)
  try {
    const claimed = await claimSyncSlot()
    if (!claimed) return null
    return await startPass(REQUEST_BUDGET_MS, REQUEST_PAGE_LIMIT, REQUEST_SEED_BUDGET_MS)
  } catch (error) {
    await recordFailure(error)
    console.error('[v0] Catalog refresh failed:', error)
    return null
  }
}

/** Runs a larger catch-up pass; used by the cron endpoint. */
export async function syncCatalogNow(): Promise<CatalogSyncResult> {
  if (inFlight) return inFlight
  await ensureSyncStateTable()
  const claim = await getDb().execute(sql`
    UPDATE catalog_sync_state
    SET last_checked_at = now(), last_error = NULL
    WHERE id = 1
      AND (
        last_checked_at IS NULL
        OR last_checked_at < now() - (${FULL_MIN_INTERVAL_SECONDS}::int * interval '1 second')
      )
    RETURNING id
  `)
  if (claim.rows.length === 0) {
    return { added: 0, updated: 0, pages: 0, caughtUp: false, skipped: true }
  }
  const result = await startPass(FULL_BUDGET_MS, FULL_PAGE_LIMIT, FULL_SEED_BUDGET_MS)
  try {
    await seedMissingEpisodes(48, FULL_SEED_BUDGET_MS)
    await evaluatePendingPlayback(12, 8000)
  } catch (error) {
    console.error('[v0] Episode seeding failed:', error)
  }
  return result
}
