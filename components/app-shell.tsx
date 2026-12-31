'use client'

import { AlertCircle, CheckCircle2, Info, Loader2, RotateCw, X } from 'lucide-react'
import Image from 'next/image'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import useSWR from 'swr'
import { BottomNav, type Tab } from '@/components/bottom-nav'
import { ForYouView } from '@/components/for-you-view'
import { HomeView } from '@/components/home-view'
import { MyListView } from '@/components/my-list-view'
import { ProfileView } from '@/components/profile-view'
import { RewardsView } from '@/components/rewards-view'
import { VipSheet } from '@/components/vip-sheet'
import {
  ViewerProvider,
  type Notify,
  type OptimisticUpdater,
  type ViewerContextValue,
} from '@/components/viewer-context'
import type { PlaybackPlan } from '@/lib/playback-types'
import type { ViewerAction, ViewerState } from '@/lib/types'
import type { CatalogResponse } from '@/lib/use-catalog'
import { cn } from '@/lib/utils'

type Payload = { state: ViewerState }

type Toast = { id: number; message: string; tone: 'info' | 'success' | 'error' }

const YOUTUBE_CHANNEL_URL = 'https://www.youtube.com/@rebeldramas'
const YOUTUBE_WELCOME_KEY = 'rebel-dramas-youtube-welcome-seen'

async function fetcher(url: string): Promise<Payload> {
  const response = await fetch(url, { cache: 'no-store' })
  const json = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(json.error ?? 'Could not start your session.')
  return json as Payload
}

type AppShellProps = {
  initialState: ViewerState | null
  initialPlay?: { dramaId: string; episode?: number } | null
  initialPlayback?: PlaybackPlan | null
  initialFeed?: CatalogResponse | null
  homeSeo?: ReactNode
}

export function AppShell({
  initialState,
  initialPlay,
  initialPlayback,
  initialFeed,
  homeSeo,
}: AppShellProps) {
  const { data, error, mutate } = useSWR<Payload>('/api/state', fetcher, {
    fallbackData: initialState ? { state: initialState } : undefined,
    revalidateIfStale: false,
    revalidateOnFocus: false,
    revalidateOnReconnect: false,
    shouldRetryOnError: false,
  })

  const [tab, setTab] = useState<Tab>(initialPlay ? 'forYou' : 'home')
  const [feedImmersive, setFeedImmersive] = useState(false)
  const [vipOpen, setVipOpen] = useState(false)
  const [welcomeOpen, setWelcomeOpen] = useState(false)
  const [launchRequest, setLaunchRequest] = useState<{
    dramaId: string
    episode?: number
    id: number
  } | null>(() =>
    initialPlay
      ? { dramaId: initialPlay.dramaId, episode: initialPlay.episode, id: 0 }
      : null,
  )
  const [toasts, setToasts] = useState<Toast[]>([])
  const toastCounter = useRef(0)
  const queueRef = useRef<Promise<void>>(Promise.resolve())
  const dataRef = useRef<Payload | undefined>(data)
  dataRef.current = data
  const state = data?.state

  useEffect(() => {
    try {
      if (window.localStorage.getItem(YOUTUBE_WELCOME_KEY) !== 'seen') {
        setWelcomeOpen(true)
      }
    } catch {
      setWelcomeOpen(true)
    }
  }, [])

  const dismissWelcome = useCallback(() => {
    try {
      window.localStorage.setItem(YOUTUBE_WELCOME_KEY, 'seen')
    } catch {
      // Dismiss for the current visit even if browser storage is unavailable.
    }
    setWelcomeOpen(false)
  }, [])

  const notify = useCallback<Notify>((message, tone = 'info') => {
    const id = ++toastCounter.current
    setToasts((previous) => [...previous.slice(-2), { id, message, tone }])
    window.setTimeout(() => {
      setToasts((previous) => previous.filter((toast) => toast.id !== id))
    }, 3200)
  }, [])

  const runAction = useCallback(
    (action: ViewerAction, optimistic?: OptimisticUpdater, options?: { silent?: boolean }) => {
      const run = queueRef.current.then(async () => {
        try {
          await mutate(
            async (current) => {
              const response = await fetch('/api/state', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(action),
              })
              const json = await response.json().catch(() => ({}))
              if (!response.ok) throw new Error(json.error ?? 'Something went wrong. Please try again.')
              return { state: json.state as ViewerState }
            },
            {
              optimisticData: optimistic
                ? (currentData) => {
                    const base = currentData ?? dataRef.current
                    if (!base) return currentData as Payload
                    return { state: optimistic(base.state) }
                  }
                : undefined,
              rollbackOnError: true,
              populateCache: true,
              revalidate: false,
            },
          )
          return true
        } catch (actionError) {
          if (!options?.silent) {
            notify(
              actionError instanceof Error ? actionError.message : 'Something went wrong. Please try again.',
              'error',
            )
          }
          return false
        }
      })
      queueRef.current = run.then(
        () => undefined,
        () => undefined,
      )
      return run
    },
    [mutate, notify],
  )

  const navigate = useCallback((next: Tab) => {
    setTab(next)
    if (next !== 'forYou') setFeedImmersive(false)
  }, [])

  const openVip = useCallback(() => setVipOpen(true), [])

  const launchDrama = useCallback((dramaId: string, episode?: number) => {
    setLaunchRequest({ dramaId, episode, id: Date.now() })
    setTab('forYou')
    setFeedImmersive(false)
  }, [])

  const contextValue = useMemo<ViewerContextValue | null>(() => {
    if (!state) return null
    return {
      state,
      tab,
      navigate,
      runAction,
      notify,
      openVip,
      launchDrama,
    }
  }, [state, tab, navigate, runAction, notify, openVip, launchDrama])

  const hideNav = tab === 'forYou' && feedImmersive
  const frameClass =
    'relative flex h-full w-full max-w-[430px] flex-col overflow-hidden bg-background shadow-[0_0_80px_rgba(0,0,0,0.6)] ring-1 ring-white/[0.06]'

  return (
    <div className="flex h-dvh w-full items-center justify-center overflow-hidden overscroll-none bg-background">
      {contextValue ? (
        <ViewerProvider value={contextValue}>
          <div id="watch" className={frameClass}>
            <main className="relative min-h-0 flex-1 overflow-hidden">
              {tab === 'home' && <HomeView initialFeed={initialFeed} seo={homeSeo} />}
              {tab === 'forYou' && (
                <ForYouView
                  onImmersiveChange={setFeedImmersive}
                  launchRequest={launchRequest}
                  onLaunchHandled={() => setLaunchRequest(null)}
                  initialPlayback={initialPlayback}
                />
              )}
              {tab === 'rewards' && <RewardsView />}
              {tab === 'myList' && <MyListView />}
              {tab === 'profile' && <ProfileView />}
            </main>

            {!hideNav && <BottomNav tab={tab} onChange={navigate} />}

            <VipSheet open={vipOpen} onClose={() => setVipOpen(false)} />

            {welcomeOpen && (
              <div
                className="absolute inset-0 z-[80] flex items-center justify-center bg-black/85 px-5 py-8 backdrop-blur-md"
                role="dialog"
                aria-modal="true"
                aria-labelledby="youtube-welcome-title"
                aria-describedby="youtube-welcome-description"
              >
                <div className="relative w-full max-w-[360px] overflow-hidden rounded-[28px] border border-white/10 bg-[#111114] px-6 pb-6 pt-8 text-center shadow-2xl">
                  <button
                    type="button"
                    onClick={dismissWelcome}
                    aria-label="Maybe later"
                    className="absolute right-3 top-3 grid size-9 place-items-center rounded-full text-white/55 transition hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
                  >
                    <X className="size-5" aria-hidden="true" />
                  </button>
                  <Image
                    src="/logo.png"
                    alt="Rebel Dramas"
                    width={64}
                    height={64}
                    className="mx-auto size-16 rounded-2xl object-cover"
                    priority
                  />
                  <p className="mt-5 font-display text-[13px] font-bold tracking-[0.22em] text-primary">
                    REBEL DRAMAS
                  </p>
                  <h1
                    id="youtube-welcome-title"
                    className="mt-3 font-display text-3xl uppercase leading-tight tracking-wide text-white"
                  >
                    Support our channel
                  </h1>
                  <p
                    id="youtube-welcome-description"
                    className="mt-3 text-sm leading-relaxed text-white/65"
                  >
                    Subscribe to our YouTube channel for the latest dramas, new releases and updates.
                  </p>
                  <a
                    href={YOUTUBE_CHANNEL_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={dismissWelcome}
                    className="mt-7 inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#ff0033] px-5 text-sm font-bold text-white shadow-lg shadow-red-950/30 transition hover:bg-[#e6002e] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#111114]"
                  >
                    <span aria-hidden="true" className="text-lg leading-none">▶</span>
                    Subscribe on YouTube
                  </a>
                  <button
                    type="button"
                    onClick={dismissWelcome}
                    className="mt-3 inline-flex h-11 w-full items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-sm font-semibold text-white/80 transition hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
                  >
                    Maybe later
                  </button>
                  <p className="mt-4 text-[11px] leading-relaxed text-white/40">
                    Subscribing is optional. You can watch either way.
                  </p>
                </div>
              </div>
            )}

            <div
              aria-live="polite"
              aria-atomic="true"
              className="pointer-events-none absolute inset-x-0 top-3 z-[70] flex flex-col items-center gap-2 px-4"
            >
              {toasts.map((toast) => (
                <div
                  key={toast.id}
                  className={cn(
                    'animate-reel-toast flex max-w-full items-center gap-2 rounded-full border px-4 py-2.5 text-[13px] font-medium shadow-2xl backdrop-blur-xl',
                    toast.tone === 'error'
                      ? 'border-destructive/40 bg-[#2a1012]/95 text-[#ffdada]'
                      : toast.tone === 'success'
                        ? 'border-gold/30 bg-surface-raised/95 text-gold'
                        : 'border-white/10 bg-surface-raised/95 text-foreground',
                  )}
                >
                  {toast.tone === 'error' ? (
                    <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
                  ) : toast.tone === 'success' ? (
                    <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
                  ) : (
                    <Info className="size-4 shrink-0 text-primary" aria-hidden="true" />
                  )}
                  <span>{toast.message}</span>
                </div>
              ))}
            </div>
          </div>
        </ViewerProvider>
      ) : (
        <div id="watch" className={cn(frameClass, 'items-center justify-center px-6')}>
          <div className="flex w-full max-w-[360px] flex-col items-center text-center">
            {error ? (
              <>
                <span className="grid size-14 place-items-center rounded-2xl border border-white/10 bg-surface">
                  <AlertCircle className="size-6 text-primary" aria-hidden="true" />
                </span>
                <h1 className="mt-5 font-display text-3xl tracking-wide text-foreground">
                  SESSION PAUSED
                </h1>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                  We could not reach your viewing profile. Check your connection and try again.
                </p>
                <button
                  type="button"
                  onClick={() => mutate()}
                  className="mt-6 inline-flex h-11 items-center gap-2 rounded-full bg-primary px-6 text-sm font-semibold text-primary-foreground transition hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <RotateCw className="size-4" aria-hidden="true" />
                  Try again
                </button>
              </>
            ) : (
              <>
                <Image
                  src="/logo.png"
                  alt="Rebel Dramas"
                  width={56}
                  height={56}
                  className="size-14 rounded-2xl object-cover"
                />
                <p className="mt-4 font-display text-2xl tracking-[0.14em] text-foreground">
                  REBEL DRAMAS
                </p>
                <Loader2 className="mt-5 size-5 animate-spin text-primary" aria-hidden="true" />
                <span className="sr-only">Loading your experience</span>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
