'use client'

import { ArrowLeft, Bookmark, Heart, ListVideo, Loader2, Play, RotateCw, Volume2 } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { BadgeTag, PosterImage } from '@/components/drama-bits'
import { EpisodeSheet } from '@/components/episode-sheet'
import { PlayerView } from '@/components/player-view'
import { PreviewVideo } from '@/components/preview-video'
import { useViewer } from '@/components/viewer-context'
import type { Drama } from '@/lib/dramas'
import type { PlaybackPlan } from '@/lib/playback-types'
import { jsonFetcher, type CatalogResponse } from '@/lib/use-catalog'
import { patchPreference, preferenceOf } from '@/lib/viewer-helpers'
import { cn } from '@/lib/utils'

type LaunchRequest = { dramaId: string; episode?: number; id: number } | null

type ForYouViewProps = {
  onImmersiveChange: (immersive: boolean) => void
  launchRequest: LaunchRequest
  onLaunchHandled: () => void
  initialPlayback?: PlaybackPlan | null
}

type PlayerSession = { key: number; episode: number; seconds: number }

const FEED_PAGE_SIZE = 12

// The immersive feed is rebuilt every time the For You tab mounts; keeping the
// pages already fetched for the session avoids re-requesting them from the
// Worker each time the tab is opened again.
let cachedFeed: { dramas: Drama[]; nextPage: number; hasMore: boolean } | null = null

function CoverAction({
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
            : 'border-white/15 bg-black/40 text-white hover:bg-black/60',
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

export function ForYouView({
  onImmersiveChange,
  launchRequest,
  onLaunchHandled,
  initialPlayback,
}: ForYouViewProps) {
  const { state, runAction, notify, navigate } = useViewer()
  const [dramas, setDramas] = useState<Drama[]>(() => cachedFeed?.dramas ?? [])
  const [feedLoading, setFeedLoading] = useState(() => !cachedFeed)
  const [feedError, setFeedError] = useState(false)
  const [index, setIndex] = useState(0)
  const [player, setPlayer] = useState<PlayerSession | null>(null)
  const [episodesOpen, setEpisodesOpen] = useState(false)
  const [previewEnabled, setPreviewEnabled] = useState(false)
  const [previewAudioBlocked, setPreviewAudioBlocked] = useState(false)
  const [previewSoundRetry, setPreviewSoundRetry] = useState(0)
  const sessionRef = useRef(0)
  const handledLaunchRef = useRef<number | null>(null)
  const wheelLockRef = useRef(0)
  const touchStartRef = useRef<{ x: number; y: number } | null>(null)
  const dramasRef = useRef<Drama[]>([])
  const pageRef = useRef(cachedFeed?.nextPage ?? 0)
  const hasMoreRef = useRef(cachedFeed ? cachedFeed.hasMore : true)
  const loadingRef = useRef(false)

  dramasRef.current = dramas

  const loadFeedPage = useCallback(async () => {
    if (loadingRef.current || !hasMoreRef.current) return
    loadingRef.current = true
    try {
      const data = await jsonFetcher<CatalogResponse>(
        `/api/catalog?section=new&page=${pageRef.current}&limit=${FEED_PAGE_SIZE}`,
      )
      pageRef.current = data.page + 1
      hasMoreRef.current = data.hasMore
      setDramas((current) => {
        const seen = new Set(current.map((item) => item.id))
        const next = [...current, ...data.dramas.filter((item) => !seen.has(item.id))]
        dramasRef.current = next
        cachedFeed = { dramas: next, nextPage: pageRef.current, hasMore: hasMoreRef.current }
        return next
      })
      setFeedError(false)
    } catch {
      setFeedError(true)
    } finally {
      loadingRef.current = false
      setFeedLoading(false)
    }
  }, [])

  useEffect(() => {
    if (cachedFeed) return
    void loadFeedPage()
  }, [loadFeedPage])

  useEffect(() => {
    if (dramas.length > 0 && index >= dramas.length - 3) void loadFeedPage()
  }, [dramas.length, index, loadFeedPage])

  const inPlayer = player !== null
  const drama = dramas[index]
  const pref = preferenceOf(state, drama?.id ?? '')
  const total = dramas.length

  useEffect(() => {
    onImmersiveChange(inPlayer)
    return () => {
      if (inPlayer) onImmersiveChange(false)
    }
  }, [inPlayer, onImmersiveChange])

  useEffect(() => {
    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
    setPreviewEnabled(!motionQuery.matches)
    const onChange = (event: MediaQueryListEvent) => setPreviewEnabled(!event.matches)
    motionQuery.addEventListener('change', onChange)
    return () => motionQuery.removeEventListener('change', onChange)
  }, [])

  const openPlayer = useCallback((dramaIndex: number, episode: number, seconds: number) => {
    sessionRef.current += 1
    setIndex(dramaIndex)
    setPlayer({ key: sessionRef.current, episode, seconds })
  }, [])

  const resolveDrama = useCallback(async (dramaId: string): Promise<number> => {
    const existing = dramasRef.current.findIndex((item) => item.id === dramaId)
    if (existing >= 0) return existing
    try {
      const data = await jsonFetcher<{ drama: Drama }>(`/api/dramas/${dramaId}`)
      const next = [...dramasRef.current, data.drama]
      dramasRef.current = next
      cachedFeed = { dramas: next, nextPage: pageRef.current, hasMore: hasMoreRef.current }
      setDramas(next)
      return next.length - 1
    } catch {
      return -1
    }
  }, [])

  useEffect(() => {
    if (!launchRequest) return
    if (handledLaunchRef.current === launchRequest.id) return
    handledLaunchRef.current = launchRequest.id

    void (async () => {
      const requestedIndex = await resolveDrama(launchRequest.dramaId)
      if (requestedIndex === -1) {
        notify('That drama could not be found.', 'error')
        onLaunchHandled()
        return
      }

      const requestedDrama = dramasRef.current[requestedIndex]
      const requestedPref = preferenceOf(state, requestedDrama.id)
      const fallbackEpisode = requestedPref.progressEpisode > 0 ? requestedPref.progressEpisode : 1
      const episode = Math.min(
        Math.max(launchRequest.episode ?? fallbackEpisode, 1),
        requestedDrama.episodeCount,
      )

      const canResume =
        requestedPref.progressEpisode === episode && requestedPref.progressSeconds > 0.5
      openPlayer(requestedIndex, episode, canResume ? requestedPref.progressSeconds : 0)
      onLaunchHandled()
    })()
  }, [launchRequest, notify, onLaunchHandled, openPlayer, resolveDrama, state])

  const handleNextDrama = useCallback(() => {
    const length = dramasRef.current.length
    if (length === 0) return
    openPlayer((index + 1) % length, 1, 0)
  }, [index, openPlayer])

  const handleExit = useCallback(() => {
    setEpisodesOpen(false)
    setPlayer(null)
    navigate('home')
  }, [navigate])

  function goToCover(offset: number) {
    setIndex((current) => {
      const length = dramasRef.current.length
      if (length === 0) return 0
      return (current + offset + length) % length
    })
  }

  function handleCoverWheel(event: React.WheelEvent<HTMLDivElement>) {
    if (episodesOpen || inPlayer) return
    if (Math.abs(event.deltaY) < 20) return
    const now = Date.now()
    if (now - wheelLockRef.current < 700) return
    wheelLockRef.current = now
    goToCover(event.deltaY > 0 ? 1 : -1)
  }

  function handleCoverTouchStart(event: React.TouchEvent<HTMLDivElement>) {
    const target = event.target as HTMLElement
    if (episodesOpen || target.closest('[role="dialog"]')) {
      touchStartRef.current = null
      return
    }
    if (event.touches.length !== 1) {
      touchStartRef.current = null
      return
    }
    touchStartRef.current = { x: event.touches[0].clientX, y: event.touches[0].clientY }
  }

  function handleCoverTouchEnd(event: React.TouchEvent<HTMLDivElement>) {
    const start = touchStartRef.current
    touchStartRef.current = null
    if (!start || episodesOpen) return
    const touch = event.changedTouches[0]
    if (!touch) return
    const deltaX = touch.clientX - start.x
    const deltaY = touch.clientY - start.y
    if (Math.abs(deltaY) < 55 || Math.abs(deltaY) < Math.abs(deltaX) * 1.4) return
    goToCover(deltaY < 0 ? 1 : -1)
  }

  function playFromCover(episode: number) {
    if (!drama) return
    const canResume = pref.progressEpisode === episode && pref.progressSeconds > 0.5
    setEpisodesOpen(false)
    openPlayer(index, episode, canResume ? pref.progressSeconds : 0)
  }

  function startWatching() {
    if (!drama) return
    const targetEpisode =
      pref.progressEpisode > 0 ? Math.min(pref.progressEpisode, drama.episodeCount) : 1
    const canResume = pref.progressEpisode === targetEpisode && pref.progressSeconds > 0.5
    setEpisodesOpen(false)
    openPlayer(index, targetEpisode, canResume ? pref.progressSeconds : 0)
  }

  function toggleLike() {
    if (!drama) return
    const next = !pref.liked
    void runAction(
      { type: 'drama/like', dramaId: drama.id, value: next },
      (current) => patchPreference(current, drama.id, { liked: next }),
    )
  }

  async function toggleSave() {
    if (!drama) return
    const next = !pref.saved
    const ok = await runAction(
      { type: 'drama/save', dramaId: drama.id, value: next },
      (current) => patchPreference(current, drama.id, { saved: next }),
    )
    if (ok) notify(next ? 'Added to My List' : 'Removed from My List', 'success')
  }

  if (player && drama) {
    return (
      <PlayerView
        key={player.key}
        drama={drama}
        initialEpisode={player.episode}
        initialSeconds={player.seconds}
        initialPlayback={initialPlayback?.dramaId === drama.id ? initialPlayback : null}
        onExit={handleExit}
        onNextDrama={handleNextDrama}
      />
    )
  }

  if (!drama) {
    return (
      <div className="flex h-full flex-col items-center justify-center bg-background px-8 text-center">
        {feedLoading ? (
          <>
            <Loader2 className="size-6 animate-spin text-primary" aria-hidden="true" />
            <p className="mt-4 text-sm text-muted-foreground">Finding your next drama</p>
          </>
        ) : feedError ? (
          <>
            <p className="font-display text-2xl uppercase tracking-wide text-foreground">Feed paused</p>
            <button
              type="button"
              onClick={() => {
                setFeedLoading(true)
                hasMoreRef.current = true
                void loadFeedPage()
              }}
              className="mt-4 inline-flex h-10 items-center gap-2 rounded-full bg-primary px-5 text-sm font-bold text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <RotateCw className="size-4" aria-hidden="true" />
              Try again
            </button>
          </>
        ) : (
          <>
            <p className="font-display text-2xl uppercase tracking-wide text-foreground">No dramas yet</p>
            <p className="mt-2 text-sm text-muted-foreground">The catalog is empty right now.</p>
          </>
        )}
      </div>
    )
  }

  return (
    <div
      className="relative h-full w-full overflow-hidden bg-background"
      onWheel={handleCoverWheel}
      onTouchStart={handleCoverTouchStart}
      onTouchEnd={handleCoverTouchEnd}
    >
      <div key={`${drama.id}-art`} className="absolute inset-0 bg-surface">
        <PosterImage
          drama={drama}
          priority
          decorative
          sizes="430px"
          className="object-[center_26%]"
        />
        {previewEnabled && (
          <PreviewVideo
            key={`${drama.id}-preview`}
            src={drama.previewUrl ?? null}
            poster={drama.poster}
            sound
            paused={episodesOpen}
            soundRetry={previewSoundRetry}
            onAudioBlocked={setPreviewAudioBlocked}
          />
        )}
      </div>
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-b from-black/60 via-black/5 to-black/95"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-3/5 bg-gradient-to-t from-black via-black/60 to-transparent"
      />

      <div className="relative z-10 flex h-full flex-col">
        <div className="flex shrink-0 items-center justify-between gap-2 px-4 pt-4">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={() => navigate('home')}
              aria-label="Back to Home"
              className="grid size-10 shrink-0 place-items-center rounded-full border border-white/15 bg-black/35 text-white backdrop-blur-md transition hover:bg-black/55 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              <ArrowLeft className="size-5" aria-hidden="true" />
            </button>
            <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-black/35 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-white/85 backdrop-blur-md">
              <span className="size-1.5 rounded-full bg-primary" aria-hidden="true" />
              For You
            </span>
          </div>
          <span className="shrink-0 text-[11px] font-semibold tabular-nums tracking-[0.16em] text-white/65">
            {String(index + 1).padStart(2, '0')} / {String(total).padStart(2, '0')}
          </span>
        </div>

        {previewEnabled && previewAudioBlocked && !episodesOpen && (
          <button
            type="button"
            onClick={() => setPreviewSoundRetry((value) => value + 1)}
            className="absolute left-1/2 top-[74px] z-20 inline-flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-primary px-3.5 py-2 text-[12px] font-bold text-primary-foreground shadow-lg transition active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <Volume2 className="size-4" aria-hidden="true" />
            Tap for sound
          </button>
        )}

        <div className="flex min-h-0 flex-1 items-end p-4">
          <div className="flex w-full items-end gap-3">
            <div key={drama.id} className="animate-reel-rise min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                {drama.badge && <BadgeTag badge={drama.badge} />}
                <span className="rounded-md bg-black/45 px-2 py-1 text-[10px] font-semibold text-white/85 backdrop-blur-sm">
                  {drama.episodeCount} episodes
                </span>
              </div>
              <h1 className="mt-2.5 line-clamp-2 text-balance font-display text-[36px] uppercase leading-[0.94] tracking-[0.01em] text-white drop-shadow-[0_2px_16px_rgba(0,0,0,0.75)]">
                {drama.title}
              </h1>
              <p className="mt-2 line-clamp-2 text-pretty text-[13.5px] font-medium leading-snug text-white/85 [text-shadow:0_1px_8px_rgba(0,0,0,0.85)]">
                {drama.primaryTrope ? `${drama.primaryTrope} · ` : ''}
                All {drama.episodeCount} episodes free to watch.
              </p>
              <button
                type="button"
                onClick={startWatching}
                className="mt-4 flex h-13 w-full items-center justify-between gap-2 rounded-2xl bg-primary px-4 text-primary-foreground shadow-[0_14px_34px_-12px] shadow-primary/80 transition hover:bg-primary/90 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <span className="flex items-center gap-2 text-[15px] font-bold">
                  <Play className="size-4 fill-current" aria-hidden="true" />
                  {pref.progressEpisode > 0
                    ? `Continue episode ${Math.min(pref.progressEpisode, drama.episodeCount)}`
                    : 'Watch now'}
                </span>
                <span className="flex items-center gap-1.5 text-[11.5px] font-semibold text-white/90">
                  <Volume2 className="size-3.5" aria-hidden="true" />
                  Sound on
                </span>
              </button>
              <p className="mt-2 text-[11px] text-white/60">
                {pref.progressEpisode > 0
                  ? `Picking up at episode ${Math.min(pref.progressEpisode, drama.episodeCount)}`
                  : 'Starts from episode 1'}{' '}
                · All episodes free
              </p>
            </div>

            <div className="flex shrink-0 flex-col items-center gap-4 pb-9">
              <CoverAction
                label={pref.liked ? 'Liked' : 'Like'}
                onClick={toggleLike}
                active={pref.liked}
                pressed={pref.liked}
              >
                <Heart className={cn('size-5', pref.liked && 'fill-current')} aria-hidden="true" />
              </CoverAction>
              <CoverAction label="Episodes" onClick={() => setEpisodesOpen(true)}>
                <ListVideo className="size-5" aria-hidden="true" />
              </CoverAction>
              <CoverAction
                label={pref.saved ? 'Saved' : 'Save'}
                onClick={toggleSave}
                active={pref.saved}
                pressed={pref.saved}
              >
                <Bookmark className={cn('size-5', pref.saved && 'fill-current')} aria-hidden="true" />
              </CoverAction>
            </div>
          </div>
        </div>
      </div>

      <EpisodeSheet
        drama={drama}
        open={episodesOpen}
        onClose={() => setEpisodesOpen(false)}
        onPlay={playFromCover}
        currentEpisode={pref.progressEpisode > 0 ? pref.progressEpisode : 1}
      />
    </div>
  )
}
