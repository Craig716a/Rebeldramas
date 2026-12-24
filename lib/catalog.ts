import { and, asc, eq, ilike, inArray, lte, or, sql } from 'drizzle-orm'
import { db } from './db'
import { dramaEpisodes, dramas, dramaTropes, tropes } from './db/schema'
import type { Drama } from './dramas'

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

function toDrama(row: DramaRow, tropeName?: string): Drama {
  return {
    id: row.id,
    title: row.title,
    poster: row.poster,
    episodeCount: row.episodeCount,
    badge: row.featuredRank < 8 ? 'New' : undefined,
    primaryTrope: tropeName,
    synopsis: row.synopsis,
    releaseDate: row.releaseDate ? row.releaseDate.toISOString() : null,
  }
}

async function tropeNamesByDrama(ids: string[]): Promise<Map<string, string[]>> {
  const map = new Map<string, string[]>()
  if (ids.length === 0) return map
  const rows = await db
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
  const rows = await db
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
    const rows = await db.select().from(dramas).where(inArray(dramas.id, ids))
    const withTropes = await tropeNamesByDrama(rows.map((row) => row.id))
    const byId = new Map(rows.map((row) => [row.id, row]))
    const ordered = ids
      .map((id) => byId.get(id))
      .filter((row): row is DramaRow => Boolean(row))
      .map((row) => toDrama(row, withTropes.get(row.id)?.[0]))
    return { dramas: ordered, total: ordered.length, page: 0, limit: ids.length, hasMore: false }
  }

  const filters = []
  if (params.section === 'short') filters.push(lte(dramas.episodeCount, 50))
  if (params.trope) {
    filters.push(
      inArray(
        dramas.id,
        db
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
          db
            .select({ id: dramaTropes.dramaId })
            .from(dramaTropes)
            .innerJoin(tropes, eq(tropes.slug, dramaTropes.tropeSlug))
            .where(ilike(tropes.name, pattern)),
        ),
      ),
    )
  }

  const where = filters.length > 0 ? and(...filters) : undefined

  const [{ count }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(dramas)
    .where(where)

  const rows = await db
    .select()
    .from(dramas)
    .where(where)
    .orderBy(asc(dramas.featuredRank))
    .limit(limit)
    .offset(page * limit)

  const withTropes = await tropeNamesByDrama(rows.map((row) => row.id))
  const list = rows.map((row) => toDrama(row, withTropes.get(row.id)?.[0]))

  return {
    dramas: list,
    total: count,
    page,
    limit,
    hasMore: (page + 1) * limit < count,
  }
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
  const [row] = await db.select().from(dramas).where(eq(dramas.id, id)).limit(1)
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
        await db
          .update(dramas)
          .set({ synopsis, releaseDate })
          .where(eq(dramas.id, id))
      }
    }
  }

  const withTropes = await tropeNamesByDrama([id])
  return {
    ...toDrama({ ...row, synopsis }, withTropes.get(id)?.[0]),
    tropes: withTropes.get(id) ?? [],
  }
}

const OWN_HOST = /^(dramabee\.app|v\.739205\d+\.xyz)$/i

type Mirror = { host?: string; urls?: string[] }

function pickMirror(mirrors: Mirror[], episodeCount: number): { host: string; urls: string[] } | null {
  const candidates = mirrors
    .filter((mirror) => Array.isArray(mirror.urls) && mirror.urls.length > 0)
    .map((mirror) => ({
      host: mirror.host ?? (() => {
        try {
          return new URL(mirror.urls![0]).host
        } catch {
          return ''
        }
      })(),
      urls: mirror.urls as string[],
    }))

  const complete = candidates.filter((mirror) => mirror.urls.length >= episodeCount)
  const pool = complete.length > 0 ? complete : candidates
  if (pool.length === 0) return null

  const own = pool.find((mirror) => OWN_HOST.test(mirror.host))
  return own ?? pool[0]
}

export async function ensureEpisodes(
  dramaId: string,
  refresh = false,
): Promise<Array<{ number: number; host: string; url: string }> | null> {
  const [row] = await db
    .select({
      id: dramas.id,
      sourceId: dramas.sourceId,
      episodeCount: dramas.episodeCount,
    })
    .from(dramas)
    .where(eq(dramas.id, dramaId))
    .limit(1)
  if (!row) return null

  const cached = await db
    .select({ number: dramaEpisodes.number, host: dramaEpisodes.host, url: dramaEpisodes.url })
    .from(dramaEpisodes)
    .where(eq(dramaEpisodes.dramaId, dramaId))
    .orderBy(asc(dramaEpisodes.number))

  if (!refresh && cached.length >= row.episodeCount) return cached

  const response = await fetchUpstream(`/api/eps/${row.sourceId}`, 'application/json')
  if (response?.ok) {
    try {
      const mirrors = (await response.json()) as Mirror[]
      const mirror = Array.isArray(mirrors) ? pickMirror(mirrors, row.episodeCount) : null
      if (mirror) {
        const rows = mirror.urls.slice(0, row.episodeCount).map((url, index) => ({
          dramaId,
          number: index + 1,
          host: mirror.host,
          url,
        }))
        if (rows.length > 0) {
          await db.delete(dramaEpisodes).where(eq(dramaEpisodes.dramaId, dramaId))
          const CHUNK = 40
          for (let offset = 0; offset < rows.length; offset += CHUNK) {
            await db.insert(dramaEpisodes).values(rows.slice(offset, offset + CHUNK))
          }
          return rows.map((item) => ({ number: item.number, host: item.host, url: item.url }))
        }
      }
    } catch (error) {
      console.error('[v0] Could not parse DramaBee episode list:', dramaId, error)
    }
  }

  return cached.length > 0 ? cached : null
}
