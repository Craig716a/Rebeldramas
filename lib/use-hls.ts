'use client'

import Hls from 'hls.js'
import { useEffect, useRef, type RefObject } from 'react'

type UseHlsOptions = {
  version?: number
  enabled?: boolean
  onError?: () => void
}

// Backoff before retrying the stream the server picked (direct by default) so a
// brief network stall does not turn into the fatal "Scene interrupted" screen.
const DIRECT_RETRY_DELAYS_MS = [400, 1_000, 2_000, 3_500]
// Backoff once playback has been moved onto the server proxy.
const PROXY_RETRY_DELAYS_MS = [800, 2_000, 4_000]
const MAX_MEDIA_RECOVERIES = 3
// A mirror that answers 401/403/451 is refusing this browser outright, so the
// server proxy is the only way left to load the episode.
const REFUSED_STATUSES = new Set([401, 403, 451])

export function useHls(
  videoRef: RefObject<HTMLVideoElement | null>,
  src: string | null,
  { version = 0, enabled = true, onError }: UseHlsOptions = {},
) {
  const onErrorRef = useRef(onError)
  onErrorRef.current = onError

  useEffect(() => {
    const video = videoRef.current
    if (!video || !src || !enabled) return

    // Safari's native HLS player (iOS and macOS) fetches media outside CORS and
    // without MSE, so segments go straight from the mirror to the viewer even
    // when the mirror refuses cross-origin XHR. `native=1` tells the playlist
    // route not to demand a CORS grant. Other browsers keep hls.js.
    const canPlayHlsNatively = video.canPlayType('application/vnd.apple.mpegurl') !== ''
    const isSafari = /^((?!chrome|chromium|android|firefox|edg).)*safari/i.test(navigator.userAgent)
    if (!Hls.isSupported() || (canPlayHlsNatively && isSafari)) {
      video.src = `${src}${src.includes('?') ? '&' : '?'}native=1`
      return () => {
        video.removeAttribute('src')
        video.load()
      }
    }

    const hls = new Hls({
      enableWorker: true,
      maxBufferLength: 24,
      backBufferLength: 10,
      startFragPrefetch: true,
      manifestLoadPolicy: {
        default: {
          maxTimeToFirstByteMs: 15_000,
          maxLoadTimeMs: 20_000,
          timeoutRetry: { maxNumRetry: 2, retryDelayMs: 500, maxRetryDelayMs: 2_000 },
          errorRetry: { maxNumRetry: 2, retryDelayMs: 500, maxRetryDelayMs: 4_000 },
        },
      },
      playlistLoadPolicy: {
        default: {
          maxTimeToFirstByteMs: 15_000,
          maxLoadTimeMs: 20_000,
          timeoutRetry: { maxNumRetry: 2, retryDelayMs: 500, maxRetryDelayMs: 2_000 },
          errorRetry: { maxNumRetry: 3, retryDelayMs: 500, maxRetryDelayMs: 4_000 },
        },
      },
      fragLoadPolicy: {
        default: {
          maxTimeToFirstByteMs: 15_000,
          maxLoadTimeMs: 45_000,
          timeoutRetry: { maxNumRetry: 3, retryDelayMs: 500, maxRetryDelayMs: 2_000 },
          errorRetry: { maxNumRetry: 4, retryDelayMs: 800, maxRetryDelayMs: 4_000 },
        },
      },
    })

    let networkRetries = 0
    let mediaRecoveries = 0
    let usingProxy = false
    let resumeAt = video.currentTime || 0
    let resumePlayback = false
    let destroyed = false
    let retryTimer: number | null = null

    // Only the episode playlist route accepts `proxy=1`, which forces every
    // segment through our Worker. Kept as a last resort, never the default.
    const proxySrc =
      src.startsWith('/api/hls/') && !src.startsWith('/api/hls/stream') && !/[?&]proxy=1(&|$)/.test(src)
        ? `${src}${src.includes('?') ? '&' : '?'}proxy=1`
        : null

    const fail = () => {
      if (destroyed) return
      destroyed = true
      hls.destroy()
      onErrorRef.current?.()
    }

    const reload = (proxy: boolean): boolean => {
      if (proxy && !proxySrc) return false
      resumeAt = video.currentTime || resumeAt
      resumePlayback = !video.paused
      // Switching to the proxy starts with a fresh budget; retrying the same
      // source keeps counting so a persistent failure can still run out.
      if (proxy !== usingProxy) networkRetries = 0
      usingProxy = proxy
      try {
        hls.loadSource(proxy && proxySrc ? proxySrc : src)
        return true
      } catch {
        return false
      }
    }

    const scheduleRetry = (delay: number, proxy: boolean) => {
      if (retryTimer !== null) window.clearTimeout(retryTimer)
      retryTimer = window.setTimeout(() => {
        retryTimer = null
        if (destroyed) return
        // A fresh manifest reload clears hls.js's penalty box for a failed level.
        if (!reload(proxy)) fail()
      }, delay)
    }

    hls.on(Hls.Events.MANIFEST_PARSED, () => {
      if (resumeAt > 0.5) {
        try {
          video.currentTime = resumeAt
        } catch {
          // Seeking before the buffer exists is non-fatal; playback starts at 0.
        }
      }
      if (resumePlayback) {
        resumePlayback = false
        void video.play().catch(() => {})
      }
    })

    // Buffered progress means the last recovery worked, so later stalls get a
    // fresh retry budget instead of inheriting an old one.
    hls.on(Hls.Events.FRAG_BUFFERED, () => {
      networkRetries = 0
      mediaRecoveries = 0
    })

    hls.on(Hls.Events.ERROR, (_event, data) => {
      if (!data.fatal || destroyed) return

      if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
        if (mediaRecoveries < MAX_MEDIA_RECOVERIES) {
          mediaRecoveries += 1
          if (mediaRecoveries === 2) hls.swapAudioCodec()
          hls.recoverMediaError()
          return
        }
        fail()
        return
      }

      if (data.type !== Hls.ErrorTypes.NETWORK_ERROR) {
        fail()
        return
      }

      const status = Number(data.response?.code ?? 0)

      // 204 means the playlist route declined to hand out Worker-proxied URLs
      // (cover previews). Retrying would only spend more Worker requests.
      if (status === 204) {
        fail()
        return
      }

      // Hotlink/CORS denial: retrying the mirror will not help this browser, so
      // move straight to the Worker proxy (which sends DramaBee's referrer).
      if (REFUSED_STATUSES.has(status) && !usingProxy && proxySrc) {
        if (reload(true)) return
      }

      const delays = usingProxy ? PROXY_RETRY_DELAYS_MS : DIRECT_RETRY_DELAYS_MS
      if (networkRetries < delays.length) {
        const delay = delays[networkRetries]
        networkRetries += 1
        scheduleRetry(delay, usingProxy)
        return
      }

      // Direct playback kept failing after its own retries, so the proxy is
      // genuinely the last option before showing the error screen.
      if (!usingProxy && proxySrc) {
        if (reload(true)) return
      }

      fail()
    })

    hls.loadSource(src)
    hls.attachMedia(video)

    return () => {
      if (retryTimer !== null) window.clearTimeout(retryTimer)
      destroyed = true
      hls.destroy()
    }
  }, [videoRef, src, version, enabled])
}
