'use client'

import {
  ArrowLeft,
  Bookmark,
  Heart,
  ListVideo,
  Loader2,
  Play,
  RotateCw,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { AdInterstitial, type AdCloseReason } from '@/components/ad-interstitial'
import { EpisodeSheet } from '@/components/episode-sheet'
import { useViewer } from '@/components/viewer-context'
import { loadInterstitialAd, type VastAd } from '@/lib/ads'
import { MAX_PROGRESS_SECONDS, formatTime, type Drama } from '@/lib/dramas'
import type { PlaybackPlan } from '@/lib/playback-types'
import { embedPlayerUrl } from '@/lib/site'
import { prefersNativeHls, useHls } from '@/lib/use-hls'
import { usePlaybackPlan } from '@/lib/use-playback'
import { patchPreference, preferenceOf } from '@/lib/viewer-helpers'
import { cn } from '@/lib/utils'

const SPEEDS = [1, 1.25, 1.5, 2]

// Each progress save is a POST /api/state that runs as a Worker request, so the
// periodic checkpoint is kept coarse. Pause, seek, episode switches, exit and
// tab-hide still flush immediately, so at most this many seconds of position is
// ever at risk.
const PROGRESS_SAVE_INTERVAL_SECONDS = 20

type PendingSwitch = { kind: 'episode'; episode: number } | { kind: 'next-drama' } | null

type PlayerViewProps = {
  drama: Drama
  initialEpisode: number
  initialSeconds: number
  initialPlayback?: PlaybackPlan | null
  onExit: () => void
  onNextDrama: () => void
}

function speedLabel(speed: number): string {
  if (speed === 1) return '1.0X'
  if (speed === 2) return '2.0X'
  return `${speed}X`
}

function RailButton({
  label,
  onClick,
  active,
  pressed,
  children,
}: {
  label: string
  onClick: () => void
  active?: boolean
  pressed?: boolean
  children: ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-pressed={pressed}
      className="flex flex-col items-center gap-1 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
    >
      <span
        className={cn(
          'grid size-10 place-items-center rounded-full border backdrop-blur-md transition active:scale-95',
          active
            ? 'border-primary/50 bg-primary text-primary-foreground'
            : 'border-white/15 bg-black/45 text-white hover:bg-black/65',
        )}
      >
        {children}
      </span>
      <span className="text-[10px] font-semibold leading-none text-white [text-shadow:0_1px_4px_rgba(0,0,0,0.95)]">
        {label}
      </span>
    </button>
  )
}

function ControlPill({
  onClick,
  active,
  label,
  children,
}: {
  onClick: () => void
  active?: boolean
  label: string
  children: ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-pressed={active}
      className={cn(
        'inline-flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-[11.5px] font-semibold backdrop-blur-md transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white',
        active
          ? 'border-white/50 bg-white/15 text-white'
          : 'border-white/10 bg-black/45 text-white/70 hover:text-white',
      )}
    >
      {children}
    </button>
  )
}

export function PlayerView({
  drama,
  initialEpisode,
  initialSeconds,
  initialPlayback,
  onExit,
  onNextDrama,
}: PlayerViewProps) {
  const { state, runAction, notify } = useViewer()
  const total = drama.episodeCount
  const pref = preferenceOf(state, drama.id)

  const [episode, setEpisode] = useState(() => Math.min(Math.max(initialEpisode, 1), total))
  const [nativeHls, setNativeHls] = useState(false)
  const { data: playbackPlan, error: playbackError } = usePlaybackPlan(drama.id, initialPlayback)
  const [token, setToken] = useState(0)
  const [currentTime, setCurrentTime] = useState(() => Math.max(0, initialSeconds))
  const [duration, setDuration] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [buffering, setBuffering] = useState(true)
  const [ended, setEnded] = useState(false)
  const [muted, setMuted] = useState(!state.profile.soundOn)
  const [audioBlocked, setAudioBlocked] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [episodesOpen, setEpisodesOpen] = useState(false)
  const [videoError, setVideoError] = useState(false)
  const [embedUrl, setEmbedUrl] = useState<string | null>(null)
  const [ad, setAd] = useState<VastAd | null>(null)
  const [preRollDone, setPreRollDone] = useState(false)

  const videoRef = useRef<HTMLVideoElement>(null)
  const pendingStartRef = useRef(Math.max(0, initialSeconds))
  const timeRef = useRef(Math.max(0, initialSeconds))
  const episodeRef = useRef(Math.min(Math.max(initialEpisode, 1), total))
  const durationRef = useRef(0)
  const lastSavedAtRef = useRef(0)
  const wheelLockRef = useRef(0)
  const touchStartRef = useRef<{ x: number; y: number } | null>(null)
  const hasPlayedRef = useRef(false)
  const endedRef = useRef(false)
  const speedRef = useRef(1)
  const mutedRef = useRef(!state.profile.soundOn)
  const onExitRef = useRef(onExit)
  const onNextDramaRef = useRef(onNextDrama)
  const episodesOpenRef = useRef(false)
  const mountedRef = useRef(true)
  const adGateRef = useRef(false)
  const pendingNextRef = useRef<PendingSwitch>(null)
  const preRollRef = useRef(false)
  const preRollStartedRef = useRef(false)
  const playAllowedRef = useRef(false)
  const autoRetryRef = useRef(0)

  onExitRef.current = onExit
  onNextDramaRef.current = onNextDrama
  mutedRef.current = muted
  episodesOpenRef.current = episodesOpen

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  // Pre-roll: ask HilltopAds for an ad when a drama opens and wait for its
  // answer before releasing playback, so a returning ad is never discarded for
  // being slower than a few seconds. The stream still buffers underneath, and
  // the VAST request itself is bounded by its own timeout and retries.
  const adFree = state.profile.adFree
  useEffect(() => {
    if (adFree) {
      adGateRef.current = false
      playAllowedRef.current = true
      setPreRollDone(true)
      return
    }
    if (preRollStartedRef.current) return
    preRollStartedRef.current = true
    adGateRef.current = true

    const releasePlayback = () => {
      if (!mountedRef.current) return
      adGateRef.current = false
      playAllowedRef.current = true
      setPreRollDone(true)
    }

    void loadInterstitialAd().then(
      (result) => {
        if (!mountedRef.current) return
        if (result.status === 'ad') {
          preRollRef.current = true
          setAd(result.ad)
          return
        }
        releasePlayback()
      },
      () => releasePlayback(),
    )
  }, [adFree])

  useEffect(() => {
    setNativeHls(prefersNativeHls())
  }, [])

  // The mirror refuses this browser and relaying its segments through the
  // Worker would cost a request per ~500 KB fragment. DramaBee's own player
  // runs on the source origin, so the mirror accepts it as-is.
  const showEmbedPlayer = useCallback(() => {
    const target = Math.min(Math.max(episodeRef.current, 1), total)
    setBuffering(false)
    setPlaying(false)
    setVideoError(false)
    setEmbedUrl(embedPlayerUrl(drama.id, target))
    void runAction(
      { type: 'drama/progress', dramaId: drama.id, episode: target, seconds: 0 },
      (current) => {
        const saved = preferenceOf(current, drama.id)
        return patchPreference(current, drama.id, {
          progressEpisode: target,
          progressSeconds: saved.progressEpisode === target ? saved.progressSeconds : 0,
        })
      },
      { silent: true },
    )
  }, [drama.id, runAction, total])

  // One silent restart before handing the episode to the embed player: most
  // failures are a single stalled mirror response, not a dead episode.
  const failVideo = useCallback(() => {
    if (autoRetryRef.current < 1) {
      autoRetryRef.current += 1
      setBuffering(true)
      setPlaying(false)
      setToken((value) => value + 1)
      return
    }
    showEmbedPlayer()
  }, [showEmbedPlayer])

  // Every episode URL comes from the plan stored in the app's database, so the
  // player never asks the Worker for a playlist or a segment. Safari can also
  // play mirrors that only allow native HLS; everything else falls back to the
  // source site's own embed player.
  const planEntry = playbackPlan?.episodes.find((item) => item.number === episode) ?? null
  const directSrc = planEntry?.mode === 'direct' ? planEntry.url : null
  const nativeSrc = planEntry?.mode === 'embed' && nativeHls ? planEntry.url : null
  const streamSrc = directSrc ?? nativeSrc
  const playbackResolved = Boolean(playbackPlan) || Boolean(playbackError)
  const needsEmbed = playbackResolved && !streamSrc

  useEffect(() => {
    if (!needsEmbed || embedUrl) return
    showEmbedPlayer()
  }, [needsEmbed, embedUrl, showEmbedPlayer])

  useHls(videoRef, embedUrl ? null : streamSrc, {
    version: token,
    enabled: !embedUrl && Boolean(streamSrc),
    onError: failVideo,
    onEmbed: showEmbedPlayer,
  })

  const reportProgress = useCallback(
    (ep: number, seconds: number) => {
      if (!Number.isFinite(seconds) || seconds <= 0.3) return
      const safeSeconds = Math.min(Math.max(seconds, 0), MAX_PROGRESS_SECONDS)
      void runAction(
        { type: 'drama/progress', dramaId: drama.id, episode: ep, seconds: safeSeconds },
        (current) =>
          patchPreference(current, drama.id, {
            progressEpisode: ep,
            progressSeconds: safeSeconds,
          }),
        { silent: true },
      )
    },
    [drama.id, runAction],
  )

  const attemptPlayback = useCallback(async (video: HTMLVideoElement, preferSound: boolean) => {
    video.muted = !preferSound
    try {
      await video.play()
      setMuted(!preferSound)
      setAudioBlocked(false)
      return true
    } catch {
      if (preferSound) {
        video.muted = true
        try {
          await video.play()
          setMuted(true)
          setAudioBlocked(true)
          return true
        } catch {
          setPlaying(false)
          return false
        }
      }
      setPlaying(false)
      return false
    }
  }, [])

  // Metadata is often buffered before the pre-roll resolves, so playback is
  // released here when handleLoadedMetadata already ran and held off.
  useEffect(() => {
    if (!preRollDone) return
    const video = videoRef.current
    if (!video || video.readyState < 1 || !video.paused || video.error) return
    void attemptPlayback(video, !mutedRef.current)
  }, [preRollDone, attemptPlayback])

  const goToEpisode = useCallback(
    (target: number): boolean => {
      const next = Math.min(Math.max(target, 1), total)

      if (timeRef.current > 0.5 && !endedRef.current) {
        reportProgress(episodeRef.current, timeRef.current)
      }

      pendingStartRef.current = 0
      lastSavedAtRef.current = 0
      timeRef.current = 0
      durationRef.current = 0
      setDuration(0)
      setCurrentTime(0)
      setEnded(false)
      endedRef.current = false
      setVideoError(false)
      setEmbedUrl(null)
      setBuffering(true)
      setPlaying(false)
      autoRetryRef.current = 0
      setEpisode(next)
      episodeRef.current = next
      setToken((value) => value + 1)
      return true
    },
    [reportProgress, total],
  )

  const completeSwitch = useCallback(
    (pending: PendingSwitch) => {
      if (!pending) return
      if (pending.kind === 'next-drama') {
        onNextDramaRef.current()
        return
      }
      goToEpisode(pending.episode)
    },
    [goToEpisode],
  )

  const loadInterstitialForPending = useCallback(() => {
    void loadInterstitialAd().then((result) => {
      if (!mountedRef.current) return
      if (result.status === 'ad') {
        setAd(result.ad)
        return
      }
      adGateRef.current = false
      const target = pendingNextRef.current
      pendingNextRef.current = null
      completeSwitch(target)
    })
  }, [completeSwitch])

  const switchWithAd = useCallback(
    (pending: PendingSwitch) => {
      if (!pending || adGateRef.current) return
      adGateRef.current = true
      pendingNextRef.current = pending
      videoRef.current?.pause()
      loadInterstitialForPending()
    },
    [completeSwitch, loadInterstitialForPending],
  )

  const finishAd = useCallback(
    (_reason: AdCloseReason) => {
      setAd(null)
      adGateRef.current = false
      if (preRollRef.current) {
        preRollRef.current = false
        setPreRollDone(true)
        return
      }
      const target = pendingNextRef.current
      pendingNextRef.current = null
      completeSwitch(target)
    },
    [completeSwitch],
  )

  const goNext = useCallback(() => {
    if (episodeRef.current >= total) {
      if (timeRef.current > 0.5 && !endedRef.current) {
        reportProgress(episodeRef.current, timeRef.current)
      }
      switchWithAd({ kind: 'next-drama' })
      return
    }
    switchWithAd({ kind: 'episode', episode: episodeRef.current + 1 })
  }, [reportProgress, switchWithAd, total])

  const goPrevious = useCallback(() => {
    if (episodeRef.current > 1) {
      switchWithAd({ kind: 'episode', episode: episodeRef.current - 1 })
    } else {
      notify('You are on the first episode.', 'info')
    }
  }, [notify, switchWithAd])

  const handleExit = useCallback(() => {
    if (!endedRef.current && timeRef.current > 0.5) {
      reportProgress(episodeRef.current, timeRef.current)
    }
    hasPlayedRef.current = false
    onExitRef.current()
  }, [reportProgress])

  useEffect(() => {
    return () => {
      if (hasPlayedRef.current && !endedRef.current && timeRef.current > 0.5) {
        reportProgress(episodeRef.current, timeRef.current)
      }
    }
  }, [reportProgress])

  // Mobile browsers can freeze or discard a backgrounded tab without ever
  // unmounting the player, so the latest position is flushed when the page is
  // hidden instead of relying on the periodic save alone.
  useEffect(() => {
    const flush = () => {
      if (!hasPlayedRef.current || endedRef.current || timeRef.current <= 0.5) return
      if (Math.abs(timeRef.current - lastSavedAtRef.current) < 1) return
      lastSavedAtRef.current = timeRef.current
      reportProgress(episodeRef.current, timeRef.current)
    }
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') flush()
    }
    document.addEventListener('visibilitychange', onVisibilityChange)
    window.addEventListener('pagehide', flush)
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange)
      window.removeEventListener('pagehide', flush)
    }
  }, [reportProgress])

  useEffect(() => {
    if (!ended) return
    if (episode >= total) {
      const timer = window.setTimeout(() => switchWithAd({ kind: 'next-drama' }), 900)
      return () => window.clearTimeout(timer)
    }
    const timer = window.setTimeout(() => {
      switchWithAd({ kind: 'episode', episode: episode + 1 })
    }, 550)
    return () => window.clearTimeout(timer)
  }, [ended, episode, switchWithAd, total])

  function handleLoadedMetadata() {
    const video = videoRef.current
    if (!video) return
    const realDuration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0
    durationRef.current = realDuration
    setDuration(realDuration)

    const pending = pendingStartRef.current
    const start = realDuration > 0 && pending > 0.3 && pending < realDuration - 1 ? pending : 0
    try {
      if (start > 0) video.currentTime = start
    } catch {
      // Seeking before the buffer is ready is non-fatal; playback starts from the beginning.
    }
    timeRef.current = start
    setCurrentTime(start)
    lastSavedAtRef.current = start
    video.playbackRate = speedRef.current
    if (!playAllowedRef.current) return
    void attemptPlayback(video, !mutedRef.current)
  }

  function handleTimeUpdate() {
    const video = videoRef.current
    if (!video) return
    const time = video.currentTime
    hasPlayedRef.current = true
    timeRef.current = time
    setCurrentTime(time)
    if (
      !endedRef.current &&
      time > 0.4 &&
      Math.abs(time - lastSavedAtRef.current) >= PROGRESS_SAVE_INTERVAL_SECONDS
    ) {
      lastSavedAtRef.current = time
      reportProgress(episodeRef.current, time)
    }
  }

  function handleEnded() {
    const video = videoRef.current
    const finalTime = video?.currentTime || durationRef.current
    endedRef.current = true
    timeRef.current = finalTime
    lastSavedAtRef.current = finalTime
    setCurrentTime(finalTime)
    setEnded(true)
    setPlaying(false)
    setBuffering(false)
    const finishedEpisode = episodeRef.current
    if (finishedEpisode < total) {
      const nextEpisode = finishedEpisode + 1
      void runAction(
        { type: 'drama/progress', dramaId: drama.id, episode: nextEpisode, seconds: 0 },
        (current) =>
          patchPreference(current, drama.id, { progressEpisode: nextEpisode, progressSeconds: 0 }),
        { silent: true },
      )
      return
    }
    reportProgress(finishedEpisode, finalTime)
  }

  function togglePlay() {
    const video = videoRef.current
    if (!video || ended || videoError || !playAllowedRef.current) return
    if (video.paused) {
      void attemptPlayback(video, !mutedRef.current)
    } else {
      video.pause()
    }
  }

  function toggleSound() {
    const video = videoRef.current
    const nextMuted = !muted
    setMuted(nextMuted)
    setAudioBlocked(false)
    mutedRef.current = nextMuted
    if (video) {
      video.muted = nextMuted
      if (!nextMuted && video.paused && !ended && !videoError) {
        void attemptPlayback(video, true)
      }
    }
    void runAction(
      { type: 'settings/update', key: 'soundOn', value: !nextMuted },
      (current) => ({
        ...current,
        profile: { ...current.profile, soundOn: !nextMuted },
      }),
      { silent: true },
    )
  }

  function cycleSpeed() {
    const index = SPEEDS.indexOf(speed)
    const next = SPEEDS[(index + 1) % SPEEDS.length]
    setSpeed(next)
    speedRef.current = next
    if (videoRef.current) videoRef.current.playbackRate = next
  }

  function seek(value: number) {
    const video = videoRef.current
    const next = Math.min(Math.max(value, 0), durationRef.current)
    timeRef.current = next
    lastSavedAtRef.current = next
    setCurrentTime(next)
    if (next < durationRef.current - 0.35 && endedRef.current) {
      endedRef.current = false
      setEnded(false)
    }
    if (video) {
      try {
        video.currentTime = next
      } catch {
        // Ignore transient seek errors while the stream buffers.
      }
    }
    reportProgress(episodeRef.current, next)
  }

  function retryVideo() {
    pendingStartRef.current = timeRef.current
    autoRetryRef.current = 0
    setVideoError(false)
    setEmbedUrl(null)
    setBuffering(true)
    setPlaying(false)
    setToken((value) => value + 1)
  }

  function handleMediaElementError() {
    const video = videoRef.current
    if (!video?.error || video.error.code === 1) return
    failVideo()
  }

  function playFromSheet(number: number) {
    setEpisodesOpen(false)
    if (number === episodeRef.current) return
    switchWithAd({ kind: 'episode', episode: number })
  }

  function toggleLike() {
    const next = !pref.liked
    void runAction(
      { type: 'drama/like', dramaId: drama.id, value: next },
      (current) => patchPreference(current, drama.id, { liked: next }),
    )
  }

  async function toggleSave() {
    const next = !pref.saved
    const ok = await runAction(
      { type: 'drama/save', dramaId: drama.id, value: next },
      (current) => patchPreference(current, drama.id, { saved: next }),
    )
    if (ok) notify(next ? 'Added to My List' : 'Removed from My List', 'success')
  }

  function handleWheel(event: React.WheelEvent<HTMLDivElement>) {
    if (episodesOpen || adGateRef.current) return
    if (Math.abs(event.deltaY) < 20) return
    const now = Date.now()
    if (now - wheelLockRef.current < 800) return
    wheelLockRef.current = now
    if (event.deltaY > 0) goNext()
    else goPrevious()
  }

  function handleTouchStart(event: React.TouchEvent<HTMLDivElement>) {
    const target = event.target as HTMLElement
    if (target.closest('[role="dialog"]') || target.closest('input[type="range"]')) {
      touchStartRef.current = null
      return
    }
    if (event.touches.length !== 1) {
      touchStartRef.current = null
      return
    }
    const touch = event.touches[0]
    touchStartRef.current = { x: touch.clientX, y: touch.clientY }
  }

  function handleTouchEnd(event: React.TouchEvent<HTMLDivElement>) {
    const start = touchStartRef.current
    touchStartRef.current = null
    if (!start || episodesOpen || adGateRef.current) return
    const touch = event.changedTouches[0]
    if (!touch) return
    const deltaX = touch.clientX - start.x
    const deltaY = touch.clientY - start.y
    if (Math.abs(deltaY) < 60 || Math.abs(deltaY) < Math.abs(deltaX) * 1.4) return
    if (deltaY < 0) goNext()
    else goPrevious()
  }

  const progressPercent = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0
  const showNextStory = ended && episode >= total
  const remaining = Math.max(0, duration - currentTime)

  return (
    <div
      className="relative h-full w-full overflow-hidden bg-black"
      onWheel={handleWheel}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      {embedUrl ? (
        <iframe
          key={embedUrl}
          src={embedUrl}
          title={`${drama.title} — Episode ${episode}`}
          allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
          allowFullScreen
          referrerPolicy="origin"
          className="absolute inset-0 size-full border-0 bg-black"
        />
      ) : (
        <video
          key={token}
          ref={videoRef}
          poster={drama.poster}
          playsInline
          preload="auto"
          muted={muted}
          onLoadedMetadata={handleLoadedMetadata}
          onTimeUpdate={handleTimeUpdate}
          onEnded={handleEnded}
          onWaiting={() => setBuffering(true)}
          onPlaying={() => {
            setBuffering(false)
            setPlaying(true)
            setVideoError(false)
          }}
          onCanPlay={() => setBuffering(false)}
          onPause={() => {
            if (endedRef.current) return
            setPlaying(false)
            if (hasPlayedRef.current && timeRef.current > 0.5) {
              reportProgress(episodeRef.current, timeRef.current)
            }
          }}
          onError={handleMediaElementError}
          className="absolute inset-0 size-full object-cover"
        />
      )}

      {!embedUrl && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 z-[3] h-36 bg-gradient-to-b from-black/85 via-black/35 to-transparent"
        />
      )}
      {!embedUrl && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 z-[3] h-64 bg-gradient-to-t from-black via-black/70 to-transparent"
        />
      )}

      {!embedUrl && !ended && !videoError && (
        <button
          type="button"
          onClick={togglePlay}
          aria-label={playing ? 'Pause episode' : 'Play episode'}
          className="absolute inset-0 z-[5] cursor-default focus-visible:outline-none"
        />
      )}

      {!embedUrl && buffering && !videoError && !ended && (
        <span className="pointer-events-none absolute left-1/2 top-1/2 z-10 grid -translate-x-1/2 -translate-y-1/2 place-items-center text-white">
          <Loader2 className="size-8 animate-spin" aria-hidden="true" />
        </span>
      )}

      {!embedUrl && !playing && !buffering && !ended && !videoError && (
        <span className="pointer-events-none absolute left-1/2 top-1/2 z-10 grid size-16 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border border-white/20 bg-black/50 text-white backdrop-blur-md">
          <Play className="ml-1 size-7 fill-current" aria-hidden="true" />
        </span>
      )}

      {!embedUrl && audioBlocked && !ended && !videoError && (
        <button
          type="button"
          onClick={toggleSound}
          className="absolute left-1/2 top-[74px] z-20 inline-flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-primary px-3.5 py-2 text-[12px] font-bold text-primary-foreground shadow-lg transition active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
        >
          <Volume2 className="size-4" aria-hidden="true" />
          Tap for sound
        </button>
      )}

      {/* The embed loads DramaBee's full watch page, so its own header sits
          behind this bar. An opaque bar covers it and keeps our chrome clear. */}
      <div
        className={cn(
          'absolute inset-x-0 top-0 z-20 flex items-center gap-3 px-4 pt-4',
          embedUrl
            ? 'border-b border-white/10 bg-background pb-7'
            : 'bg-gradient-to-b from-black/75 to-transparent pb-10',
        )}
      >
        <button
          type="button"
          onClick={handleExit}
          aria-label="Back to Home"
          className="grid size-10 shrink-0 place-items-center rounded-full border border-white/15 bg-black/40 text-white backdrop-blur-md transition hover:bg-black/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
        >
          <ArrowLeft className="size-5" aria-hidden="true" />
        </button>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-white/65">
            Episode {episode} / {total}
          </p>
          <p className="truncate text-[14px] font-semibold text-white">{drama.title}</p>
        </div>
      </div>

      <div className="absolute bottom-[calc(136px+env(safe-area-inset-bottom))] right-3 z-20 flex flex-col items-center gap-4">
        <RailButton
          label={pref.liked ? 'Liked' : 'Like'}
          onClick={toggleLike}
          active={pref.liked}
          pressed={pref.liked}
        >
          <Heart className={cn('size-5', pref.liked && 'fill-current')} aria-hidden="true" />
        </RailButton>
        <RailButton label="Episodes" onClick={() => setEpisodesOpen(true)}>
          <ListVideo className="size-5" aria-hidden="true" />
        </RailButton>
        <RailButton
          label={pref.saved ? 'Saved' : 'Save'}
          onClick={toggleSave}
          active={pref.saved}
          pressed={pref.saved}
        >
          <Bookmark className={cn('size-5', pref.saved && 'fill-current')} aria-hidden="true" />
        </RailButton>
      </div>

      {!embedUrl && (
      <div className="absolute inset-x-0 bottom-0 z-20 px-4 pb-[max(0.9rem,env(safe-area-inset-bottom))] pt-6">
        <input
          type="range"
          min={0}
          max={Math.max(duration, 1)}
          step={0.05}
          value={Math.min(currentTime, Math.max(duration, 1))}
          onChange={(event) => seek(Number(event.target.value))}
          aria-label="Seek within episode"
          aria-valuetext={`${formatTime(currentTime)} of ${formatTime(duration)}`}
          className="h-1 w-full cursor-pointer appearance-none rounded-full outline-none [&::-webkit-slider-thumb]:size-3.5 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:shadow-md focus-visible:ring-2 focus-visible:ring-white/70 [&::-moz-range-thumb]:size-3.5 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-white"
          style={{
            background: `linear-gradient(to right, var(--primary) ${progressPercent}%, rgba(255,255,255,0.28) ${progressPercent}%)`,
          }}
        />
        <div className="mt-1.5 flex items-center justify-between text-[11px] font-medium tabular-nums text-white/65">
          <span>{formatTime(currentTime)}</span>
          <span>-{formatTime(remaining)}</span>
        </div>

        <div className="mt-3 flex items-center justify-center gap-1.5">
          <ControlPill
            onClick={toggleSound}
            active={!muted}
            label={muted ? 'Unmute episode' : 'Mute episode'}
          >
            {muted ? (
              <VolumeX className="size-3.5" aria-hidden="true" />
            ) : (
              <Volume2 className="size-3.5" aria-hidden="true" />
            )}
            {muted ? 'Muted' : 'Sound'}
          </ControlPill>
          <ControlPill onClick={cycleSpeed} label={`Playback speed ${speedLabel(speed)}`}>
            {speedLabel(speed)}
          </ControlPill>
        </div>
      </div>
      )}

      {videoError && !embedUrl && (
        <div className="absolute inset-0 z-30 flex flex-col bg-black/85 px-6 pb-8 pt-4 backdrop-blur-md">
          <button
            type="button"
            onClick={handleExit}
            aria-label="Back to Home"
            className="grid size-10 place-items-center self-start rounded-full border border-white/15 bg-white/5 text-white transition hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <ArrowLeft className="size-5" aria-hidden="true" />
          </button>
          <div className="flex flex-1 flex-col items-center justify-center text-center">
            <span className="grid size-16 place-items-center rounded-2xl border border-white/10 bg-white/5 text-white/80">
              <RotateCw className="size-7" aria-hidden="true" />
            </span>
            <h2 className="mt-4 font-display text-3xl uppercase tracking-wide text-white">
              Scene interrupted
            </h2>
            <p className="mt-2 max-w-[270px] text-sm leading-relaxed text-white/65">
              This episode could not load. Check your connection and try again.
            </p>
            <button
              type="button"
              onClick={retryVideo}
              className="mt-5 inline-flex h-12 items-center gap-2 rounded-2xl bg-white px-6 text-sm font-bold text-black transition hover:bg-white/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <RotateCw className="size-4" aria-hidden="true" />
              Try again
            </button>
          </div>
        </div>
      )}

      {ad && <AdInterstitial ad={ad} onClose={finishAd} />}

      {!embedUrl && showNextStory && (
        <div className="pointer-events-none absolute inset-0 z-30 flex flex-col items-center justify-center bg-black/75 backdrop-blur-md">
          <Loader2 className="size-7 animate-spin text-primary" aria-hidden="true" />
          <p className="mt-3 text-[11px] font-semibold uppercase tracking-[0.22em] text-white/75">
            Next story
          </p>
          <p className="mt-1 font-display text-3xl uppercase tracking-wide text-white">Coming up</p>
        </div>
      )}

      <EpisodeSheet
        drama={drama}
        open={episodesOpen}
        onClose={() => setEpisodesOpen(false)}
        onPlay={playFromSheet}
        currentEpisode={episode}
      />
    </div>
  )
}
