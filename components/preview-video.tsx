'use client'

import { useEffect, useRef, useState } from 'react'
import { useHls } from '@/lib/use-hls'
import { cn } from '@/lib/utils'

type PreviewVideoProps = {
  src: string | null
  poster: string
  className?: string
  sound?: boolean
  paused?: boolean
  soundRetry?: number
  onAudioBlocked?: (blocked: boolean) => void
}

export function PreviewVideo({
  src,
  poster,
  className,
  sound = false,
  paused = false,
  soundRetry = 0,
  onAudioBlocked,
}: PreviewVideoProps) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const [failed, setFailed] = useState(false)
  const soundRef = useRef(sound)
  const pausedRef = useRef(paused)
  const onAudioBlockedRef = useRef(onAudioBlocked)

  soundRef.current = sound
  pausedRef.current = paused
  onAudioBlockedRef.current = onAudioBlocked

  useEffect(() => {
    setFailed(false)
  }, [src])

  // The preview URL is stored with the catalog, so the teaser streams straight
  // from the mirror and costs no Worker requests. Without one, only the poster
  // is shown.
  useHls(videoRef, failed ? null : src, {
    onError: () => setFailed(true),
  })

  useEffect(() => {
    const video = videoRef.current
    if (!video || !src) return
    let cancelled = false

    const start = async () => {
      if (cancelled || pausedRef.current) return

      if (soundRef.current) {
        video.muted = false
        try {
          await video.play()
          if (!cancelled) onAudioBlockedRef.current?.(false)
          return
        } catch {
          // Unmuted autoplay can be rejected until the browser sees a user gesture.
        }
      }

      video.muted = true
      try {
        await video.play()
        // Only offer the sound prompt when muted playback actually started;
        // a skipped preview (no stream) must keep showing just the poster.
        if (soundRef.current && !cancelled) onAudioBlockedRef.current?.(true)
      } catch {
        // The stream may not be buffered yet; loadeddata/canplay will try again.
      }
    }

    if (pausedRef.current) {
      video.pause()
      return () => {
        cancelled = true
      }
    }

    const handleReady = () => {
      void start()
    }
    video.addEventListener('loadeddata', handleReady)
    video.addEventListener('canplay', handleReady)
    void start()

    return () => {
      cancelled = true
      video.removeEventListener('loadeddata', handleReady)
      video.removeEventListener('canplay', handleReady)
    }
  }, [src, failed, paused, soundRetry, sound])

  if (failed || !src) return null

  return (
    <video
      ref={videoRef}
      poster={poster}
      autoPlay
      muted
      loop
      playsInline
      preload="auto"
      tabIndex={-1}
      aria-hidden="true"
      className={cn('absolute inset-0 size-full object-cover', className)}
    />
  )
}
