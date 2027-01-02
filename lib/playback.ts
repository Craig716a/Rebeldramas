import { after } from 'next/server'
import { eq, sql } from 'drizzle-orm'
import { ensureEpisodes } from './catalog'
import { getDb } from './db'
import { dramaEpisodes, dramas } from './db/schema'
import {
  absoluteUpstreamUrl,
  corsPreferredMediaUrls,
  rewritePlaylistForPlayback,
  UPSTREAM_USER_AGENT,
} from './hls'
import type { PlaybackEpisode, PlaybackMode, PlaybackPlan } from './playback-types'
import { SITE_URL } from './site'

type StoredEpisode = { number: number; host: string; url: string; playMode: string | null; playUrl: string | null; checkedAt: Date | null }

const PLAYLIST_TIMEOUT_MS = 8000
const UPDATE_CHUNK = 150

function allowsOrigin(header: string | null): boolean {
  const value = header?.trim()
  if (!value) return false
  return value === '*' || value.toLowerCase() === SITE_URL.toLowerCase()
}

function browserHeaders(): Record<string, string> {
  return {
    'User-Agent': UPSTREAM_USER_AGENT,
    Accept: '*/*',
    'Accept-Language': 'en-US,en;q=0.9',
    Origin: SITE_URL,
    Referer: `${SITE_URL}/`,
  }
}

async function probeDirectPlayback(
  episodeUrl: string,
): Promise<{ mode: PlaybackMode; preferredHost: string | null }> {
  const candidates = corsPreferredMediaUrls(absoluteUpstreamUrl(episodeUrl))

  for (const candidate of candidates) {
    try {
      const response = await fetch(candidate, {
        headers: browserHeaders(),
        signal: AbortSignal.timeout(PLAYLIST_TIMEOUT_MS),
        cache: 'no-store',
      })
      if (!response.ok || !allowsOrigin(response.headers.get('access-control-allow-origin'))) {
        response.body?.cancel().catch(() => {})
        continue
      }
      const text = await response.text()
      if (!text.trimStart().startsWith('#EXTM3U')) continue
      const { proxied } = await rewritePlaylistForPlayback(text, candidate, SITE_URL)
      if (proxied) continue
      let host: string | null = null
      try {
        host = new URL(candidate).host
      } catch {
        host = null
      }
      return { mode: 'direct', preferredHost: host }
    } catch {
      // A mirror that timed out or rejected the probe is treated as not directly playable.
    }
  }

  return { mode: 'embed', preferredHost: null }
}

function playUrlFor(rawUrl: string, mode: PlaybackMode, preferredHost: string | null): string {
  const absolute = absoluteUpstreamUrl(rawUrl)
  if (mode !== 'direct') return absolute
  const candidates = corsPreferredMediaUrls(absolute)
  if (preferredHost) {
    const matching = candidates.find((candidate) => {
      try {
        return new URL(candidate).host === preferredHost
      } catch {
        return false
      }
    })
    if (matching) return matching
  }
  return candidates[0]
}

async function loadStoredEpisodes(dramaId: string): Promise<StoredEpisode[]> {
  return getDb()
    .select({
      number: dramaEpisodes.number,
      host: dramaEpisodes.host,
      url: dramaEpisodes.url,
      playMode: dramaEpisodes.playMode,
      playUrl: dramaEpisodes.playUrl,
      checkedAt: dramaEpisodes.checkedAt,
    })
    .from(dramaEpisodes)
    .where(eq(dramaEpisodes.dramaId, dramaId))
    .orderBy(dramaEpisodes.number)
}

export async function evaluateDramaPlayback(
  dramaId: string,
  episodes: Array<{ number: number; url: string }>,
): Promise<PlaybackPlan> {
  if (episodes.length === 0) return { dramaId, episodes: [] }

  const { mode, preferredHost } = await probeDirectPlayback(episodes[0].url)
  const planned: PlaybackEpisode[] = episodes.map((episode) => ({
    number: episode.number,
    mode,
    url: playUrlFor(episode.url, mode, preferredHost),
  }))

  const db = getDb()
  for (let offset = 0; offset < planned.length; offset += UPDATE_CHUNK) {
    const chunk = planned.slice(offset, offset + UPDATE_CHUNK)
    await db.execute(sql`
      UPDATE drama_episodes AS e
      SET play_mode = ${mode},
          play_url = u.play_url,
          checked_at = now()
      FROM (
        VALUES ${sql.join(
          chunk.map((episode) => sql`(${episode.number}::int, ${episode.url ?? ''}::text)`),
          sql`, `,
        )}
      ) AS u(number, play_url)
      WHERE e.drama_id = ${dramaId} AND e.number = u.number
    `)
  }

  return { dramaId, episodes: planned }
}

export async function getPlaybackPlan(dramaId: string): Promise<PlaybackPlan | null> {
  const [drama] = await getDb()
    .select({ id: dramas.id })
    .from(dramas)
    .where(eq(dramas.id, dramaId))
    .limit(1)
  if (!drama) return null

  let stored = await loadStoredEpisodes(dramaId)
  if (stored.length === 0) {
    try {
      await ensureEpisodes(dramaId)
    } catch (error) {
      console.error('[v0] Episode extraction failed:', dramaId, error)
    }
    stored = await loadStoredEpisodes(dramaId)
  }
  if (stored.length === 0) return { dramaId, episodes: [] }

  const pending = stored.some(
    (row) => !row.checkedAt || (row.playMode !== 'direct' && row.playMode !== 'embed'),
  )
  if (pending) {
    const episodes = stored.map((row) => ({ number: row.number, url: row.url }))
    // Never make a viewer wait for the upstream CORS probe. Start with the source
    // embed immediately and persist the faster direct-play verdict after the response.
    after(async () => {
      try {
        await evaluateDramaPlayback(dramaId, episodes)
      } catch (error) {
        console.error('[v0] Background playback evaluation failed:', dramaId, error)
      }
    })
    return {
      dramaId,
      episodes: stored.map((row) => ({
        number: row.number,
        mode: 'embed',
        url: corsPreferredMediaUrls(absoluteUpstreamUrl(row.url))[0],
      })),
    }
  }

  return {
    dramaId,
    episodes: stored.map((row) => ({
      number: row.number,
      mode: row.playMode === 'direct' ? 'direct' : 'embed',
      // Stored verdicts can predate the relay for blocked CDN hosts.
      url: corsPreferredMediaUrls(row.playUrl ?? absoluteUpstreamUrl(row.url))[0],
    })),
  }
}

/** Evaluates stored episodes that have not had a playback verdict yet. */
export async function evaluatePendingPlayback(limit = 8, budgetMs = 6000): Promise<number> {
  const result = await getDb().execute(sql`
    SELECT DISTINCT e.drama_id AS id
    FROM drama_episodes e
    WHERE e.checked_at IS NULL
    LIMIT ${limit}
  `)
  const ids = (result.rows as Array<{ id: string }>).map((row) => row.id)
  const deadline = Date.now() + budgetMs
  let evaluated = 0

  for (const id of ids) {
    if (Date.now() >= deadline) break
    try {
      const stored = await loadStoredEpisodes(id)
      if (stored.length === 0) continue
      await evaluateDramaPlayback(id, stored.map((row) => ({ number: row.number, url: row.url })))
      evaluated += 1
    } catch (error) {
      console.error('[v0] Playback evaluation failed:', id, error)
    }
  }
  return evaluated
}
