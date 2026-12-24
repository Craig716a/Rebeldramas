import { Capacitor } from '@capacitor/core'

export const ADMOB_APP_ID =
  process.env.NEXT_PUBLIC_ADMOB_APP_ID || 'ca-app-pub-1193208642610881~1355907012'
export const ADMOB_INTERSTITIAL_UNIT_ID =
  process.env.NEXT_PUBLIC_ADMOB_INTERSTITIAL_UNIT_ID || 'ca-app-pub-1193208642610881/5103580330'

const DISMISS_TIMEOUT_MS = 120_000

export type InterstitialResult = 'dismissed' | 'unavailable'

/**
 * Contract for non-Capacitor Android/iOS WebView shells:
 * define `window.RebelDramasAds.showInterstitial(adUnitId)` to load and present the
 * AdMob interstitial, then call `window.RebelDramasAdsClosed('dismissed' | 'failed')`
 * when the user closes the ad or it cannot be filled.
 */
type NativeAdsBridge = {
  showInterstitial: (adUnitId: string) => void
}

declare global {
  interface Window {
    RebelDramasAds?: NativeAdsBridge
    RebelDramasAdsClosed?: (result: 'dismissed' | 'failed') => void
  }
}

let inFlight: Promise<InterstitialResult> | null = null
let adsAllowed: boolean | null = null

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms))
}

async function showCapacitorInterstitial(onShown?: () => void): Promise<InterstitialResult> {
  const { AdMob, AdmobConsentStatus, InterstitialAdPluginEvents } = await import(
    '@capacitor-community/admob'
  )

  if (adsAllowed === null) {
    try {
      const consent = await AdMob.requestConsentInfo()
      const info =
        consent.isConsentFormAvailable && consent.status === AdmobConsentStatus.REQUIRED
          ? await AdMob.showConsentForm()
          : consent
      adsAllowed = info.canRequestAds
    } catch {
      adsAllowed = false
    }
  }
  if (!adsAllowed) return 'unavailable'

  await AdMob.initialize()

  let loadedUnitId = ADMOB_INTERSTITIAL_UNIT_ID
  try {
    const loaded = await AdMob.prepareInterstitial({ adId: ADMOB_INTERSTITIAL_UNIT_ID })
    loadedUnitId = loaded.adUnitId || ADMOB_INTERSTITIAL_UNIT_ID
  } catch {
    return 'unavailable'
  }

  const dismissed = new Promise<InterstitialResult>((resolve) => {
    void AdMob.addListener(InterstitialAdPluginEvents.Dismissed, () => resolve('dismissed'))
  })

  onShown?.()
  try {
    await AdMob.showInterstitial({ adId: loadedUnitId })
  } catch {
    return 'unavailable'
  }

  return Promise.race([dismissed, wait(DISMISS_TIMEOUT_MS).then(() => 'dismissed' as const)])
}

function showBridgeInterstitial(onShown?: () => void): Promise<InterstitialResult> {
  const bridge = window.RebelDramasAds
  if (!bridge || typeof bridge.showInterstitial !== 'function') {
    return Promise.resolve('unavailable')
  }

  onShown?.()

  return new Promise<InterstitialResult>((resolve) => {
    const finish = (result: 'dismissed' | 'failed') => {
      window.clearTimeout(timer)
      if (window.RebelDramasAdsClosed === finish) delete window.RebelDramasAdsClosed
      resolve(result === 'failed' ? 'unavailable' : 'dismissed')
    }
    const timer = window.setTimeout(() => finish('dismissed'), DISMISS_TIMEOUT_MS)
    window.RebelDramasAdsClosed = finish

    try {
      bridge.showInterstitial(ADMOB_INTERSTITIAL_UNIT_ID)
    } catch {
      finish('failed')
    }
  })
}

export function showEpisodeInterstitial(onShown?: () => void): Promise<InterstitialResult> {
  if (typeof window === 'undefined') return Promise.resolve('unavailable')
  if (inFlight) return inFlight

  const run = async (): Promise<InterstitialResult> => {
    try {
      if (Capacitor.isNativePlatform()) return await showCapacitorInterstitial(onShown)
      return await showBridgeInterstitial(onShown)
    } catch {
      return 'unavailable'
    }
  }

  inFlight = run().finally(() => {
    inFlight = null
  })
  return inFlight
}
