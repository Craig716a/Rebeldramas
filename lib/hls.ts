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

// Time allowed for a mirror to start responding; once headers arrive the body
// streams to the viewer without a timer so slow mobile clients are not cut off.
const MEDIA_HEADER_TIMEOUT_MS = 12000
const TRANSIENT_STATUSES = new Set([408, 425, 429, 500, 502, 503, 504])

/**
 * Some mirrors sit behind a bot wall that rejects datacenter IPs outright. Those
 * requests fail with 403 from the server but still work from a viewer's browser.
 */
export function isBlockedFromServer(status: number): boolean {
  return status === 403 || status === 451
}

/**
 * Fetches a playlist or segment from a mirror. The referrer is tried first because
 * origin mirrors require it, then dropped because CDN mirrors reject it. A second
 * pass retries timeouts, 5xx and 429 once, since mirrors intermittently throttle.
 */
export async function fetchUpstreamMedia(
  url: string,
  { range }: { range?: string | null } = {},
): Promise<Response> {
  const attempt = async (headers: Record<string, string>) => {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), MEDIA_HEADER_TIMEOUT_MS)
    try {
      return await fetch(url, {
        headers: range ? { ...headers, Range: range } : headers,
        signal: controller.signal,
        cache: 'no-store',
      })
    } finally {
      clearTimeout(timer)
    }
  }

  let rejected: Response | null = null
  let lastError: unknown = null

  for (let pass = 0; pass < 2; pass += 1) {
    let transient = false
    for (const headers of [UPSTREAM_HEADERS, CDN_HEADERS]) {
      try {
        const response = await attempt(headers)
        if (response.ok) {
          rejected?.body?.cancel().catch(() => {})
          return response
        }
        rejected?.body?.cancel().catch(() => {})
        rejected = response
        if (TRANSIENT_STATUSES.has(response.status)) transient = true
      } catch (error) {
        lastError = error
        transient = true
      }
    }
    if (!transient) break
    if (pass === 0) await new Promise((resolve) => setTimeout(resolve, 300))
  }

  if (rejected) return rejected
  throw lastError instanceof Error ? lastError : new Error(`Media request failed: ${url}`)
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

function proxyUrl(absolute: string): string {
  return `/api/hls/stream?t=${encodeURIComponent(signHlsUrl(absolute))}`
}

function resolveAgainst(url: string, baseUrl: string): string | null {
  try {
    return new URL(url, baseUrl).toString()
  } catch {
    return null
  }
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

function firstPlaylistUri(text: string, baseUrl: string): string | null {
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    return resolveAgainst(trimmed, baseUrl)
  }
  return null
}

const DIRECT_CACHE_TTL_MS = 10 * 60 * 1000
const directHostCache = new Map<string, { direct: boolean; checkedAt: number }>()

/**
 * Segments are ~500 KB each, so proxying them makes every minute watched count
 * against function egress (Fast Origin Transfer). When a mirror allows
 * cross-origin reads from a viewer's browser, the playlist hands out the
 * mirror's own URLs so segment bytes go mirror -> browser directly.
 */
export async function canStreamDirectly(sampleUrl: string, appOrigin: string): Promise<boolean> {
  let host: string
  try {
    host = new URL(sampleUrl).host
  } catch {
    return false
  }
  const cached = directHostCache.get(host)
  if (cached && Date.now() - cached.checkedAt < DIRECT_CACHE_TTL_MS) return cached.direct

  let direct = false
  try {
    const response = await fetch(sampleUrl, {
      headers: { ...CDN_HEADERS, Origin: appOrigin, Referer: `${appOrigin}/`, Range: 'bytes=0-1' },
      signal: AbortSignal.timeout(8000),
      cache: 'no-store',
    })
    const allowed = response.headers.get('access-control-allow-origin')
    response.body?.cancel().catch(() => {})
    const reachable = response.status === 200 || response.status === 206
    direct = reachable && (allowed === '*' || allowed === appOrigin)
  } catch {
    direct = false
  }
  directHostCache.set(host, { direct, checkedAt: Date.now() })
  return direct
}

export async function rewritePlaylistForPlayback(
  text: string,
  baseUrl: string,
  appOrigin: string,
  { forceProxy = false } = {},
): Promise<string> {
  if (forceProxy) return rewritePlaylist(text, baseUrl)
  const sample = firstPlaylistUri(text, baseUrl)
  const direct = sample ? await canStreamDirectly(sample, appOrigin) : false
  return rewritePlaylist(text, baseUrl, { direct })
}
