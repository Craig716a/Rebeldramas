import { inArray, or, sql } from 'drizzle-orm'
import { seedMissingEpisodes } from './catalog'
import { getDb } from './db'
import { dramaTropes, dramas, tropes } from './db/schema'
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
const FULL_IMPORT_MAX_PAGES = 1000
const FULL_IMPORT_PAGE_LIMIT = 20
const FULL_IMPORT_CONCURRENCY = 4
const FULL_IMPORT_RANK_STEP = 1000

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

function pageCountFromHtml(html: string): number {
  const pageNumbers = [...html.matchAll(/href=["']\/new\/(\d+)["']/g)].map((match) => Number(match[1]))
  const pageCount = Math.max(1, ...pageNumbers)
  if (!Number.isSafeInteger(pageCount) || pageCount > FULL_IMPORT_MAX_PAGES) {
    throw new Error(`DramaBee catalog page count exceeds the safe limit of ${FULL_IMPORT_MAX_PAGES}`)
  }
  return pageCount
}

async function runWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length)
  let cursor = 0
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor++
      results[index] = await worker(items[index])
    }
  })
  await Promise.all(runners)
  return results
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

type RankedCatalogCard = UpstreamCard & { featuredRank: number }

export type FullCatalogSyncResult = {
  startPage: number
  pageCount: number
  pagesProcessed: number
  dramasProcessed: number
  added: number
  updated: number
  nextPage: number
  done: boolean
  dryRun: boolean
}

async function upsertFullCatalogBatch(
  cards: RankedCatalogCard[],
  dryRun: boolean,
): Promise<{ dramasProcessed: number; added: number; updated: number }> {
  const existingRows = await getDb()
    .select({ id: dramas.id, sourceId: dramas.sourceId })
    .from(dramas)
    .where(
      or(
        inArray(dramas.id, cards.map((card) => card.id)),
        inArray(dramas.sourceId, cards.map((card) => card.sourceId)),
      ),
    )
  const existingById = new Map(existingRows.map((row) => [row.id, row]))
  const existingBySourceId = new Map(existingRows.map((row) => [row.sourceId, row]))

  const normalizedCards = cards.map((card) => {
    const existingSource = existingBySourceId.get(card.sourceId)
    const existingId = existingById.get(card.id)
    if (existingSource) return { ...card, id: existingSource.id }
    if (existingId && existingId.sourceId !== card.sourceId) {
      throw new Error(`DramaBee slug ${card.id} is already assigned to another source ID`)
    }
    return card
  })
  const uniqueCards = [...new Map(normalizedCards.map((card) => [card.sourceId, card])).values()]
  const added = uniqueCards.filter((card) => !existingBySourceId.has(card.sourceId)).length
  const updated = uniqueCards.length - added

  if (!dryRun) {
    await getDb().transaction(async (tx) => {
      for (let offset = 0; offset < uniqueCards.length; offset += INSERT_CHUNK) {
        const chunk = uniqueCards.slice(offset, offset + INSERT_CHUNK)
        const values = chunk.map(
          (card) => sql`(${card.id}, ${card.sourceId}, ${card.title}, ${card.poster}, ${card.episodeCount}, ${card.featuredRank}, now())`,
        )
        await tx.execute(sql`
          INSERT INTO dramas (id, source_id, title, poster, episode_count, featured_rank, synced_at)
          VALUES ${sql.join(values, sql`, `)}
          ON CONFLICT (source_id) DO UPDATE SET
            title = EXCLUDED.title,
            poster = EXCLUDED.poster,
            episode_count = EXCLUDED.episode_count,
            featured_rank = LEAST(dramas.featured_rank, EXCLUDED.featured_rank),
            synced_at = now()
        `)
      }
    })
  }

  return { dramasProcessed: uniqueCards.length, added, updated }
}

/** Imports a bounded range of DramaBee listing pages without stopping at known dramas. */
export async function syncFullCatalogRange(
  startPage: number,
  pageLimit: number,
  dryRun = false,
): Promise<FullCatalogSyncResult> {
  if (!Number.isSafeInteger(startPage) || startPage < 1) throw new Error('startPage must be a positive integer')
  if (
    !Number.isSafeInteger(pageLimit) ||
    pageLimit < 1 ||
    pageLimit > FULL_IMPORT_PAGE_LIMIT
  ) {
    throw new Error(`pageLimit must be between 1 and ${FULL_IMPORT_PAGE_LIMIT}`)
  }

  const firstPageHtml = await fetchNewPage(1, PAGE_TIMEOUT_MS)
  const firstPageCards = parseCards(firstPageHtml)
  if (firstPageCards.length === 0) throw new Error('DramaBee /new returned no parseable drama cards')
  const pageCount = pageCountFromHtml(firstPageHtml)
  if (startPage > pageCount) {
    return {
      startPage,
      pageCount,
      pagesProcessed: 0,
      dramasProcessed: 0,
      added: 0,
      updated: 0,
      nextPage: pageCount + 1,
      done: true,
      dryRun,
    }
  }

  const endPage = Math.min(pageCount, startPage + pageLimit - 1)
  const pageNumbers = Array.from({ length: endPage - startPage + 1 }, (_, index) => startPage + index)
  const pageResults = await runWithConcurrency(pageNumbers, FULL_IMPORT_CONCURRENCY, async (page) => {
    const cards = page === 1 ? firstPageCards : parseCards(await fetchNewPage(page, PAGE_TIMEOUT_MS))
    if (cards.length === 0) throw new Error(`DramaBee /new/${page} returned no parseable drama cards`)
    if (cards.length >= FULL_IMPORT_RANK_STEP) throw new Error(`DramaBee /new/${page} has too many cards to rank safely`)
    return { page, cards }
  })

  const cardsBySourceId = new Map<number, RankedCatalogCard>()
  const sourceIdBySlug = new Map<string, number>()
  for (const { page, cards } of pageResults) {
    for (const [index, card] of cards.entries()) {
      if (
        !Number.isSafeInteger(card.sourceId) ||
        card.sourceId < 1 ||
        !Number.isSafeInteger(card.episodeCount) ||
        card.episodeCount < 0 ||
        !card.id ||
        !card.title ||
        !card.poster
      ) {
        throw new Error(`DramaBee /new/${page} contains an invalid drama card`)
      }
      const previousSourceId = sourceIdBySlug.get(card.id)
      if (previousSourceId !== undefined && previousSourceId !== card.sourceId) {
        throw new Error(`DramaBee slug ${card.id} maps to multiple source IDs`)
      }
      sourceIdBySlug.set(card.id, card.sourceId)
      if (!cardsBySourceId.has(card.sourceId)) {
        cardsBySourceId.set(card.sourceId, {
          ...card,
          featuredRank: (page - 1) * FULL_IMPORT_RANK_STEP + index,
        })
      }
    }
  }

  const writeResult = await upsertFullCatalogBatch([...cardsBySourceId.values()], dryRun)
  return {
    startPage,
    pageCount,
    pagesProcessed: pageNumbers.length,
    ...writeResult,
    nextPage: endPage + 1,
    done: endPage >= pageCount,
    dryRun,
  }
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


type UpstreamTrope = { slug: string; name: string; dramaCount: number }

function parseTropeIndex(html: string): UpstreamTrope[] {
  const found = new Map<string, UpstreamTrope>()
  const pattern = /<a\b[^>]*href=["']\/trope\/([a-z0-9-]+)["'][^>]*>([\s\S]*?)<\/a>/gi
  for (const match of html.matchAll(pattern)) {
    const slug = match[1]
    const label = decodeEntities(match[2].replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim())
    const countMatch = /(?:^|\s)([\d,]+)\s*$/.exec(label)
    const name = label.replace(/\s+[\d,]+\s*$/, '').trim()
    if (!slug || !name) continue
    found.set(slug, { slug, name, dramaCount: countMatch ? Number(countMatch[1].replace(/,/g, '')) : 0 })
  }
  return [...found.values()]
}

/** Imports DramaBee's real trope index and associates each trope with its listed dramas. */
export async function syncDramaBeeTropeCatalog(offset = 0, limit = 8): Promise<{ tropes: number; associations: number; nextOffset: number | null }> {
  const response = await fetch(`${ORIGIN}/tropes`, {
    headers: { 'User-Agent': USER_AGENT, Accept: 'text/html,application/xhtml+xml', Referer: `${ORIGIN}/` },
    cache: 'no-store',
    signal: AbortSignal.timeout(15000),
  })
  if (!response.ok) throw new Error(`DramaBee trope index: HTTP ${response.status}`)
  const tropeIndex = parseTropeIndex(await response.text())
  if (tropeIndex.length === 0) throw new Error('DramaBee trope index returned no parseable categories')

  let associations = 0
  await getDb().transaction(async (tx) => {
    for (let offset = 0; offset < tropeIndex.length; offset += 100) {
      const chunk = tropeIndex.slice(offset, offset + 100)
      await tx.insert(tropes).values(chunk.map((item, index) => ({
        slug: item.slug,
        name: item.name,
        dramaCount: item.dramaCount,
        featuredRank: offset + index,
      }))).onConflictDoUpdate({
        target: tropes.slug,
        set: { name: sql`excluded.name`, dramaCount: sql`excluded.drama_count`, featuredRank: sql`excluded.featured_rank` },
      })
    }
  })

  const batch = tropeIndex.slice(Math.max(0, offset), Math.max(0, offset) + Math.min(12, Math.max(1, limit)))
  await runWithConcurrency(batch, 4, async (trope) => {
    const pageResponse = await fetch(`${ORIGIN}/trope/${trope.slug}`, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'text/html,application/xhtml+xml', Referer: `${ORIGIN}/tropes` },
      cache: 'no-store',
      signal: AbortSignal.timeout(PAGE_TIMEOUT_MS),
    })
    if (!pageResponse.ok) return
    const cards = parseCards(await pageResponse.text())
    if (cards.length === 0) return
    await upsertFullCatalogBatch(cards.map((card, index) => ({
      ...card,
      featuredRank: FULL_IMPORT_RANK_STEP * 900 + index,
    })), false)
    await getDb().transaction(async (tx) => {
      for (const card of cards) {
        await tx.insert(dramaTropes).values({
          tropeSlug: trope.slug,
          dramaId: card.id,
          position: cards.indexOf(card),
        }).onConflictDoNothing()
      }
    })
    associations += cards.length
  })
  const next = offset + batch.length
  return { tropes: tropeIndex.length, associations, nextOffset: next < tropeIndex.length ? next : null }
}
