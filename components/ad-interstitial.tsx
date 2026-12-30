'use client'

import { ExternalLink, Loader2, SkipForward, Volume2, VolumeX } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react'
import {
  reportAdClick,
  reportAdError,
  reportAdEvent,
  reportAdImpression,
  type VastAd,
} from '@/lib/ads'

export type AdCloseReason = 'completed' | 'skipped' | 'failed'

type AdInterstitialProps = {
  ad: VastAd
  onClose: (reason: AdCloseReason) => void
}

// The interstitial always stands between the viewer and an episode, so every
// waiting state is bounded: a missing creative or a stalled stream hands
// control back to the episode instead of holding a black screen.
const LOAD_TIMEOUT_MS = 7_000
const MAX_MEDIA_RETRIES = 1
const STALL_TIMEOUT_MS = 6_000
const SLOW_LOAD_HINT_MS = 3_000

export function AdInterstitial({ ad, onClose }: AdInterstitialProps) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const startedRef = useRef(false)
  const closedRef = useRef(false)
  const firedEventsRef = useRef<Set<string>>(new Set())
  const lastTimeRef = useRef(0)
  const lastProgressAtRef = useRef(Date.now())
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  // VAST events are billed and audited per occurrence, so each one fires once.
  function fireOnce(event: string) {
    if (firedEventsRef.current.has(event)) return
    firedEventsRef.current.add(event)
    reportAdEvent(ad, event)
  }

  const [started, setStarted] = useState(false)
  const [slowLoad, setSlowLoad] = useState(false)
  const [mediaReady, setMediaReady] = useState(false)
  const [retryCount, setRetryCount] = useState(0)
  const [muted, setMuted] = useState(false)
  const [secondsLeft, setSecondsLeft] = useState(() =>
    Math.ceil(ad.skipAfterSeconds ?? 0),
  )
  const [progress, setProgress] = useState(0)

  const skipAfterSeconds = ad.skipAfterSeconds ?? 0
  const canSkip = started && secondsLeft <= 0

  const close = useCallback((reason: AdCloseReason) => {
    if (closedRef.current) return
    closedRef.current = true
    onCloseRef.current(reason)
  }, [])

  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    let cancelled = false

    const startPlayback = async () => {
      try {
        await video.play()
      } catch {
        if (cancelled) return
        // Browsers without a user-gesture allowance only autoplay muted video.
        video.muted = true
        setMuted(true)
        try {
          await video.play()
        } catch {
          // The load timeout below falls through to the next episode.
        }
      }
    }

    void startPlayback()
    return () => {
      cancelled = true
      video.pause()
    }
  }, [])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (startedRef.current) return
      reportAdError(ad, '405')
      close('failed')
    }, LOAD_TIMEOUT_MS)
    return () => window.clearTimeout(timer)
  }, [ad, close, mediaReady, retryCount])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (!startedRef.current) setSlowLoad(true)
    }, SLOW_LOAD_HINT_MS)
    return () => window.clearTimeout(timer)
  }, [ad])

  useEffect(() => {
    if (!started) return
    const startedAt = Date.now() - (videoRef.current?.currentTime ?? 0) * 1000

    const tick = () => {
      const elapsed = (Date.now() - startedAt) / 1000
      setSecondsLeft(Math.max(0, Math.ceil(skipAfterSeconds - elapsed)))
      const video = videoRef.current
      if (video) {
        if (video.currentTime > lastTimeRef.current + 0.01) {
          lastTimeRef.current = video.currentTime
          lastProgressAtRef.current = Date.now()
        } else if (Date.now() - lastProgressAtRef.current > STALL_TIMEOUT_MS) {
          reportAdError(ad, '405')
          close('failed')
          return
        }
      }
      if (video?.duration && Number.isFinite(video.duration)) {
        const fraction = video.duration > 0 ? video.currentTime / video.duration : 0
        if (fraction >= 0.25) fireOnce('firstQuartile')
        if (fraction >= 0.5) fireOnce('midpoint')
        if (fraction >= 0.75) fireOnce('thirdQuartile')
        setProgress(Math.min(100, fraction * 100))
      }
    }

    tick()
    const timer = window.setInterval(tick, 250)
    return () => window.clearInterval(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ad, skipAfterSeconds, started])

  function handlePlaybackStarted() {
    if (startedRef.current) return
    startedRef.current = true
    lastProgressAtRef.current = Date.now()
    setStarted(true)
    reportAdImpression(ad)
    fireOnce('creativeView')
    fireOnce('start')
  }

  function handleTimeUpdate() {
    if (startedRef.current) return
    if ((videoRef.current?.currentTime ?? 0) > 0) handlePlaybackStarted()
  }

  function handleEnded() {
    fireOnce('complete')
    close('completed')
  }

  function handleError() {
    const video = videoRef.current
    if (video && retryCount < MAX_MEDIA_RETRIES) {
      const next = retryCount + 1
      setRetryCount(next)
      setMediaReady(false)
      const separator = ad.mediaUrl.includes('?') ? '&' : '?'
      video.src = `${ad.mediaUrl}${separator}retry=${next}`
      video.muted = muted
      void video.play().catch(() => {
        video.muted = true
        setMuted(true)
        void video.play().catch(() => {})
      })
      return
    }
    reportAdError(ad, '405')
    close('failed')
  }

  function handleSkip() {
    reportAdEvent(ad, 'skip')
    close('skipped')
  }

  function toggleMute() {
    const video = videoRef.current
    if (!video) return
    const next = !video.muted
    video.muted = next
    setMuted(next)
    reportAdEvent(ad, next ? 'mute' : 'unmute')
  }

  function containFocus(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'Tab') return
    const focusable = Array.from(
      event.currentTarget.querySelectorAll<HTMLElement>('a[href], button:not([disabled])'),
    )
    if (focusable.length === 0) return
    const first = focusable[0]
    const last = focusable[focusable.length - 1]
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first.focus()
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Advertisement"
      onKeyDown={containFocus}
      className="fixed inset-0 z-[100] flex flex-col bg-black"
    >
      <video
        ref={videoRef}
        src={ad.mediaUrl}
        playsInline
        preload="auto"
        onPlaying={handlePlaybackStarted}
        onTimeUpdate={handleTimeUpdate}
        onLoadedData={() => setMediaReady(true)}
        onEnded={handleEnded}
        onError={handleError}
        className="absolute inset-0 size-full object-contain"
      />

      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-black/80 via-black/40 to-transparent"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-black/85 via-black/45 to-transparent"
      />

      {!started && (
        <span className="pointer-events-none absolute inset-0 grid place-items-center text-white/80">
          <Loader2 className="size-8 animate-spin" aria-hidden="true" />
        </span>
      )}

      <div className="relative z-10 flex items-center justify-between gap-3 px-4 pb-10 pt-4">
        <span className="inline-flex items-center rounded-md border border-white/25 bg-black/55 px-2 py-1 text-[10px] font-bold uppercase tracking-[0.2em] text-white backdrop-blur-md">
          Ad
        </span>

        {canSkip ? (
          <button
            type="button"
            onClick={handleSkip}
            autoFocus
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/25 bg-black/60 pl-4 pr-3 text-[12.5px] font-semibold text-white backdrop-blur-md transition hover:bg-black/80 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            Skip ad
            <SkipForward className="size-4" aria-hidden="true" />
          </button>
        ) : slowLoad && !started ? (
          <button
            type="button"
            onClick={() => close('failed')}
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/25 bg-black/60 pl-4 pr-3 text-[12.5px] font-semibold text-white backdrop-blur-md transition hover:bg-black/80 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            Play episode
            <SkipForward className="size-4" aria-hidden="true" />
          </button>
        ) : (
          <span className="inline-flex h-9 items-center rounded-full border border-white/15 bg-black/50 px-3.5 text-[12px] font-semibold tabular-nums text-white/80 backdrop-blur-md">
            {started ? `Skip in ${secondsLeft}s` : 'Loading ad'}
          </span>
        )}
      </div>

      <div className="relative z-10 mt-auto flex flex-col gap-2 px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <div className="h-1 w-full overflow-hidden rounded-full bg-white/20">
          <div
            className="h-full rounded-full bg-white/85 transition-[width] duration-300 ease-linear"
            style={{ width: `${progress}%` }}
          />
        </div>
        <div className="flex items-center justify-between gap-3">
          {ad.clickThrough ? (
            <a
              href={ad.clickThrough}
              target="_blank"
              rel="sponsored noopener noreferrer"
              onClick={() => reportAdClick(ad)}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/15 bg-black/50 px-3.5 text-[12px] font-semibold text-white/85 backdrop-blur-md transition hover:bg-black/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              Learn more
              <ExternalLink className="size-3.5" aria-hidden="true" />
            </a>
          ) : (
            <span />
          )}
          <button
            type="button"
            onClick={toggleMute}
            aria-label={muted ? 'Unmute ad' : 'Mute ad'}
            aria-pressed={muted}
            className="grid size-9 place-items-center rounded-full border border-white/15 bg-black/50 text-white backdrop-blur-md transition hover:bg-black/70 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            {muted ? (
              <VolumeX className="size-4" aria-hidden="true" />
            ) : (
              <Volume2 className="size-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>
    </div>
  )
}
