const ORIGIN = 'https://dramabee.app'
export const UPSTREAM_USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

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

/**
 * Always hand segment URLs directly to the viewer's browser. Never proxy video
 * segments through this application: doing so consumes Vercel Fast Origin Transfer.
 * If the upstream host blocks browser CORS/hotlink requests, playback may fail
 * rather than silently falling back to Vercel bandwidth.
 */
export function rewritePlaylistForPlayback(text: string, baseUrl: string): string {
  return rewritePlaylist(text, baseUrl, { direct: true })
}
