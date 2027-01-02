import { cache } from 'react'
import { and, asc, eq, gt, ilike, inArray, lte, ne, or, sql } from 'drizzle-orm'
import { getDb } from './db'
import { dramaEpisodes, dramas, dramaTropes, tropes } from './db/schema'
import type { Drama } from './dramas'
import { GENRES, type Genre } from './genres'
import { corsPreferredMediaUrls } from './hls'

const ORIGIN = 'https://dramabee.app'
const USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

export type CatalogSection = 'new' | 'short'
export type TropeOption = { slug: string; name: string; dramaCount: number }

export type CatalogQueryResult = {
  dramas: Drama[]
  total: number
  page: number
  limit: number
  hasMore: boolean
}

type DramaRow = typeof dramas.$inferSelect

function toDrama(row: DramaRow, tropeName?: string, previewUrl?: string): Drama {
  return {
    id: row.id,
    title: row.title,
    poster: row.poster,
    episodeCount: row.episodeCount,
    badge: row.featuredRank < 8 ? 'New' : undefined,
    primaryTrope: tropeName,
    synopsis: row.synopsis,
    releaseDate: row.releaseDate ? row.releaseDate.toISOString() : null,
    previewUrl: previewUrl ?? null,
  }
}

// Only dramas whose first episode was verified as directly playable in a
// browser get a cover preview URL; everything else keeps just the poster.
async function previewUrlsByDrama(ids: string[]): Promise<Map<string, string>> {
  const map = new Map<string, string>()
  if (ids.length === 0) return map
  const rows = await getDb()
    .select({ dramaId: dramaEpisodes.dramaId, playUrl: dramaEpisodes.playUrl })
    .from(dramaEpisodes)
    .where(
      and(
        inArray(dramaEpisodes.dramaId, ids),
        eq(dramaEpisodes.number, 1),
        eq(dramaEpisodes.playMode, 'direct'),
      ),
    )
  for (const row of rows) {
    if (row.playUrl) map.set(row.dramaId, corsPreferredMediaUrls(row.playUrl)[0])
  }
  return map
}

async function tropeNamesByDrama(ids: string[]): Promise<Map<string, string[]>> {
  const map = new Map<string, string[]>()
  if (ids.length === 0) return map
  const rows = await getDb()
    .select({ dramaId: dramaTropes.dramaId, name: tropes.name })
    .from(dramaTropes)
    .innerJoin(tropes, eq(tropes.slug, dramaTropes.tropeSlug))
    .where(inArray(dramaTropes.dramaId, ids))
    .orderBy(asc(tropes.featuredRank), asc(dramaTropes.position))

  for (const row of rows) {
    const list = map.get(row.dramaId) ?? []
    list.push(row.name)
    map.set(row.dramaId, list)
  }
  return map
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`)
}

export async function listTropes(limit = 24): Promise<TropeOption[]> {
  const rows = await getDb()
    .select({ slug: tropes.slug, name: tropes.name, dramaCount: tropes.dramaCount })
    .from(tropes)
    .where(sql`${tropes.dramaCount} > 0`)
    .orderBy(asc(tropes.featuredRank), asc(tropes.name))
    .limit(limit)
  return rows
}

type ListParams = {
  section?: CatalogSection
  trope?: string
  q?: string
  page?: number
  limit?: number
  ids?: string[]
}

export async function listCatalog(params: ListParams): Promise<CatalogQueryResult> {
  const page = Math.min(Math.max(Math.floor(params.page ?? 0), 0), 2000)
  const limit = Math.min(Math.max(Math.floor(params.limit ?? 48), 1), 60)

  if (params.ids && params.ids.length > 0) {
    const ids = params.ids.slice(0, 60)
    const rows = await getDb().select().from(dramas).where(inArray(dramas.id, ids))
    const withTropes = await tropeNamesByDrama(rows.map((row) => row.id))
    const withPreviews = await previewUrlsByDrama(rows.map((row) => row.id))
    const byId = new Map(rows.map((row) => [row.id, row]))
    const ordered = ids
      .map((id) => byId.get(id))
      .filter((row): row is DramaRow => Boolean(row))
      .map((row) => toDrama(row, withTropes.get(row.id)?.[0], withPreviews.get(row.id)))
    return { dramas: ordered, total: ordered.length, page: 0, limit: ids.length, hasMore: false }
  }

  const filters = []
  if (params.section === 'short') filters.push(lte(dramas.episodeCount, 50))
  if (params.trope) {
    filters.push(
      inArray(
        dramas.id,
        getDb()
          .select({ id: dramaTropes.dramaId })
          .from(dramaTropes)
          .where(eq(dramaTropes.tropeSlug, params.trope)),
      ),
    )
  }
  if (params.q) {
    const pattern = `%${escapeLike(params.q)}%`
    filters.push(
      or(
        ilike(dramas.title, pattern),
        inArray(
          dramas.id,
          getDb()
            .select({ id: dramaTropes.dramaId })
            .from(dramaTropes)
            .innerJoin(tropes, eq(tropes.slug, dramaTropes.tropeSlug))
            .where(ilike(tropes.name, pattern)),
        ),
      ),
    )
  }

  const where = filters.length > 0 ? and(...filters) : undefined

  const [{ count }] = await getDb()
    .select({ count: sql<number>`count(*)::int` })
    .from(dramas)
    .where(where)

  const rows = await getDb()
    .select()
    .from(dramas)
    .where(where)
    .orderBy(asc(dramas.featuredRank))
    .limit(limit)
    .offset(page * limit)

  const withTropes = await tropeNamesByDrama(rows.map((row) => row.id))
  const withPreviews = await previewUrlsByDrama(rows.map((row) => row.id))
  const list = rows.map((row) => toDrama(row, withTropes.get(row.id)?.[0], withPreviews.get(row.id)))

  return {
    dramas: list,
    total: count,
    page,
    limit,
    hasMore: (page + 1) * limit < count,
  }
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function genreWhere(genre: Genre) {
  const terms = genre.titleTerms.map(escapeRegex).join('|')
  const pattern = `\\m(${terms})(s|es|'s|’s)?\\M`
  const titleMatch = sql`${dramas.title} ~* ${pattern}`
  if (genre.tropeSlugs.length === 0) return titleMatch
  const tropeMatch = inArray(
    dramas.id,
    getDb()
      .select({ id: dramaTropes.dramaId })
      .from(dramaTropes)
      .where(inArray(dramaTropes.tropeSlug, genre.tropeSlugs)),
  )
  return or(tropeMatch, titleMatch)
}

export async function listGenreDramas(
  genre: Genre,
  params: { page?: number; limit?: number } = {},
): Promise<CatalogQueryResult> {
  const page = Math.min(Math.max(Math.floor(params.page ?? 0), 0), 200)
  const limit = Math.min(Math.max(Math.floor(params.limit ?? 36), 1), 60)
  const where = genreWhere(genre)

  const [{ count }] = await getDb().select({ count: sql<number>`count(*)::int` }).from(dramas).where(where)
  const rows = await getDb()
    .select()
    .from(dramas)
    .where(where)
    .orderBy(asc(dramas.featuredRank))
    .limit(limit)
    .offset(page * limit)

  const withTropes = await tropeNamesByDrama(rows.map((row) => row.id))
  const withPreviews = await previewUrlsByDrama(rows.map((row) => row.id))
  return {
    dramas: rows.map((row) => toDrama(row, withTropes.get(row.id)?.[0], withPreviews.get(row.id))),
    total: count,
    page,
    limit,
    hasMore: (page + 1) * limit < count,
  }
}

export async function countGenreDramas(genre: Genre): Promise<number> {
  const [{ count }] = await getDb().select({ count: sql<number>`count(*)::int` }).from(dramas).where(genreWhere(genre))
  return count
}

export type GenreSummary = { genre: Genre; count: number }

export async function listGenreSummaries(): Promise<GenreSummary[]> {
  return Promise.all(
    GENRES.map(async (genre) => {
      try {
        return { genre, count: await countGenreDramas(genre) }
      } catch (error) {
        console.error('[v0] Genre count failed:', genre.slug, error)
        return { genre, count: 0 }
      }
    }),
  )
}

export type DramaTrope = { slug: string; name: string }
export type DramaPageData = { drama: Drama; tropes: DramaTrope[] }

export const getDramaPageData = cache(async (id: string): Promise<DramaPageData | null> => {
  const drama = await getDramaDetail(id)
  if (!drama) return null

  const tropeRows = await getDb()
    .select({ slug: dramaTropes.tropeSlug, name: tropes.name })
    .from(dramaTropes)
    .innerJoin(tropes, eq(tropes.slug, dramaTropes.tropeSlug))
    .where(eq(dramaTropes.dramaId, id))
    .orderBy(asc(tropes.featuredRank), asc(dramaTropes.position))

  return {
    drama: {
      ...drama,
      tropes: tropeRows.map((row) => row.name),
      primaryTrope: drama.primaryTrope ?? tropeRows[0]?.name,
    },
    tropes: tropeRows,
  }
})

export async function listRelatedDramas(
  dramaId: string,
  tropeSlugs: string[],
  limit = 6,
): Promise<Drama[]> {
  const picked = new Map<string, DramaRow>()

  if (tropeSlugs.length > 0) {
    const rows = await getDb()
      .select()
      .from(dramas)
      .where(
        and(
          ne(dramas.id, dramaId),
          inArray(
            dramas.id,
            getDb()
              .select({ id: dramaTropes.dramaId })
              .from(dramaTropes)
              .where(inArray(dramaTropes.tropeSlug, tropeSlugs)),
          ),
        ),
      )
      .orderBy(asc(dramas.featuredRank))
      .limit(limit)
    for (const row of rows) {
      if (row.id !== dramaId && !picked.has(row.id)) picked.set(row.id, row)
    }
  }

  if (picked.size < limit) {
    const fallback = await getDb()
      .select()
      .from(dramas)
      .orderBy(asc(dramas.featuredRank))
      .limit(limit + picked.size + 4)
    for (const row of fallback) {
      if (picked.size >= limit) break
      if (row.id !== dramaId && !picked.has(row.id)) picked.set(row.id, row)
    }
  }

  const ordered = [...picked.values()].slice(0, limit)
  const withTropes = await tropeNamesByDrama(ordered.map((row) => row.id))
  const withPreviews = await previewUrlsByDrama(ordered.map((row) => row.id))
  return ordered.map((row) => toDrama(row, withTropes.get(row.id)?.[0], withPreviews.get(row.id)))
}

export async function listDramaSitemapEntries(): Promise<Array<{ id: string; syncedAt: Date }>> {
  return getDb().select({ id: dramas.id, syncedAt: dramas.syncedAt }).from(dramas).orderBy(asc(dramas.featuredRank))
}

async function fetchUpstream(path: string, accept: string): Promise<Response | null> {
  try {
    const response = await fetch(`${ORIGIN}${path}`, {
      headers: {
        'User-Agent': USER_AGENT,
        Referer: `${ORIGIN}/`,
        Origin: ORIGIN,
        Accept: accept,
        'Accept-Language': 'en-US,en;q=0.9',
      },
      signal: AbortSignal.timeout(15000),
      cache: 'no-store',
    })
    return response
  } catch (error) {
    console.error('[v0] DramaBee request failed:', path, error)
    return null
  }
}

function parseSynopsis(html: string): { synopsis: string | null; releaseDate: Date | null } {
  const ldMatch = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)
  if (ldMatch) {
    try {
      const data = JSON.parse(ldMatch[1]) as { description?: unknown; uploadDate?: unknown }
      const synopsis =
        typeof data.description === 'string' && data.description.trim().length > 0
          ? data.description.trim()
          : null
      let releaseDate: Date | null = null
      if (typeof data.uploadDate === 'string') {
        const parsed = new Date(data.uploadDate)
        if (!Number.isNaN(parsed.getTime())) releaseDate = parsed
      }
      if (synopsis) return { synopsis, releaseDate }
    } catch {
      // Fall through to the meta description below when the JSON-LD block is malformed.
    }
  }
  const metaMatch = /<meta name="description" content="([^"]*)"/.exec(html)
  const synopsis = metaMatch?.[1]?.trim() ? metaMatch[1].trim() : null
  return { synopsis, releaseDate: null }
}

export async function getDramaDetail(id: string): Promise<Drama | null> {
  const [row] = await getDb().select().from(dramas).where(eq(dramas.id, id)).limit(1)
  if (!row) return null

  let synopsis = row.synopsis
  let releaseDate = row.releaseDate

  if (!synopsis) {
    const response = await fetchUpstream(`/drama/${id}`, 'text/html,application/xhtml+xml')
    if (response?.ok) {
      const html = await response.text()
      const parsed = parseSynopsis(html)
      if (parsed.synopsis) {
        synopsis = parsed.synopsis
        releaseDate = parsed.releaseDate ?? releaseDate
        await getDb()
          .update(dramas)
          .set({ synopsis, releaseDate })
          .where(eq(dramas.id, id))
      }
    }
  }

  const withTropes = await tropeNamesByDrama([id])
  const withPreviews = await previewUrlsByDrama([id])
  return {
    ...toDrama({ ...row, synopsis }, withTropes.get(id)?.[0], withPreviews.get(id)),
    tropes: withTropes.get(id) ?? [],
  }
}

const OWN_HOST = /^(dramabee\.app|v\.739205\d+\.xyz)$/i
const EPISODE_REFRESH_MS = 6 * 60 * 60 * 1000
const EPISODE_CHUNK = 40

type EpisodeRow = { number: number; host: string; url: string }
type Mirror = { host?: string; urls?: string[] }

function hostOfUrl(url: string): string {
  try {
    return new URL(url).host
  } catch {
    return ORIGIN.replace(/^https?:\/\//, '')
  }
}

function pickMirror(mirrors: Mirror[]): { host: string; urls: string[] } | null {
  const candidates = mirrors
    .filter((mirror) => Array.isArray(mirror.urls) && mirror.urls.length > 0)
    .map((mirror) => {
      const urls = (mirror.urls as unknown[]).filter(
        (url): url is string => typeof url === 'string' && url.length > 0,
      )
      return { host: mirror.host ?? hostOfUrl(urls[0] ?? ''), urls }
    })
    .filter((mirror) => mirror.urls.length > 0)
  if (candidates.length === 0) return null

  // The mirror with the most episodes is the one that has the latest releases.
  const longest = Math.max(...candidates.map((mirror) => mirror.urls.length))
  const pool = candidates.filter((mirror) => mirror.urls.length === longest)
  const own = pool.find((mirror) => OWN_HOST.test(mirror.host))
  return own ?? pool[0]
}

async function loadUpstreamEpisodes(sourceId: number): Promise<EpisodeRow[]> {
  const response = await fetchUpstream(`/api/eps/${sourceId}`, 'application/json')
  if (!response?.ok) return []
  try {
    const mirrors = (await response.json()) as Mirror[]
    const mirror = Array.isArray(mirrors) ? pickMirror(mirrors) : null
    if (!mirror) return []
    return mirror.urls.map((url, index) => ({ number: index + 1, host: mirror.host, url }))
  } catch (error) {
    console.error('[v0] Could not parse DramaBee episode list:', sourceId, error)
    return []
  }
}

async function storeEpisodes(dramaId: string, rows: EpisodeRow[]): Promise<void> {
  await getDb().transaction(async (tx) => {
    for (let offset = 0; offset < rows.length; offset += EPISODE_CHUNK) {
      await tx
        .insert(dramaEpisodes)
        .values(rows.slice(offset, offset + EPISODE_CHUNK).map((item) => ({ dramaId, ...item })))
        .onConflictDoUpdate({
          target: [dramaEpisodes.dramaId, dramaEpisodes.number],
          set: {
            host: sql`excluded.host`,
            url: sql`excluded.url`,
            fetchedAt: sql`now()`,
            playMode: sql`null`,
            playUrl: sql`null`,
            checkedAt: sql`null`,
          },
        })
    }
    await tx
      .delete(dramaEpisodes)
      .where(and(eq(dramaEpisodes.dramaId, dramaId), gt(dramaEpisodes.number, rows.length)))
    await tx
      .update(dramas)
      .set({ episodeCount: rows.length })
      .where(and(eq(dramas.id, dramaId), ne(dramas.episodeCount, rows.length)))
  })
}

export async function ensureEpisodes(
  dramaId: string,
  refresh = false,
): Promise<EpisodeRow[] | null> {
  const [row] = await getDb()
    .select({
      id: dramas.id,
      sourceId: dramas.sourceId,
      episodeCount: dramas.episodeCount,
    })
    .from(dramas)
    .where(eq(dramas.id, dramaId))
    .limit(1)
  if (!row) return null

  const cached = await getDb()
    .select({ number: dramaEpisodes.number, host: dramaEpisodes.host, url: dramaEpisodes.url })
    .from(dramaEpisodes)
    .where(eq(dramaEpisodes.dramaId, dramaId))
    .orderBy(asc(dramaEpisodes.number))

  if (cached.length > 0) {
    const [stamp] = await getDb()
      .select({ fetchedAt: sql<string | Date | null>`max(${dramaEpisodes.fetchedAt})` })
      .from(dramaEpisodes)
      .where(eq(dramaEpisodes.dramaId, dramaId))
    const latest = stamp?.fetchedAt ? new Date(stamp.fetchedAt).getTime() : 0
    const isFresh = cached.length >= row.episodeCount && Date.now() - latest < EPISODE_REFRESH_MS

    // Serve stored episodes immediately. Refresh stale or incomplete lists in
    // the background so the first video request never waits for DramaBee's API.
    if (!refresh && isFresh) return cached
    if (!refresh) {
      void loadUpstreamEpisodes(row.sourceId)
        .then(async (fresh) => {
          if (fresh.length > 0) await storeEpisodes(dramaId, fresh)
        })
        .catch((error) => console.error('[v0] Background episode refresh failed:', dramaId, error))
      return cached
    }
  }

  const fresh = await loadUpstreamEpisodes(row.sourceId)
  if (fresh.length > 0) {
    await storeEpisodes(dramaId, fresh)
    return fresh
  }

  return cached.length > 0 ? cached : null
}

/**
 * Pulls episode lists for synced dramas that do not have one stored yet, so a new
 * release arrives with its full episode list instead of waiting for a first play.
 */
export async function seedMissingEpisodes(limit = 24, budgetMs = 6000): Promise<number> {
  const result = await getDb().execute(sql`
    SELECT d.id, d.source_id
    FROM dramas d
    LEFT JOIN drama_episodes e ON e.drama_id = d.id
    WHERE e.drama_id IS NULL
    ORDER BY d.featured_rank ASC
    LIMIT ${limit}
  `)
  const pending = result.rows as Array<{ id: string; source_id: number }>
  const deadline = Date.now() + budgetMs
  let cursor = 0
  let seeded = 0

  const worker = async () => {
    while (cursor < pending.length && Date.now() < deadline) {
      const row = pending[cursor++]
      const episodes = await loadUpstreamEpisodes(Number(row.source_id))
      if (episodes.length === 0) continue
      await storeEpisodes(String(row.id), episodes)
      seeded += 1
    }
  }

  await Promise.all(Array.from({ length: Math.min(4, pending.length) }, worker))
  return seeded
}
