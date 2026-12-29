'use client'

import Hls from 'hls.js'
import { useEffect, useRef, type RefObject } from 'react'

type UseHlsOptions = {
  version?: number
  enabled?: boolean
  onError?: () => void
}

// Backoff between retries so a brief mobile network stall does not turn into
// the fatal "Scene interrupted" screen.
const RECOVERY_DELAYS_MS = [400, 1_000, 2_000, 3_500, 5_000]
const MAX_MEDIA_RECOVERIES = 3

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

    // Native HLS is only the fallback (iOS Safari). Android browsers and some
    // Chromium builds claim "maybe" for HLS but fail to decode our fMP4
    // streams, so hls.js handles every browser that supports MSE.
    if (!Hls.isSupported()) {
      video.src = src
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
      manifestLoadingTimeOut: 20_000,
      manifestLoadingMaxRetry: 3,
      manifestLoadingRetryDelay: 500,
      levelLoadingTimeOut: 20_000,
      levelLoadingMaxRetry: 4,
      levelLoadingRetryDelay: 500,
      fragLoadingTimeOut: 30_000,
      fragLoadingMaxRetry: 4,
      fragLoadingRetryDelay: 800,
    })

    let networkRecoveries = 0
    let mediaRecoveries = 0
    let proxyReloaded = false
    let resumeAt = 0
    let destroyed = false
    let retryTimer: number | null = null

    // Episode playlists normally point at mirror URLs the browser fetches itself.
    // If that path fails, reload the playlist asking the server to proxy segments.
    const proxiedSrc =
      src.startsWith('/api/hls/') && !src.startsWith('/api/hls/stream') && !src.includes('proxy=1')
        ? `${src}${src.includes('?') ? '&' : '?'}proxy=1`
        : null

    const fail = () => {
      if (destroyed) return
      destroyed = true
      hls.destroy()
      onErrorRef.current?.()
    }

    const scheduleReload = (proxied: boolean) => {
      resumeAt = video.currentTime || resumeAt
      const target = proxied ? proxiedSrc : src
      if (!target) return false
      try {
        hls.loadSource(target)
        return true
      } catch {
        return false
      }
    }

    hls.on(Hls.Events.MANIFEST_PARSED, () => {
      if (resumeAt > 0.5) {
        try {
          video.currentTime = resumeAt
        } catch {
          // Seeking before the buffer exists is non-fatal; playback starts at 0.
        }
      }
    })

    // Buffered progress means the last recovery worked, so later stalls get a
    // fresh retry budget instead of inheriting an old one.
    hls.on(Hls.Events.FRAG_BUFFERED, () => {
      networkRecoveries = 0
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

      if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
        const detail = String(data.details)
        const manifestFailure =
          detail.startsWith('manifest') || detail.startsWith('level') || detail.startsWith('audioTrack')

        // The mirror refused the browser directly (CORS / hotlink rules), so
        // route the whole episode through our server proxy from the same spot.
        if (manifestFailure && proxiedSrc && !proxyReloaded) {
          proxyReloaded = true
          if (scheduleReload(true)) return
        }

        if (networkRecoveries < RECOVERY_DELAYS_MS.length) {
          const delay = RECOVERY_DELAYS_MS[networkRecoveries]
          networkRecoveries += 1
          if (retryTimer !== null) window.clearTimeout(retryTimer)
          retryTimer = window.setTimeout(() => {
            retryTimer = null
            if (destroyed) return
            if (manifestFailure) {
              // A manifest/level request failed, startLoad cannot re-fetch it.
              if (scheduleReload(proxyReloaded)) return
            }
            hls.startLoad()
          }, delay)
          return
        }
        fail()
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
