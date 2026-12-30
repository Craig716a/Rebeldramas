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

const CONFIG_ENDPOINT = '/api/player/config'
const VAST_REQUEST_TIMEOUT_MS = 7_000
const VAST_ATTEMPTS = 2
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
    .filter((candidate) => {
      if (!candidate.url) return false
      if (candidate.type.includes('mp4') || candidate.type.includes('webm')) return true
      // Some VAST tags omit the MIME type while still providing a direct MP4 URL.
      return !candidate.type && /\\.mp4(?:$|[?#])/i.test(candidate.url)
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
      clickTracking: allTexts(linear, 'ClickTracking'),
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

let configPromise: Promise<string | null> | null = null

function loadVastTagUrl(): Promise<string | null> {
  if (!configPromise) {
    configPromise = fetch(CONFIG_ENDPOINT, { cache: 'no-store' })
      .then((response) => (response.ok ? response.json() : null))
      .then((payload: { tagUrl?: unknown } | null) =>
        typeof payload?.tagUrl === 'string' && payload.tagUrl ? payload.tagUrl : null,
      )
      .catch(() => {
        configPromise = null
        return null
      })
  }
  return configPromise
}

type TagOutcome = { kind: 'xml'; xml: string; inherited: Partial<Pick<VastAd, 'impressions' | 'errors' | 'clickTracking' | 'tracking'>> } | { kind: 'empty' } | { kind: 'blocked' }

function wrapperTarget(xml: string): { url: string; inherited: TagOutcome extends { kind: 'xml'; inherited: infer I } ? I : never } | null {
  if (typeof DOMParser === 'undefined') return null
  const document = new DOMParser().parseFromString(xml, 'text/xml')
  if (document.getElementsByTagName('parsererror').length > 0) return null
  const wrapper = document.getElementsByTagName('Wrapper')[0]
  if (!wrapper) return null
  const url = firstText(wrapper, 'VASTAdTagURI') ?? firstText(wrapper, 'VASTAdTagURL')
  if (!url) return null
  const tracking: Record<string, string[]> = {}
  for (const node of Array.from(wrapper.getElementsByTagName('Tracking'))) {
    const event = node.getAttribute('event')
    const value = node.textContent?.trim()
    if (event && value) (tracking[event] ??= []).push(value)
  }
  return {
    url,
    inherited: {
      impressions: allTexts(wrapper, 'Impression'),
      errors: allTexts(wrapper, 'Error'),
      clickTracking: allTexts(wrapper, 'ClickTracking'),
      tracking,
    },
  }
}

function mergeInherited(
  outer: TagOutcome extends { kind: 'xml'; inherited: infer I } ? I : never,
  inner: TagOutcome extends { kind: 'xml'; inherited: infer I } ? I : never,
) {
  const tracking: Record<string, string[]> = { ...(outer.tracking ?? {}) }
  for (const [event, urls] of Object.entries(inner.tracking ?? {})) {
    tracking[event] = [...(tracking[event] ?? []), ...urls]
  }
  return {
    impressions: [...(outer.impressions ?? []), ...(inner.impressions ?? [])],
    errors: [...(outer.errors ?? []), ...(inner.errors ?? [])],
    clickTracking: [...(outer.clickTracking ?? []), ...(inner.clickTracking ?? [])],
    tracking,
  }
}

/**
 * Request the VAST tag in the visitor's browser. Resolve standard VAST wrappers
 * here as well: many ad servers return a Wrapper first and the playable InLine
 * creative from a second tag URL.
 */
async function fetchDirectVastXmlOnce(): Promise<TagOutcome> {
  const initialUrl = await loadVastTagUrl()
  if (!initialUrl) return { kind: 'empty' }

  let nextUrl: string | null = initialUrl
  let inherited: NonNullable<Extract<TagOutcome, { kind: 'xml' }>['inherited']> = {}
  const visited = new Set<string>()

  for (let depth = 0; depth < 6 && nextUrl; depth += 1) {
    if (visited.has(nextUrl)) return { kind: 'empty' }
    visited.add(nextUrl)

    const controller = new AbortController()
    const timer = window.setTimeout(() => controller.abort(), VAST_REQUEST_TIMEOUT_MS)
    let xml = ''
    try {
      const response = await fetch(nextUrl, {
        mode: 'cors',
        credentials: 'omit',
        cache: 'no-store',
        headers: { Accept: 'application/xml, text/xml, */*' },
        signal: controller.signal,
      })
      if (!response.ok) {
        response.body?.cancel().catch(() => {})
        return { kind: 'empty' }
      }
      xml = await response.text()
    } catch {
      return controller.signal.aborted ? { kind: 'empty' } : { kind: 'blocked' }
    } finally {
      window.clearTimeout(timer)
    }

    if (!xml.includes('<VAST')) return { kind: 'empty' }
    const target = wrapperTarget(xml)
    if (!target) return { kind: 'xml', xml, inherited }
    inherited = mergeInherited(inherited, target.inherited)
    try {
      nextUrl = new URL(target.url, nextUrl).toString()
    } catch {
      return { kind: 'empty' }
    }
  }
  return { kind: 'empty' }
}

export type InterstitialAdResult =
  | { status: 'ad'; ad: VastAd }
  | { status: 'empty' }
  | { status: 'blocked' }

export async function loadInterstitialAd(): Promise<InterstitialAdResult> {
  if (typeof window === 'undefined') return { status: 'empty' }

  let reachedHilltop = false
  let sawBlocked = false

  for (let attempt = 0; attempt < VAST_ATTEMPTS; attempt += 1) {
    const outcome = await fetchDirectVastXmlOnce()
    if (outcome.kind === 'xml') {
      reachedHilltop = true
      try {
        const ad = parseVast(outcome.xml)
        if (ad) {
          const inherited = outcome.inherited
          const tracking: Record<string, string[]> = { ...inherited.tracking }
          for (const [event, urls] of Object.entries(ad.tracking)) {
            tracking[event] = [...(tracking[event] ?? []), ...urls]
          }
          return {
            status: 'ad',
            ad: {
              ...ad,
              impressions: [...inherited.impressions, ...ad.impressions],
              errors: [...inherited.errors, ...ad.errors],
              clickTracking: [...inherited.clickTracking, ...ad.clickTracking],
              tracking,
            },
          }
        }
      } catch {
        // Malformed XML falls through to the retry below.
      }
    } else if (outcome.kind === 'empty') {
      reachedHilltop = true
    } else {
      sawBlocked = true
    }
    if (attempt < VAST_ATTEMPTS - 1) {
      await new Promise((resolve) => window.setTimeout(resolve, 250))
    }
  }

  return !reachedHilltop && sawBlocked ? { status: 'blocked' } : { status: 'empty' }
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
