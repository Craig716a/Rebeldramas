'use client'

import Hls from 'hls.js'
import { useEffect, useRef, type RefObject } from 'react'

type UseHlsOptions = {
  version?: number
  enabled?: boolean
  onError?: () => void
  onEmbed?: () => void
}

// Backoff before reloading the manifest so a brief network stall does not turn
// into the fatal "Scene interrupted" screen.
const RETRY_DELAYS_MS = [400, 1_000, 2_000, 3_500]
const MAX_MEDIA_RECOVERIES = 3
// 409 is the playlist route saying the mirror refuses the browser and every
// segment would have to be relayed through the Worker; 401/403/451 mean the
// mirror refused it after the probe expected otherwise. Both are handled by
// the embed player instead of spending Worker requests on segments.
const EMBED_STATUSES = new Set([401, 403, 409, 451])

export function useHls(
  videoRef: RefObject<HTMLVideoElement | null>,
  src: string | null,
  { version = 0, enabled = true, onError, onEmbed }: UseHlsOptions = {},
) {
  const onErrorRef = useRef(onError)
  const onEmbedRef = useRef(onEmbed)
  onErrorRef.current = onError
  onEmbedRef.current = onEmbed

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
      const nativeSrc = `${src}${src.includes('?') ? '&' : '?'}native=1`
      let cancelled = false

      // A media element cannot read an HTTP status, so the playlist decision is
      // read with fetch first: 409 (or a declined preview) means the episode
      // belongs in the embed player. Reading the body also stores the playlist
      // in the HTTP cache, so the element usually loads it without a new
      // Worker request.
      const start = async () => {
        try {
          const response = await fetch(nativeSrc, {
            headers: { Accept: 'application/vnd.apple.mpegurl' },
          })
          if (cancelled) {
            response.body?.cancel().catch(() => {})
            return
          }
          if (response.status === 409 || response.status === 204) {
            response.body?.cancel().catch(() => {})
            if (onEmbedRef.current) onEmbedRef.current()
            else onErrorRef.current?.()
            return
          }
          await response.text().catch(() => {})
        } catch {
          // The media element reports its own error if the network is down.
        }
        if (!cancelled) video.src = nativeSrc
      }
      void start()

      return () => {
        cancelled = true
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
    let resumeAt = video.currentTime || 0
    let resumePlayback = false
    let destroyed = false
    let retryTimer: number | null = null

    const stop = (): boolean => {
      if (destroyed) return false
      destroyed = true
      hls.destroy()
      return true
    }

    const fail = () => {
      if (stop()) onErrorRef.current?.()
    }

    const fallBackToEmbed = () => {
      if (stop()) onEmbedRef.current?.()
    }

    const reload = (): boolean => {
      resumeAt = video.currentTime || resumeAt
      resumePlayback = !video.paused
      try {
        hls.loadSource(src)
        return true
      } catch {
        return false
      }
    }

    const scheduleRetry = (delay: number) => {
      if (retryTimer !== null) window.clearTimeout(retryTimer)
      retryTimer = window.setTimeout(() => {
        retryTimer = null
        if (destroyed) return
        // A fresh manifest reload clears hls.js's penalty box for a failed level.
        if (!reload()) fail()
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

      // 204 means the playlist route declined to hand out a Worker-relayed URL
      // (cover previews). Retrying would only spend more Worker requests.
      if (status === 204) {
        fail()
        return
      }

      if (EMBED_STATUSES.has(status) && onEmbedRef.current) {
        fallBackToEmbed()
        return
      }

      if (networkRetries < RETRY_DELAYS_MS.length) {
        const delay = RETRY_DELAYS_MS[networkRetries]
        networkRetries += 1
        scheduleRetry(delay)
        return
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
