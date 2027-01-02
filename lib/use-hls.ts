'use client'

import Hls from 'hls.js'
import { useEffect, useRef, type RefObject } from 'react'

type UseHlsOptions = {
  version?: number
  enabled?: boolean
  onError?: () => void
  onEmbed?: () => void
  maxBufferLength?: number
}

/**
 * Safari's native HLS player (iOS and macOS) fetches media outside CORS, so it
 * can play mirrors that refuse cross-origin XHR from hls.js. Other browsers
 * need the mirror to grant CORS and use hls.js with the stored direct URL.
 */
export function prefersNativeHls(): boolean {
  if (typeof document === 'undefined') return false
  const video = document.createElement('video')
  const canPlay = video.canPlayType('application/vnd.apple.mpegurl') !== ''
  if (!Hls.isSupported()) return true
  const isSafari = /^((?!chrome|chromium|android|firefox|edg).)*safari/i.test(navigator.userAgent)
  return canPlay && isSafari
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
  { version = 0, enabled = true, onError, onEmbed, maxBufferLength = 24 }: UseHlsOptions = {},
) {
  const onErrorRef = useRef(onError)
  const onEmbedRef = useRef(onEmbed)
  onErrorRef.current = onError
  onEmbedRef.current = onEmbed

  useEffect(() => {
    const video = videoRef.current
    if (!video || !src || !enabled) return

    // The playback plan already stores the exact media URL, so native HLS just
    // points the element at it — no Worker request is made for video at all.
    if (prefersNativeHls()) {
      video.src = src
      return () => {
        video.removeAttribute('src')
        video.load()
      }
    }

    const hls = new Hls({
      enableWorker: true,
      maxBufferLength,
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
  }, [videoRef, src, version, enabled, maxBufferLength])
}
