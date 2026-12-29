import crypto from 'node:crypto'

/**
 * Ad creatives, beacons and click links are served through this app's own
 * origin. Browser ad filters block the ad network's hosts, which stops the
 * creative from loading and drops the impression beacons that bill for it.
 * Signed tokens let the proxy fetch only URLs this server handed out.
 */
const SECRET = crypto
  .createHash('sha256')
  .update(
    `reelora-ads:${process.env.ADS_SIGNING_SECRET ?? process.env.HLS_SIGNING_SECRET ?? process.env.DATABASE_URL ?? 'local'}`,
  )
  .digest()

function signature(encoded: string): string {
  return crypto.createHmac('sha256', SECRET).update(encoded).digest('base64url').slice(0, 22)
}

export function signAdTarget(target: string): string {
  const encoded = Buffer.from(target, 'utf8').toString('base64url')
  return `${encoded}.${signature(encoded)}`
}

export function verifyAdTarget(token: string | null): string | null {
  if (!token) return null
  const dot = token.lastIndexOf('.')
  if (dot <= 0) return null
  const encoded = token.slice(0, dot)
  const provided = token.slice(dot + 1)
  const expected = signature(encoded)
  if (provided.length !== expected.length) return null
  if (!crypto.timingSafeEqual(Buffer.from(provided), Buffer.from(expected))) return null
  try {
    const target = new URL(Buffer.from(encoded, 'base64url').toString('utf8'))
    if (target.protocol !== 'https:' && target.protocol !== 'http:') return null
    return target.toString()
  } catch {
    return null
  }
}

type AdProxyKind = 'media' | 'track' | 'click'

function proxyPath(kind: AdProxyKind, target: string): string {
  return `/api/ads/${kind}?t=${encodeURIComponent(signAdTarget(target))}`
}

const VAST_TAG_ROLES: Record<string, AdProxyKind> = {
  MediaFile: 'media',
  Impression: 'track',
  Tracking: 'track',
  ClickTracking: 'track',
  ClickThrough: 'click',
  Error: 'track',
}

const VAST_URL_TAGS =
  /<(MediaFile|Impression|Tracking|ClickTracking|ClickThrough|Error)(\s[^>]*)?>\s*(?:<!\[CDATA\[([\s\S]*?)\]\]>|([^<]*?))\s*<\/\1>/g

/**
 * Rewrites every URL in a VAST response to a same-origin proxy URL so the
 * player never requests an ad domain directly.
 */
export function rewriteVastUrls(xml: string): string {
  return xml.replace(
    VAST_URL_TAGS,
    (
      match: string,
      tag: string,
      attrs: string | undefined,
      cdata: string | undefined,
      plain: string | undefined,
    ) => {
      const raw = (cdata ?? plain ?? '').trim().replace(/&amp;/g, '&')
      if (!/^https?:\/\//i.test(raw)) return match
      const role = VAST_TAG_ROLES[tag]
      if (!role) return match
      const url = proxyPath(role, raw)
      const body = cdata !== undefined ? `<![CDATA[${url}]]>` : url
      return `<${tag}${attrs ?? ''}>${body}</${tag}>`
    },
  )
}
