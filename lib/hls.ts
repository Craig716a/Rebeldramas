import crypto from 'node:crypto'

const ORIGIN = 'https://dramabee.app'
export const UPSTREAM_USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

const SECRET = crypto
  .createHash('sha256')
  .update(`reelora-hls:${process.env.HLS_SIGNING_SECRET ?? process.env.DATABASE_URL ?? 'local'}`)
  .digest()

export const UPSTREAM_HEADERS = {
  'User-Agent': UPSTREAM_USER_AGENT,
  Referer: `${ORIGIN}/`,
  Accept: '*/*',
  'Accept-Language': 'en-US,en;q=0.9',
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

export function rewritePlaylist(text: string, baseUrl: string): string {
  const lines = text.split(/\r?\n/)
  const output = lines.map((line) => {
    const trimmed = line.trim()
    if (!trimmed) return line
    if (trimmed.startsWith('#')) {
      return line.replace(/URI="([^"]+)"/g, (_, uri: string) => {
        try {
          return `URI="${proxyUrl(new URL(uri, baseUrl).toString())}"`
        } catch {
          return `URI="${uri}"`
        }
      })
    }
    try {
      return proxyUrl(new URL(trimmed, baseUrl).toString())
    } catch {
      return line
    }
  })
  return output.join('\n')
}
