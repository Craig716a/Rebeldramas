import crypto from 'node:crypto'

const ORIGIN = 'https://dramabee.app'
export const UPSTREAM_USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

const SECRET = crypto
  .createHash('sha256')
  .update(`reelora-hls:${process.env.HLS_SIGNING_SECRET ?? process.env.DATABASE_URL ?? 'local'}`)
  .digest()

const ACCEPT_LANGUAGE = 'en-US,en;q=0.9'

// Origin-hosted mirrors expect the source site as the referrer.
export const UPSTREAM_HEADERS = {
  'User-Agent': UPSTREAM_USER_AGENT,
  Referer: `${ORIGIN}/`,
  Accept: '*/*',
  'Accept-Language': ACCEPT_LANGUAGE,
}

// CDN mirrors (CloudFront) block requests that carry the source site's referrer.
const CDN_HEADERS = {
  'User-Agent': UPSTREAM_USER_AGENT,
  Accept: '*/*',
  'Accept-Language': ACCEPT_LANGUAGE,
}

const MEDIA_TIMEOUT_MS = 30000

/**
 * Some mirrors sit behind a bot wall that rejects datacenter IPs outright. Those
 * requests fail with 403 from the server but still work from a viewer's browser.
 */
export function isBlockedFromServer(status: number): boolean {
  return status === 403 || status === 451
}

/**
 * Fetches a playlist or segment from a mirror. The referrer is tried first because
 * origin mirrors require it, then dropped because CDN mirrors reject it.
 */
export async function fetchUpstreamMedia(
  url: string,
  { range }: { range?: string | null } = {},
): Promise<Response> {
  const signal = AbortSignal.timeout(MEDIA_TIMEOUT_MS)
  const attempt = (headers: Record<string, string>) =>
    fetch(url, {
      headers: range ? { ...headers, Range: range } : headers,
      signal,
      cache: 'no-store',
    })

  let rejected: Response | null = null
  for (const headers of [UPSTREAM_HEADERS, CDN_HEADERS]) {
    try {
      const response = await attempt(headers)
      if (response.ok) return response
      if (rejected) rejected.body?.cancel().catch(() => {})
      rejected = response
    } catch (error) {
      if (signal.aborted) throw error
    }
  }
  if (rejected) return rejected
  throw new Error(`Media request failed: ${url}`)
}

// myDramaWave serves one media path from every edge hostname, but only some
// edge hosts send an Access-Control-Allow-Origin grant (video-v6 and video-v81
// never do). Asking a granting sibling for the same path keeps the episode
// playing directly in the browser instead of relaying every segment through the
// Worker or dropping to the embed player.
const MYDRAMAWAVE_HOST = /^video-v\d+\.mydramawave\.com$/i
const MYDRAMAWAVE_CORS_HOSTS = [
  'video-v1.mydramawave.com',
  'video-v7.mydramawave.com',
  'video-v10.mydramawave.com',
]

// cdn*.nsstorage.space rejects cross-site requests (hotlink protection) and
// Cloudflare bot-blocks datacenter IPs, so neither our server nor a viewer's
// browser can load it. DramaBee serves the identical files from its own origin
// under /px/ with a wildcard CORS grant and Range support, which both can use.
const NSSTORAGE_HOST = /^cdn\d+\.nsstorage\.space$/i

/** Upstream URLs to try for a playlist, best first. Unrelated hosts pass through. */
export function corsPreferredMediaUrls(url: string): string[] {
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

// Mirrors that list protocol-less paths are served through DramaBee's own origin.
export function absoluteUpstreamUrl(url: string): string {
  if (url.startsWith('//')) return `https:${url}`
  if (url.startsWith('/')) return `${ORIGIN}${url}`
  if (/^https?:\/\//i.test(url)) return url
  try {
    return new URL(url, `${ORIGIN}/`).toString()
  } catch {
    return url
  }
}

function signature(encoded: string): string {
  return crypto.createHmac('sha256', SECRET).update(encoded).digest('base64url').slice(0, 22)
}

export function signHlsUrl(url: string): string {
  const encoded = Buffer.from(url, 'utf8').toString('base64url')
  return `${encoded}.${signature(encoded)}`
}

export function verifyHlsToken(token: string): string | null {
  const dot = token.lastIndexOf('.')
  if (dot <= 0) return null
  const encoded = token.slice(0, dot)
  const provided = token.slice(dot + 1)
  const expected = signature(encoded)
  if (provided.length !== expected.length) return null
  if (!crypto.timingSafeEqual(Buffer.from(provided), Buffer.from(expected))) return null
  try {
    const url = Buffer.from(encoded, 'base64url').toString('utf8')
    const parsed = new URL(url)
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null
    return parsed.toString()
  } catch {
    return null
  }
}

function proxyUrl(absolute: string, native = false): string {
  const token = encodeURIComponent(signHlsUrl(absolute))
  return `/api/hls/stream?t=${token}${native ? '&native=1' : ''}`
}

function resolveAgainst(url: string, baseUrl: string): string | null {
  try {
    const resolved = new URL(url, baseUrl)
    if (resolved.protocol !== 'https:' && resolved.protocol !== 'http:') return null
    return resolved.toString()
  } catch {
    return null
  }
}

// Hosts that always answer browser fetches with a wildcard CORS grant, so a
// playlist pointing at only these needs no probing before going out direct.
function isKnownDirectMedia(url: string): boolean {
  try {
    const parsed = new URL(url)
    const host = parsed.hostname.toLowerCase()
    if (host === 'dramabee.app') return parsed.pathname.startsWith('/px/')
    return MYDRAMAWAVE_CORS_HOSTS.includes(host)
  } catch {
    return false
  }
}

function rewritePlaylistMapped(
  text: string,
  baseUrl: string,
  mapUrl: (absolute: string) => string,
): string {
  const output = text.split(/\r?\n/).map((line) => {
    const trimmed = line.trim()
    if (!trimmed) return line
    if (trimmed.startsWith('#')) {
      return line.replace(/URI="([^"]+)"/g, (_, uri: string) => {
        const absolute = resolveAgainst(uri, baseUrl)
        return absolute ? `URI="${mapUrl(absolute)}"` : `URI="${uri}"`
      })
    }
    const absolute = resolveAgainst(trimmed, baseUrl)
    return absolute ? mapUrl(absolute) : line
  })
  return output.join('\n')
}

export function rewritePlaylist(text: string, baseUrl: string, { direct = false } = {}): string {
  const lines = text.split(/\r?\n/)
  const output = lines.map((line) => {
    const trimmed = line.trim()
    if (!trimmed) return line
    if (trimmed.startsWith('#')) {
      return line.replace(/URI="([^"]+)"/g, (_, uri: string) => {
        const absolute = resolveAgainst(uri, baseUrl)
        if (!absolute) return `URI="${uri}"`
        return `URI="${direct ? absolute : proxyUrl(absolute)}"`
      })
    }
    const absolute = resolveAgainst(trimmed, baseUrl)
    if (!absolute) return line
    return direct ? absolute : proxyUrl(absolute)
  })
  return output.join('\n')
}

// ---------------------------------------------------------------------------
// Direct-playback decisions
//
// Segments are ~500 KB each, so proxying them makes every minute watched count
// against Cloudflare Workers requests and egress. When a mirror lets a viewer's
// browser read its playlists and segments cross-origin, the rewritten playlist
// hands out the mirror's own URLs so bytes go mirror -> browser directly.
//
// A mirror is only marked `proxy` when it definitively refuses browsers: a
// successful response without an Access-Control-Allow-Origin grant, or an
// explicit denial (401/403/404/410/451). Timeouts, 429 and 5xx are `unknown`
// and stay direct, so a temporary hiccup never moves an episode onto the Worker.
// A playlist with any `proxy` decision is never relayed automatically: the
// episode route answers 409 and the player opens DramaBee's embed player,
// whose requests run from the source origin and need no relay at all.
// ---------------------------------------------------------------------------

const PROBE_TIMEOUT_MS = 2500
const DIRECT_TTL_MS = 15 * 60 * 1000
const DENIED_TTL_MS = 5 * 60 * 1000
const MAX_PROBES_PER_PLAYLIST = 12
const MAX_NESTED_PLAYLIST_DEPTH = 2

type BrowserAccess = 'direct' | 'proxy' | 'unknown'
type ProbeContext = { appOrigin: string; native: boolean; budget: { remaining: number }; memo: Map<string, Promise<BrowserAccess>> }

const probeCache = new Map<string, { verdict: 'direct' | 'proxy'; expiresAt: number }>()

// Mirrors serve different policies per path (e.g. DramaBee's own /hls playlists
// omit CORS while /stv playlists allow it), so cache per directory, not per host.
function probeCacheKey(url: string, native: boolean): string {
  try {
    const parsed = new URL(url)
    const dir = parsed.pathname.slice(0, parsed.pathname.lastIndexOf('/') + 1)
    return `${native ? 'native' : 'cors'}:${parsed.origin}${dir}`
  } catch {
    return url
  }
}

function cacheLookup(url: string, native: boolean): 'direct' | 'proxy' | null {
  const key = probeCacheKey(url, native)
  const entry = probeCache.get(key)
  if (!entry) return null
  if (Date.now() > entry.expiresAt) {
    probeCache.delete(key)
    return null
  }
  return entry.verdict
}

function cacheStore(url: string, verdict: 'direct' | 'proxy', native: boolean): void {
  if (probeCache.size > 500) {
    const now = Date.now()
    for (const [key, entry] of probeCache) {
      if (now > entry.expiresAt) probeCache.delete(key)
    }
  }
  probeCache.set(probeCacheKey(url, native), {
    verdict,
    expiresAt: Date.now() + (verdict === 'direct' ? DIRECT_TTL_MS : DENIED_TTL_MS),
  })
}

function corsAllows(response: Response, appOrigin: string): boolean {
  const allowed = response.headers.get('access-control-allow-origin')?.trim()
  if (!allowed) return false
  return allowed === '*' || allowed.toLowerCase() === appOrigin.toLowerCase()
}

// Exactly the headers a viewer's browser sends for a cross-origin fetch from
// our page: the Origin header matters because several mirrors only return the
// CORS grant when it is present.
function browserProbeHeaders(appOrigin: string, range?: string): Record<string, string> {
  const headers: Record<string, string> = {
    'User-Agent': UPSTREAM_USER_AGENT,
    Accept: '*/*',
    'Accept-Language': ACCEPT_LANGUAGE,
    Origin: appOrigin,
    Referer: `${appOrigin}/`,
  }
  if (range) headers.Range = range
  return headers
}

function classifyBrowserResponse(response: Response, ctx: ProbeContext): BrowserAccess {
  if (response.status === 200 || response.status === 206) {
    if (corsAllows(response, ctx.appOrigin)) return 'direct'
    // iOS Safari's native HLS player fetches outside CORS, so a missing grant
    // does not block it; hotlink denials below still do.
    return ctx.native ? 'direct' : 'proxy'
  }
  if (
    response.status === 401 ||
    response.status === 403 ||
    response.status === 404 ||
    response.status === 410 ||
    response.status === 451
  ) {
    return 'proxy'
  }
  return 'unknown'
}

// Only a CORS decision or an access denial says something about the whole
// directory. A 404/410 is about one file, so it must not mark its neighbours.
function isDirectoryVerdict(status: number): boolean {
  return status === 200 || status === 206 || status === 401 || status === 403 || status === 451
}

async function fetchForBrowser(url: string, ctx: ProbeContext, range?: string): Promise<Response | null> {
  try {
    return await fetch(url, {
      headers: browserProbeHeaders(ctx.appOrigin, range),
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
      cache: 'no-store',
    })
  } catch {
    return null
  }
}

async function probeFileAccess(url: string, ctx: ProbeContext): Promise<BrowserAccess> {
  const cached = cacheLookup(url, ctx.native)
  if (cached) return cached
  if (ctx.budget.remaining <= 0) return 'unknown'
  ctx.budget.remaining -= 1

  const response = await fetchForBrowser(url, ctx, 'bytes=0-1')
  if (!response) return 'unknown'
  if (response.status === 416) {
    // Some servers reject range requests on tiny files; a plain read settles it.
    response.body?.cancel().catch(() => {})
    const plain = await fetchForBrowser(url, ctx)
    if (!plain) return 'unknown'
    const verdict = classifyBrowserResponse(plain, ctx)
    const cacheable = isDirectoryVerdict(plain.status)
    plain.body?.cancel().catch(() => {})
    if (verdict !== 'unknown' && cacheable) cacheStore(url, verdict, ctx.native)
    return verdict
  }
  const verdict = classifyBrowserResponse(response, ctx)
  const cacheable = isDirectoryVerdict(response.status)
  response.body?.cancel().catch(() => {})
  if (verdict !== 'unknown' && cacheable) cacheStore(url, verdict, ctx.native)
  return verdict
}

function isMasterPlaylist(text: string): boolean {
  return /^#EXT-X-STREAM-INF:/m.test(text) || /^#EXT-X-I-FRAME-STREAM-INF:/m.test(text)
}

// Every URI a playlist points at: variant/rendition playlists in a master, or
// segments plus init-map/key URIs in a media playlist.
function collectPlaylistUrls(text: string, baseUrl: string): string[] {
  const urls: string[] = []
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line) continue
    if (line.startsWith('#')) {
      for (const match of line.matchAll(/URI="([^"]+)"/g)) {
        const absolute = resolveAgainst(match[1], baseUrl)
        if (absolute) urls.push(absolute)
      }
      continue
    }
    const absolute = resolveAgainst(line, baseUrl)
    if (absolute) urls.push(absolute)
  }
  return urls
}

function representativeByDirectory(urls: string[], native: boolean): Map<string, string> {
  const representatives = new Map<string, string>()
  for (const url of urls) {
    const key = probeCacheKey(url, native)
    if (!representatives.has(key)) representatives.set(key, url)
  }
  return representatives
}

/**
 * A master playlist is handed to the browser untouched when its variant URIs
 * point straight at the mirror, so a variant is only direct when every playlist
 * and segment it references is browser-readable. Otherwise the variant is sent
 * through the stream route, which can then rewrite each of its segments
 * individually.
 */
async function inspectChildPlaylist(url: string, ctx: ProbeContext, depth: number): Promise<BrowserAccess> {
  const existing = ctx.memo.get(url)
  if (existing) return existing

  const pending = (async (): Promise<BrowserAccess> => {
    if (depth > MAX_NESTED_PLAYLIST_DEPTH) return 'unknown'
    // A previously denied directory means this playlist is blocked too. A cached
    // grant is not enough here: the variant's own segment hosts still need checking.
    if (cacheLookup(url, ctx.native) === 'proxy') return 'proxy'
    if (ctx.budget.remaining <= 0) return 'unknown'
    ctx.budget.remaining -= 1

    const response = await fetchForBrowser(url, ctx)
    if (!response) return 'unknown'
    if (response.status !== 200 && response.status !== 206) {
      const verdict = classifyBrowserResponse(response, ctx)
      const cacheable = isDirectoryVerdict(response.status)
      response.body?.cancel().catch(() => {})
      if (verdict !== 'unknown' && cacheable) cacheStore(url, verdict, ctx.native)
      return verdict
    }
    if (!ctx.native && !corsAllows(response, ctx.appOrigin)) {
      response.body?.cancel().catch(() => {})
      cacheStore(url, 'proxy', ctx.native)
      return 'proxy'
    }

    const text = await response.text()
    if (!text.trimStart().startsWith('#EXTM3U')) return 'unknown'
    const children = collectPlaylistUrls(text, url)
    if (children.length === 0) return 'direct'

    if (isMasterPlaylist(text)) {
      const verdicts = await Promise.all(children.map((child) => inspectChildPlaylist(child, ctx, depth + 1)))
      return verdicts.includes('proxy') ? 'proxy' : 'direct'
    }

    const representatives = representativeByDirectory(children, ctx.native)
    const verdicts = await Promise.all([...representatives.values()].map((child) => probeFileAccess(child, ctx)))
    return verdicts.includes('proxy') ? 'proxy' : 'direct'
  })()

  ctx.memo.set(url, pending)
  return pending
}

function applyDecisions(
  text: string,
  baseUrl: string,
  decisions: Map<string, BrowserAccess>,
  { native = false } = {},
): string {
  const lines = text.split(/\r?\n/)
  const output = lines.map((line) => {
    const trimmed = line.trim()
    if (!trimmed) return line
    if (trimmed.startsWith('#')) {
      return line.replace(/URI="([^"]+)"/g, (_, uri: string) => {
        const absolute = resolveAgainst(uri, baseUrl)
        if (!absolute) return `URI="${uri}"`
        return `URI="${decisions.get(absolute) === 'proxy' ? proxyUrl(absolute, native) : absolute}"`
      })
    }
    const absolute = resolveAgainst(trimmed, baseUrl)
    if (!absolute) return line
    return decisions.get(absolute) === 'proxy' ? proxyUrl(absolute, native) : absolute
  })
  return output.join('\n')
}

export type RewrittenPlaylist = {
  body: string
  /** True when at least one playlist entry points at the Worker proxy route. */
  proxied: boolean
}

/**
 * Rewrites a playlist so the viewer's browser fetches everything it is allowed
 * to fetch directly from the mirror. Only resources the mirror definitively
 * refuses (or an explicit `forceProxy` request) are routed through our Worker.
 */
export async function rewritePlaylistForPlayback(
  text: string,
  baseUrl: string,
  appOrigin: string,
  { forceProxy = false, native = false } = {},
): Promise<RewrittenPlaylist> {
  if (forceProxy) return { body: rewritePlaylist(text, baseUrl), proxied: true }

  const urls = collectPlaylistUrls(text, baseUrl)
  if (urls.length === 0) return { body: text, proxied: false }

  // Every entry already resolves to a mirror known to grant CORS (the /px/
  // relay or a granting myDramaWave edge), so skip the probe round-trips and
  // hand the browser direct URLs immediately.
  const preferredUrls = urls.map((url) => corsPreferredMediaUrls(url)[0])
  if (preferredUrls.every(isKnownDirectMedia)) {
    const preferred = new Map(urls.map((url, index) => [url, preferredUrls[index]]))
    return {
      body: rewritePlaylistMapped(
        text,
        baseUrl,
        (absolute) => preferred.get(absolute) ?? corsPreferredMediaUrls(absolute)[0],
      ),
      proxied: false,
    }
  }

  const ctx: ProbeContext = {
    appOrigin,
    native,
    budget: { remaining: MAX_PROBES_PER_PLAYLIST },
    memo: new Map(),
  }
  const decisions = new Map<string, BrowserAccess>()

  if (isMasterPlaylist(text)) {
    await Promise.all(
      [...new Set(urls)].map(async (url) => {
        decisions.set(url, await inspectChildPlaylist(url, ctx, 1))
      }),
    )
  } else {
    const representatives = representativeByDirectory(urls, ctx.native)
    const byDirectory = new Map<string, BrowserAccess>()
    await Promise.all(
      [...representatives].map(async ([key, url]) => {
        byDirectory.set(key, await probeFileAccess(url, ctx))
      }),
    )
    for (const url of urls) {
      decisions.set(url, byDirectory.get(probeCacheKey(url, ctx.native)) ?? 'unknown')
    }
  }

  const proxied = [...decisions.values()].some((verdict) => verdict === 'proxy')
  return { body: applyDecisions(text, baseUrl, decisions, { native }), proxied }
}
