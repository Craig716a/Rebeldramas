'use client'

import { useEffect, useRef, useState } from 'react'
import { useHls } from '@/lib/use-hls'
import { cn } from '@/lib/utils'

type PreviewVideoProps = {
  dramaId: string
  poster: string
  className?: string
}

export function PreviewVideo({ dramaId, poster, className }: PreviewVideoProps) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    setFailed(false)
  }, [dramaId])

  useHls(videoRef, failed ? null : `/api/hls/${dramaId}/1`, {
    onError: () => setFailed(true),
  })

  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    video.muted = true
    const start = () => {
      void video.play().catch(() => undefined)
    }
    video.addEventListener('loadeddata', start)
    video.addEventListener('canplay', start)
    start()
    return () => {
      video.removeEventListener('loadeddata', start)
      video.removeEventListener('canplay', start)
    }
  }, [dramaId, failed])

  if (failed) return null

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
