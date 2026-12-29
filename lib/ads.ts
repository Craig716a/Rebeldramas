export type VastAd = {
  mediaUrl: string
  mediaType: string
  durationSeconds: number
  skipAfterSeconds: number | null
  clickThrough: string | null
  impressions: string[]
  errors: string[]
  tracking: Record<string, string[]>
}

const VAST_ENDPOINT = '/api/ads/vast'
const VAST_TAG_ENDPOINT = '/api/ads/tag'
const VAST_REQUEST_TIMEOUT_MS = 7_000
const VAST_ATTEMPTS = 2
const DEFAULT_SKIP_AFTER_SECONDS = 5
// The creative streams through our own server, so a mid-bitrate MP4 keeps the
// ad crisp on phones without burning function egress on a 1080p file.
const TARGET_AD_BITRATE = 1_200

function firstText(scope: Element, tagName: string): string | null {
  const value = scope.getElementsByTagName(tagName)[0]?.textContent?.trim()
  return value ? value : null
}

function allTexts(scope: Element, tagName: string): string[] {
  return Array.from(scope.getElementsByTagName(tagName))
    .map((node) => node.textContent?.trim() ?? '')
    .filter(Boolean)
}

function parseVideoTime(raw: string | null, durationSeconds = 0): number | null {
  if (!raw) return null
  const value = raw.trim()

  if (value.endsWith('%')) {
    const percent = Number.parseFloat(value.slice(0, -1))
    if (!Number.isFinite(percent) || durationSeconds <= 0) return null
    return (durationSeconds * Math.min(Math.max(percent, 0), 100)) / 100
  }

  const parts = value.split(':').map((part) => Number.parseFloat(part))
  if (parts.length === 0 || parts.some((part) => !Number.isFinite(part))) return null
  return parts.reduce((total, part) => total * 60 + part, 0)
}

function pickMediaFile(linear: Element): { url: string; type: string } | null {
  const parsed = Array.from(linear.getElementsByTagName('MediaFile'))
    .map((node) => ({
      url: node.textContent?.trim() ?? '',
      type: (node.getAttribute('type') ?? '').toLowerCase(),
      bitrate: Number.parseFloat(node.getAttribute('bitrate') ?? '') || 0,
    }))
    .filter(
      (candidate) =>
        candidate.url && (candidate.type.includes('mp4') || candidate.type.includes('webm')),
    )
  if (parsed.length === 0) return null

  const candidates = parsed.filter((candidate) => candidate.type.includes('mp4'))
  if (candidates.length === 0) {
    return { url: parsed[0].url, type: parsed[0].type }
  }

  const closest = [...candidates].sort(
    (a, b) => Math.abs(a.bitrate - TARGET_AD_BITRATE) - Math.abs(b.bitrate - TARGET_AD_BITRATE),
  )[0]
  return { url: closest.url, type: closest.type }
}

function readLinearAd(inline: Element): VastAd | null {
  for (const linear of Array.from(inline.getElementsByTagName('Linear'))) {
    const media = pickMediaFile(linear)
    if (!media) continue

    const durationSeconds = parseVideoTime(firstText(linear, 'Duration')) ?? 30
    const skipAfterSeconds =
      parseVideoTime(linear.getAttribute('skipoffset'), durationSeconds) ??
      Math.min(durationSeconds, DEFAULT_SKIP_AFTER_SECONDS)

    const tracking: Record<string, string[]> = {}
    for (const node of Array.from(linear.getElementsByTagName('Tracking'))) {
      const event = node.getAttribute('event')
      const url = node.textContent?.trim()
      if (!event || !url) continue
      ;(tracking[event] ??= []).push(url)
    }

    return {
      mediaUrl: media.url,
      mediaType: media.type,
      durationSeconds,
      skipAfterSeconds,
      clickThrough: firstText(linear, 'ClickThrough'),
      impressions: allTexts(inline, 'Impression'),
      errors: allTexts(inline, 'Error'),
      tracking,
    }
  }
  return null
}

export function parseVast(xml: string): VastAd | null {
  if (typeof DOMParser === 'undefined') return null

  const document = new DOMParser().parseFromString(xml, 'text/xml')
  if (document.getElementsByTagName('parsererror').length > 0) return null

  for (const inline of Array.from(document.getElementsByTagName('InLine'))) {
    const ad = readLinearAd(inline)
    if (ad) return ad
  }
  return null
}

let tagUrlPromise: Promise<string | null> | null = null

function loadVastTagUrl(): Promise<string | null> {
  if (!tagUrlPromise) {
    tagUrlPromise = fetch(VAST_TAG_ENDPOINT, { cache: 'no-store' })
      .then((response) => (response.ok ? response.json() : null))
      .then((payload: { tagUrl?: unknown } | null) =>
        typeof payload?.tagUrl === 'string' && payload.tagUrl ? payload.tagUrl : null,
      )
      .catch(() => {
        tagUrlPromise = null
        return null
      })
  }
  return tagUrlPromise
}

/**
 * The tag is requested straight from the visitor's browser so HilltopAds sees
 * their real IP and attributes the impression to them. The tag endpoint sends
 * `Access-Control-Allow-Origin: *`, so a CORS fetch can read the XML.
 */
async function fetchDirectVastXmlOnce(): Promise<string | null> {
  const tagUrl = await loadVastTagUrl()
  if (!tagUrl) return null

  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), VAST_REQUEST_TIMEOUT_MS)
  try {
    const response = await fetch(tagUrl, {
      mode: 'cors',
      credentials: 'omit',
      cache: 'no-store',
      headers: { Accept: 'application/xml, text/xml, */*' },
      signal: controller.signal,
    })
    if (!response.ok) {
      response.body?.cancel().catch(() => {})
      return null
    }
    const xml = await response.text()
    return xml.includes('<VAST') ? xml : null
  } catch {
    return null
  } finally {
    window.clearTimeout(timer)
  }
}

async function fetchVastXmlFromServerOnce(): Promise<string | null> {
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), VAST_REQUEST_TIMEOUT_MS)

  try {
    const response = await fetch(`${VAST_ENDPOINT}?_=${Date.now()}`, {
      cache: 'no-store',
      signal: controller.signal,
    })
    if (!response.ok) return null
    return await response.text()
  } catch {
    return null
  } finally {
    window.clearTimeout(timer)
  }
}

function hasInlineAd(xml: string | null): xml is string {
  return Boolean(xml && xml.includes('<VAST') && /<InLine[\s>]/i.test(xml))
}

/**
 * Prefer a browser-side tag request for clean impression attribution. If the
 * visitor's ad blocker or network stops it, fall back to the first-party VAST
 * proxy so the creative still plays (media and click-through stay proxied).
 * Ad tags rotate creatives per request, so retry before falling back to no ad.
 */
async function fetchVastXml(): Promise<string | null> {
  for (let attempt = 0; attempt < VAST_ATTEMPTS; attempt += 1) {
    const xml = await fetchDirectVastXmlOnce()
    if (hasInlineAd(xml)) return xml
    if (attempt < VAST_ATTEMPTS - 1) {
      await new Promise((resolve) => window.setTimeout(resolve, 250))
    }
  }

  for (let attempt = 0; attempt < VAST_ATTEMPTS; attempt += 1) {
    const xml = await fetchVastXmlFromServerOnce()
    if (hasInlineAd(xml)) return xml
    if (attempt < VAST_ATTEMPTS - 1) {
      await new Promise((resolve) => window.setTimeout(resolve, 250))
    }
  }
  return null
}

export async function fetchEpisodeInterstitialAd(): Promise<VastAd | null> {
  if (typeof window === 'undefined') return null

  const xml = await fetchVastXml()
  if (!xml || !xml.trim()) return null

  try {
    return parseVast(xml)
  } catch {
    return null
  }
}

const PIXEL_LIFETIME_MS = 15_000
const pendingPixels = new Set<HTMLImageElement>()

function expandMacros(rawUrl: string, errorCode?: string): string {
  const cacheBuster = `${Date.now()}${Math.floor(Math.random() * 1000)}`
  let url = rawUrl
  if (errorCode) url = url.replace(/\[ERRORCODE\]|%5BERRORCODE%5D/gi, errorCode)
  return url
    .replace(/\[CACHEBUSTING\]|%5BCACHEBUSTING%5D/gi, cacheBuster)
    .replace(/\[RANDOM\]|%5BRANDOM%5D/gi, cacheBuster)
    .replace(/\[TIMESTAMP\]|%5BTIMESTAMP%5D/gi, String(Date.now()))
}

function track(url: string) {
  if (typeof window === 'undefined') return
  // HilltopAds counts an impression only when the beacon is requested by the
  // visitor's own browser (their IP, cookies and headers). A plain image
  // beacon behaves like a classic VAST pixel and still fires when the ad
  // overlay unmounts right after playback begins.
  const pixel = new Image()
  // Keep a reference until the request settles; mobile WebKit/Blink can
  // collect an unreferenced Image and cancel its in-flight request.
  pendingPixels.add(pixel)
  const release = () => {
    pendingPixels.delete(pixel)
  }
  pixel.onload = release
  pixel.onerror = release
  window.setTimeout(release, PIXEL_LIFETIME_MS)
  pixel.src = url
}

function ping(label: string, urls: string[], errorCode?: string) {
  for (const raw of urls) {
    try {
      const url = expandMacros(raw, errorCode)
      console.log(`[v0] Ad beacon fired (${label}):`, url)
      track(url)
    } catch {
      // Tracking beacons are best-effort and must never interrupt playback.
    }
  }
}

export function reportAdImpression(ad: VastAd) {
  ping('impression', ad.impressions)
}

export function reportAdEvent(ad: VastAd, event: string) {
  ping(`event:${event}`, ad.tracking[event] ?? [])
}

export function reportAdError(ad: VastAd, code = '405') {
  ping('error', ad.errors, code)
}
