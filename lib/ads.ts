export type VastAd = {
  mediaUrl: string
  mediaType: string
  durationSeconds: number
  skipAfterSeconds: number | null
  clickThrough: string | null
  clickTracking: string[]
  impressions: string[]
  errors: string[]
  tracking: Record<string, string[]>
}

const AD_TAG_URL = 'https://hdacode.com/get_data?blockID=458867&format=vast&page=https%3A%2F%2Fwww.rebeldramas.com&keywords=Mainstream%2C%20lifestyle'
const MAX_WRAPPERS = 6
const VAST_REQUEST_TIMEOUT_MS = 7_000
const VAST_ATTEMPTS = 2
const TARGET_AD_BITRATE = 1_200

function firstText(scope: Element, tagName: string): string | null {
  const value = scope.getElementsByTagName(tagName)[0]?.textContent?.trim()
  return value ? value : null
}

function allTexts(scope: Element | Document, tagName: string): string[] {
  return Array.from(scope.getElementsByTagName(tagName))
    .map((node) => node.textContent?.trim() ?? '')
    .filter(Boolean)
}

function readTracking(scope: Element | Document): Record<string, string[]> {
  const tracking: Record<string, string[]> = {}
  for (const node of Array.from(scope.getElementsByTagName('Tracking'))) {
    const event = node.getAttribute('event')
    const url = node.textContent?.trim()
    if (!event || !url) continue
    ;(tracking[event] ??= []).push(url)
  }
  return tracking
}

function mergeTracking(
  first: Record<string, string[]>,
  second: Record<string, string[]>,
): Record<string, string[]> {
  const merged: Record<string, string[]> = { ...first }
  for (const [event, urls] of Object.entries(second)) {
    merged[event] = [...(merged[event] ?? []), ...urls]
  }
  return merged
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
    .filter((candidate) => {
      if (!candidate.url) return false
      if (candidate.type.includes('mp4') || candidate.type.includes('webm')) return true
      // Some VAST tags omit the MIME type while still providing a direct MP4 URL.
      return !candidate.type && /\.mp4(?:$|[?#])/i.test(candidate.url)
    })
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
    // Honour the creative's own VAST skipoffset. If the provider does not
    // declare one, this ad is not skippable.
    const skipAfterSeconds = parseVideoTime(linear.getAttribute('skipoffset'), durationSeconds)

    return {
      mediaUrl: media.url,
      mediaType: media.type,
      durationSeconds,
      skipAfterSeconds,
      clickThrough: firstText(linear, 'ClickThrough'),
      clickTracking: allTexts(linear, 'ClickTracking'),
      impressions: allTexts(inline, 'Impression'),
      errors: allTexts(inline, 'Error'),
      tracking: readTracking(linear),
    }
  }
  return null
}

function parseXml(xml: string): Document | null {
  const document = new DOMParser().parseFromString(xml, 'text/xml')
  return document.getElementsByTagName('parsererror').length > 0 ? null : document
}

export function parseVast(xml: string): VastAd | null {
  if (typeof DOMParser === 'undefined') return null

  const document = parseXml(xml)
  if (!document) return null

  for (const inline of Array.from(document.getElementsByTagName('InLine'))) {
    const ad = readLinearAd(inline)
    if (ad) return ad
  }
  return null
}

type Inherited = Pick<VastAd, 'impressions' | 'errors' | 'clickTracking' | 'tracking'>

type TagOutcome =
  | { kind: 'xml'; xml: string; inherited: Inherited }
  | { kind: 'empty' }
  | { kind: 'blocked' }

function emptyInherited(): Inherited {
  return { impressions: [], errors: [], clickTracking: [], tracking: {} }
}

async function fetchText(url: string): Promise<string> {
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), VAST_REQUEST_TIMEOUT_MS)
  try {
    const response = await fetch(url, {
      cache: 'no-store',
      credentials: 'omit',
      signal: controller.signal,
    })
    if (!response.ok) throw new Error(`VAST request returned ${response.status}`)
    return await response.text()
  } finally {
    window.clearTimeout(timer)
  }
}

/**
 * Requests the ad straight from the visitor's browser, so ExoClick sees their
 * IP and device. Returns null if the browser cannot read the response (ad
 * blocker, CORS, timeout), so the caller can use the server backup.
 */
async function fetchBrowserVast(): Promise<TagOutcome | null> {
  const inherited = emptyInherited()
  let url = AD_TAG_URL

  try {
    for (let depth = 0; depth < MAX_WRAPPERS; depth += 1) {
      const xml = await fetchText(url)
      if (!/<VAST\b/i.test(xml)) return null
      const document = parseXml(xml)
      if (!document) return null

      const next =
        allTexts(document, 'VASTAdTagURI')[0] ?? allTexts(document, 'VASTAdTagURL')[0]
      if (!next) return { kind: 'xml', xml, inherited }

      inherited.impressions.push(...allTexts(document, 'Impression'))
      inherited.errors.push(...allTexts(document, 'Error'))
      inherited.clickTracking.push(...allTexts(document, 'ClickTracking'))
      inherited.tracking = mergeTracking(inherited.tracking, readTracking(document))
      url = new URL(next, url).toString()
    }
  } catch {
    return null
  }
  return null
}

export type InterstitialAdResult =
  | { status: 'ad'; ad: VastAd }
  | { status: 'empty' }
  | { status: 'blocked' }

async function fetchServerVast(): Promise<VastAd | null> {
  try {
    const controller = new AbortController()
    const timer = window.setTimeout(() => controller.abort(), VAST_REQUEST_TIMEOUT_MS)
    let xml: string
    try {
      const response = await fetch('/api/player/vast', {
        cache: 'no-store',
        credentials: 'same-origin',
        signal: controller.signal,
      })
      if (!response.ok) return null
      xml = await response.text()
    } finally {
      window.clearTimeout(timer)
    }
    if (!/<VAST\b/i.test(xml)) return null
    return parseVast(xml)
  } catch {
    return null
  }
}

export async function loadInterstitialAd(): Promise<InterstitialAdResult> {
  if (typeof window === 'undefined') return { status: 'empty' }

  let reachedProvider = false
  let sawBlocked = false

  for (let attempt = 0; attempt < VAST_ATTEMPTS; attempt += 1) {
    const outcome = await fetchBrowserVast()
    if (!outcome) {
      sawBlocked = true
      continue
    }
    if (outcome.kind === 'xml') {
      reachedProvider = true
      const ad = parseVast(outcome.xml)
      if (ad) {
        const { inherited } = outcome
        return {
          status: 'ad',
          ad: {
            ...ad,
            impressions: [...inherited.impressions, ...ad.impressions],
            errors: [...inherited.errors, ...ad.errors],
            clickTracking: [...inherited.clickTracking, ...ad.clickTracking],
            tracking: mergeTracking(inherited.tracking, ad.tracking),
          },
        }
      }
    } else if (outcome.kind === 'empty') {
      reachedProvider = true
    } else {
      sawBlocked = true
    }
    if (attempt < VAST_ATTEMPTS - 1) {
      await new Promise((resolve) => window.setTimeout(resolve, 250))
    }
  }

  // The browser request can be blocked by provider CORS rules. Retry through
  // our same-origin route, which fetches the VAST document server-side.
  const serverAd = await fetchServerVast()
  if (serverAd) return { status: 'ad', ad: serverAd }

  return !reachedProvider && sawBlocked ? { status: 'blocked' } : { status: 'empty' }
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
  // Beacons come from the visitor's own browser. A plain image beacon still
  // fires when the ad overlay unmounts right after playback begins.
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

function ping(urls: string[], errorCode?: string) {
  for (const raw of urls) {
    try {
      track(expandMacros(raw, errorCode))
    } catch {
      // Tracking beacons are best-effort and must never interrupt playback.
    }
  }
}

export function reportAdImpression(ad: VastAd) {
  ping(ad.impressions)
}

export function reportAdEvent(ad: VastAd, event: string) {
  ping(ad.tracking[event] ?? [])
}

export function reportAdClick(ad: VastAd) {
  ping(ad.clickTracking)
}

export function reportAdError(ad: VastAd, code = '405') {
  ping(ad.errors, code)
}
