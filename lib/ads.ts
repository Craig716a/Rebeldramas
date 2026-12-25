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
const VAST_REQUEST_TIMEOUT_MS = 8_000
const DEFAULT_SKIP_AFTER_SECONDS = 5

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

function mediaScore(node: Element): number {
  const type = (node.getAttribute('type') ?? '').toLowerCase()
  const bitrate = Number.parseFloat(node.getAttribute('bitrate') ?? '') || 0
  return (type.includes('mp4') ? 1_000_000 : 0) + bitrate
}

function pickMediaFile(linear: Element): { url: string; type: string } | null {
  const candidates = Array.from(linear.getElementsByTagName('MediaFile'))
    .map((node) => ({
      url: node.textContent?.trim() ?? '',
      type: (node.getAttribute('type') ?? '').toLowerCase(),
      score: mediaScore(node),
    }))
    .filter(
      (candidate) =>
        candidate.url && (candidate.type.includes('mp4') || candidate.type.includes('webm')),
    )
    .sort((a, b) => b.score - a.score)

  if (candidates.length === 0) return null
  return { url: candidates[0].url, type: candidates[0].type }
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

async function fetchVastXml(): Promise<string | null> {
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), VAST_REQUEST_TIMEOUT_MS)

  try {
    const response = await fetch(VAST_ENDPOINT, { cache: 'no-store', signal: controller.signal })
    if (!response.ok) return null
    return await response.text()
  } catch {
    return null
  } finally {
    window.clearTimeout(timer)
  }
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

function ping(urls: string[], errorCode?: string) {
  for (const raw of urls) {
    const url = errorCode ? raw.replace('[ERRORCODE]', errorCode) : raw
    try {
      const pixel = new Image()
      pixel.src = url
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

export function reportAdError(ad: VastAd, code = '405') {
  ping(ad.errors, code)
}
