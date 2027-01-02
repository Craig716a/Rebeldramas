/*
 * Extracts every drama's episode list and its playback verdict into Postgres
 * so playback plays straight from the stored media URL in the viewer's browser
 * (no Worker requests for video). Safe to re-run: work already stored is skipped.
 *
 *   node scripts/extract-dramas.mjs                 # episodes + playback verdicts
 *   node scripts/extract-dramas.mjs --episodes-only
 *   node scripts/extract-dramas.mjs --playback-only
 *   node scripts/extract-dramas.mjs --limit=50
 */
import fs from 'node:fs'
import path from 'node:path'
import pg from 'pg'

const ORIGIN = 'https://dramabee.app'
const APP_ORIGIN = 'https://rebeldramas.com'
const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
const OWN_HOST = /^(dramabee\.app|v\.739205\d+\.xyz)$/i
const MYDRAMAWAVE_HOST = /^video-v\d+\.mydramawave\.com$/i
const MYDRAMAWAVE_CORS_HOSTS = [
  'video-v1.mydramawave.com',
  'video-v7.mydramawave.com',
  'video-v10.mydramawave.com',
]

const CONCURRENCY = Math.max(1, Number(process.env.EXTRACT_CONCURRENCY ?? 8))
const PLAYLIST_TIMEOUT_MS = 9000
const PROBE_TIMEOUT_MS = 6000
const MAX_PROBES_PER_DRAMA = 14
const TRAVERSED_DENIED = new Set()

function loadEnv() {
  if (process.env.PRISMA_DATABASE_URL || process.env.DATABASE_URL) return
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

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

function absoluteUpstreamUrl(url) {
  if (url.startsWith('//')) return `https:${url}`
  if (url.startsWith('/')) return `${ORIGIN}${url}`
  if (/^https?:\/\//i.test(url)) return url
  try {
    return new URL(url, `${ORIGIN}/`).toString()
  } catch {
    return url
  }
}

// cdn*.nsstorage.space rejects cross-site requests (hotlink protection) and
// Cloudflare bot-blocks datacenter IPs, so neither the app server nor a
// viewer's browser can load it. DramaBee serves the identical files from its
// own origin under /px/ with a wildcard CORS grant and Range support.
const NSSTORAGE_HOST = /^cdn\d+\.nsstorage\.space$/i

function corsPreferredMediaUrls(url) {
  try {
    const parsed = new URL(url)
    if (NSSTORAGE_HOST.test(parsed.hostname)) {
      const relayed = `${ORIGIN}/px/${parsed.host}${parsed.pathname}${parsed.search}`
      return [relayed, parsed.toString()]
    }
    if (!MYDRAMAWAVE_HOST.test(parsed.hostname)) return [url]
    const current = parsed.hostname.toLowerCase()
    const siblings = MYDRAMAWAVE_CORS_HOSTS.filter((host) => host !== current).map((host) => {
      const swapped = new URL(parsed)
      swapped.hostname = host
      return swapped.toString()
    })
    return MYDRAMAWAVE_CORS_HOSTS.includes(current)
      ? [parsed.toString(), ...siblings]
      : [...siblings, parsed.toString()]
  } catch {
    return [url]
  }
}

function hostOf(url) {
  try {
    return new URL(url).host
  } catch {
    return ''
  }
}

async function fetchJson(url) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const response = await fetch(url, {
        headers: {
          'User-Agent': UA,
          Accept: 'application/json',
          'Accept-Language': 'en-US,en;q=0.9',
          Referer: `${ORIGIN}/`,
          Origin: ORIGIN,
        },
        signal: AbortSignal.timeout(15000),
      })
      if (response.status === 429 || response.status >= 500) {
        await sleep(1200 * (attempt + 1))
        continue
      }
      if (!response.ok) return null
      return await response.json()
    } catch {
      await sleep(600 * (attempt + 1))
    }
  }
  return null
}

function pickMirror(mirrors) {
  if (!Array.isArray(mirrors)) return null
  const candidates = mirrors
    .filter((mirror) => mirror && Array.isArray(mirror.urls) && mirror.urls.length > 0)
    .map((mirror) => {
      const urls = mirror.urls.filter((url) => typeof url === 'string' && url.length > 0)
      return { host: mirror.host ?? hostOf(urls[0] ?? ''), urls }
    })
    .filter((mirror) => mirror.urls.length > 0)
  if (candidates.length === 0) return null
  const longest = Math.max(...candidates.map((mirror) => mirror.urls.length))
  const pool = candidates.filter((mirror) => mirror.urls.length === longest)
  return pool.find((mirror) => OWN_HOST.test(mirror.host)) ?? pool[0]
}

async function loadUpstreamEpisodes(sourceId) {
  const mirrors = await fetchJson(`${ORIGIN}/api/eps/${sourceId}`)
  const mirror = pickMirror(mirrors)
  if (!mirror) return []
  return mirror.urls.map((url, index) => ({ number: index + 1, host: mirror.host, url }))
}

// ---------------------------------------------------------------------------
// Browser-readability probing (mirrors the logic in lib/playback.ts)
// ---------------------------------------------------------------------------

async function fetchAsBrowser(url, { range, timeout = PROBE_TIMEOUT_MS } = {}) {
  const headers = {
    'User-Agent': UA,
    Accept: '*/*',
    'Accept-Language': 'en-US,en;q=0.9',
    Origin: APP_ORIGIN,
    Referer: `${APP_ORIGIN}/`,
  }
  if (range) headers.Range = range
  return fetch(url, { headers, signal: AbortSignal.timeout(timeout), redirect: 'follow' })
}

function allowsOrigin(header) {
  const value = (header ?? '').trim()
  if (!value) return false
  return value === '*' || value.toLowerCase() === APP_ORIGIN
}

function resolveUrl(uri, base) {
  try {
    const resolved = new URL(uri, base)
    if (resolved.protocol !== 'https:' && resolved.protocol !== 'http:') return null
    return resolved.toString()
  } catch {
    return null
  }
}

function playlistPrefixKey(url) {
  try {
    const parsed = new URL(url)
    const segments = parsed.pathname.split('/').filter(Boolean)
    // Relayed mirrors live under /px/<mirror host>/..., so key on the mirror.
    const depth = segments[0] === 'px' ? 2 : 1
    return `${parsed.origin}/${segments.slice(0, depth).join('/')}/`
  } catch {
    return url
  }
}

function collectPlaylistUrls(text, baseUrl) {
  const urls = []
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line) continue
    if (line.startsWith('#')) {
      for (const match of line.matchAll(/URI="([^"]+)"/g)) {
        const resolved = resolveUrl(match[1], baseUrl)
        if (resolved) urls.push(resolved)
      }
      continue
    }
    const resolved = resolveUrl(line, baseUrl)
    if (resolved) urls.push(resolved)
  }
  return urls
}

function isMasterPlaylist(text) {
  return /^#EXT-X-STREAM-INF:/m.test(text) || /^#EXT-X-I-FRAME-STREAM-INF:/m.test(text)
}

function directoryKey(url) {
  try {
    const parsed = new URL(url)
    return `${parsed.origin}${parsed.pathname.slice(0, parsed.pathname.lastIndexOf('/') + 1)}`
  } catch {
    return url
  }
}

async function probeFile(url) {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      let response = await fetchAsBrowser(url, { range: 'bytes=0-1' })
      if (response.status === 416) {
        response.body?.cancel().catch(() => {})
        response = await fetchAsBrowser(url)
      }
      const ok = (response.status === 200 || response.status === 206) && allowsOrigin(response.headers.get('access-control-allow-origin'))
      response.body?.cancel().catch(() => {})
      return ok
    } catch {
      if (attempt === 1) return false
    }
  }
  return false
}

async function checkPlaylistDirect(url, budget, depth = 0) {
  let response
  try {
    response = await fetchAsBrowser(url, { timeout: PLAYLIST_TIMEOUT_MS })
  } catch {
    return false
  }
  if (!response.ok) {
    response.body?.cancel().catch(() => {})
    return false
  }
  if (!allowsOrigin(response.headers.get('access-control-allow-origin'))) {
    TRAVERSED_DENIED.add(playlistPrefixKey(url))
    response.body?.cancel().catch(() => {})
    return false
  }
  const text = await response.text()
  if (!text.trimStart().startsWith('#EXTM3U')) return false

  const children = collectPlaylistUrls(text, url)
  if (children.length === 0) return true
  if (depth > 2) return false

  if (isMasterPlaylist(text)) {
    const unique = [...new Set(children)].slice(0, 8)
    for (const child of unique) {
      if (!(await checkPlaylistDirect(child, budget, depth + 1))) return false
    }
    return true
  }

  const representatives = new Map()
  for (const child of children) {
    const key = directoryKey(child)
    if (!representatives.has(key)) representatives.set(key, child)
  }
  const sample = [...representatives.values()].slice(0, MAX_PROBES_PER_DRAMA)
  for (const child of sample) {
    if (budget.remaining <= 0) return false
    budget.remaining -= 1
    if (!(await probeFile(child))) return false
  }
  return true
}

async function probeDirectPlayback(episodeUrl) {
  const candidates = corsPreferredMediaUrls(absoluteUpstreamUrl(episodeUrl))
  for (const candidate of candidates) {
    if (TRAVERSED_DENIED.has(playlistPrefixKey(candidate))) continue
    const budget = { remaining: MAX_PROBES_PER_DRAMA }
    if (await checkPlaylistDirect(candidate, budget)) {
      return { mode: 'direct', preferredHost: hostOf(candidate) }
    }
  }
  return { mode: 'embed', preferredHost: null }
}

function playUrlFor(rawUrl, mode, preferredHost) {
  const absolute = absoluteUpstreamUrl(rawUrl)
  if (mode !== 'direct') return absolute
  const candidates = corsPreferredMediaUrls(absolute)
  if (preferredHost) {
    const matching = candidates.find((candidate) => hostOf(candidate) === preferredHost)
    if (matching) return matching
  }
  return candidates[0]
}

// ---------------------------------------------------------------------------

async function runPool(items, worker) {
  let cursor = 0
  const runners = Array.from({ length: Math.min(CONCURRENCY, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor++
      await worker(items[index], index)
    }
  })
  await Promise.all(runners)
}

async function ensureColumns(db) {
  await db.query(`
    ALTER TABLE drama_episodes ADD COLUMN IF NOT EXISTS play_mode text;
    ALTER TABLE drama_episodes ADD COLUMN IF NOT EXISTS play_url text;
    ALTER TABLE drama_episodes ADD COLUMN IF NOT EXISTS checked_at timestamptz;
  `)
}

async function extractEpisodes(db, limit) {
  const pending = (
    await db.query(
      `SELECT d.id, d.source_id
       FROM dramas d
       LEFT JOIN drama_episodes e ON e.drama_id = d.id
       WHERE e.drama_id IS NULL
       ORDER BY d.featured_rank ASC
       ${limit ? `LIMIT ${Number(limit)}` : ''}`,
    )
  ).rows
  console.log(`[episodes] ${pending.length} dramas missing episode lists`)
  let done = 0
  let stored = 0
  let failed = 0
  const startedAt = Date.now()

  await runPool(pending, async (row) => {
    try {
      const episodes = await loadUpstreamEpisodes(Number(row.source_id))
      if (episodes.length > 0) {
        await db.query(
          `INSERT INTO drama_episodes (drama_id, number, host, url, fetched_at)
           SELECT $1, u.number, u.host, u.url, now()
           FROM unnest($2::int[], $3::text[], $4::text[]) AS u(number, host, url)
           ON CONFLICT (drama_id, number) DO UPDATE SET
             host = EXCLUDED.host,
             url = EXCLUDED.url,
             fetched_at = now(),
             play_mode = NULL,
             play_url = NULL,
             checked_at = NULL`,
          [row.id, episodes.map((e) => e.number), episodes.map((e) => e.host), episodes.map((e) => e.url)],
        )
        await db.query(`DELETE FROM drama_episodes WHERE drama_id = $1 AND number > $2`, [
          row.id,
          episodes.length,
        ])
        await db.query(
          `UPDATE dramas SET episode_count = $2 WHERE id = $1 AND episode_count <> $2`,
          [row.id, episodes.length],
        )
        stored += 1
      }
    } catch (error) {
      failed += 1
      console.error(`[episodes] ${row.id} failed: ${error.message}`)
    }
    done += 1
    if (done % 100 === 0 || done === pending.length) {
      const rate = done / Math.max(1, (Date.now() - startedAt) / 1000)
      console.log(
        `[episodes] ${done}/${pending.length} processed, ${stored} stored, ${failed} failed (${rate.toFixed(1)}/s)`,
      )
    }
  })
  return stored
}

async function extractPlayback(db, limit) {
  const pending = (
    await db.query(
      `SELECT DISTINCT d.id
       FROM dramas d
       JOIN drama_episodes e ON e.drama_id = d.id AND e.checked_at IS NULL
       ORDER BY d.id ASC
       ${limit ? `LIMIT ${Number(limit)}` : ''}`,
    )
  ).rows
  console.log(`[playback] ${pending.length} dramas need a playback verdict`)
  let done = 0
  let direct = 0
  let embed = 0
  const startedAt = Date.now()

  await runPool(pending, async (row) => {
    try {
      const episodes = (
        await db.query(
          `SELECT number, url FROM drama_episodes WHERE drama_id = $1 ORDER BY number ASC`,
          [row.id],
        )
      ).rows
      if (episodes.length > 0) {
        const { mode, preferredHost } = await probeDirectPlayback(episodes[0].url)
        const playUrls = episodes.map((episode) => playUrlFor(episode.url, mode, preferredHost))
        await db.query(
          `UPDATE drama_episodes AS e
           SET play_mode = $3, play_url = u.play_url, checked_at = now()
           FROM unnest($1::int[], $2::text[]) AS u(number, play_url)
           WHERE e.drama_id = $4 AND e.number = u.number`,
          [episodes.map((e) => e.number), playUrls, mode, row.id],
        )
        if (mode === 'direct') direct += 1
        else embed += 1
      }
    } catch (error) {
      console.error(`[playback] ${row.id} failed: ${error.message}`)
    }
    done += 1
    if (done % 100 === 0 || done === pending.length) {
      const rate = done / Math.max(1, (Date.now() - startedAt) / 1000)
      console.log(
        `[playback] ${done}/${pending.length} evaluated, ${direct} direct, ${embed} embed (${rate.toFixed(1)}/s)`,
      )
    }
  })
  return { direct, embed }
}

async function main() {
  loadEnv()
  const databaseUrl = process.env.PRISMA_DATABASE_URL ?? process.env.DATABASE_URL
  if (!databaseUrl) throw new Error('PRISMA_DATABASE_URL or DATABASE_URL is missing')
  const args = process.argv.slice(2)
  const episodesOnly = args.includes('--episodes-only')
  const playbackOnly = args.includes('--playback-only')
  const limitArg = args.find((arg) => arg.startsWith('--limit='))
  const limit = limitArg ? Number(limitArg.split('=')[1]) : 0

  const db = new pg.Pool({ connectionString: databaseUrl, max: CONCURRENCY + 3 })
  await ensureColumns(db)

  if (!playbackOnly) await extractEpisodes(db, limit)
  if (!episodesOnly) await extractPlayback(db, limit)

  const summary = (
    await db.query(`SELECT
      count(*)::int AS dramas,
      count(*) FILTER (WHERE play_mode = 'direct')::int AS direct_rows,
      count(*) FILTER (WHERE play_mode = 'embed')::int AS embed_rows,
      count(*) FILTER (WHERE checked_at IS NULL)::int AS pending_rows
      FROM drama_episodes`)
  ).rows[0]
  console.log('[summary]', JSON.stringify(summary))
  await db.end()
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
