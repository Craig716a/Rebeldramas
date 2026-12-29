'use client'

import Hls from 'hls.js'
import { useEffect, useRef, type RefObject } from 'react'

type UseHlsOptions = {
  version?: number
  enabled?: boolean
  onError?: () => void
}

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

    if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = src
      return () => {
        video.removeAttribute('src')
        video.load()
      }
    }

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
    })
    let recoveries = 0
    let proxyRetry = false
    // Episode playlists normally point at mirror URLs the browser fetches itself.
    // If that path fails, reload the playlist asking the server to proxy segments.
    const proxiedSrc =
      src.startsWith('/api/hls/') && !src.startsWith('/api/hls/stream') && !src.includes('proxy=1')
        ? `${src}${src.includes('?') ? '&' : '?'}proxy=1`
        : null

    hls.on(Hls.Events.ERROR, (_event, data) => {
      if (!data.fatal) return
      if (data.type === Hls.ErrorTypes.NETWORK_ERROR && !proxyRetry && proxiedSrc) {
        proxyRetry = true
        recoveries = 0
        hls.loadSource(proxiedSrc)
        return
      }
      if (data.type === Hls.ErrorTypes.NETWORK_ERROR && recoveries < 2) {
        recoveries += 1
        hls.startLoad()
        return
      }
      if (data.type === Hls.ErrorTypes.MEDIA_ERROR && recoveries < 2) {
        recoveries += 1
        hls.recoverMediaError()
        return
      }
      hls.destroy()
      onErrorRef.current?.()
    })

    hls.loadSource(src)
    hls.attachMedia(video)

    return () => {
      hls.destroy()
    }
  }, [videoRef, src, version, enabled])
}
