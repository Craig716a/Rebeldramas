'use client'

import { Bookmark, Clock3, Heart, Loader2, Radio, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import useSWR from 'swr'
import { BadgeTag, PosterImage } from '@/components/drama-bits'
import { DramaDetailSheet } from '@/components/drama-detail-sheet'
import { useViewer } from '@/components/viewer-context'
import type { Drama } from '@/lib/dramas'
import { jsonFetcher, type CatalogResponse } from '@/lib/use-catalog'
import { patchPreference, preferenceOf } from '@/lib/viewer-helpers'
import { cn } from '@/lib/utils'

type ListTab = 'following' | 'saved' | 'history' | 'likes'

const TABS: Array<{ id: ListTab; label: string }> = [
  { id: 'following', label: 'Following' },
  { id: 'saved', label: 'My List' },
  { id: 'history', label: 'History' },
  { id: 'likes', label: 'Likes' },
]

const EMPTY_COPY: Record<
  ListTab,
  { title: string; body: string; action: string; icon: typeof Bookmark }
> = {
  following: {
    title: 'Nothing followed yet',
    body: 'Follow a drama from its details page and its next episodes will wait for you here.',
    action: 'Browse stories',
    icon: Radio,
  },
  saved: {
    title: 'Your list is empty',
    body: 'Tap the bookmark on any drama to keep it close for later.',
    action: 'Browse stories',
    icon: Bookmark,
  },
  history: {
    title: 'No watch history yet',
    body: 'Start episode one of any story — we will pick up right where you paused.',
    action: 'Open For You',
    icon: Clock3,
  },
  likes: {
    title: 'No likes yet',
    body: 'Heart the dramas that stay with you and they will live here.',
    action: 'Browse stories',
    icon: Heart,
  },
}

export function MyListView() {
  const { state, runAction, notify, launchDrama, navigate } = useViewer()
  const [active, setActive] = useState<ListTab>('history')
  const [selected, setSelected] = useState<Drama | null>(null)

  const ids = useMemo(() => {
    return Object.entries(state.preferences)
      .filter(([, pref]) => {
        if (active === 'following') return pref.following
        if (active === 'saved') return pref.saved
        if (active === 'likes') return pref.liked
        return pref.progressEpisode > 0
      })
      .sort(([, first], [, second]) =>
        (second.updatedAt ?? '').localeCompare(first.updatedAt ?? ''),
      )
      .map(([id]) => id)
  }, [active, state.preferences])

  const { data, isLoading } = useSWR<CatalogResponse>(
    ids.length > 0 ? `/api/catalog?ids=${ids.join(',')}` : null,
    jsonFetcher,
    { revalidateOnFocus: false, revalidateOnReconnect: false, revalidateIfStale: false },
  )
  const dramas = data?.dramas ?? []
  const loadingList = ids.length > 0 && isLoading && dramas.length === 0

  const counts = useMemo(() => {
    const values: Record<ListTab, number> = { following: 0, saved: 0, history: 0, likes: 0 }
    for (const pref of Object.values(state.preferences)) {
      if (pref.following) values.following += 1
      if (pref.saved) values.saved += 1
      if (pref.liked) values.likes += 1
      if (pref.progressEpisode > 0) values.history += 1
    }
    return values
  }, [state.preferences])

  function openDrama(drama: Drama) {
    const pref = preferenceOf(state, drama.id)
    if (active === 'history' && pref.progressEpisode > 0) {
      launchDrama(drama.id, pref.progressEpisode)
      return
    }
    setSelected(drama)
  }

  function removeFromActive(drama: Drama) {
    if (active === 'saved') {
      void runAction(
        { type: 'drama/save', dramaId: drama.id, value: false },
        (current) => patchPreference(current, drama.id, { saved: false }),
      )
      notify('Removed from My List', 'success')
    } else if (active === 'likes') {
      void runAction(
        { type: 'drama/like', dramaId: drama.id, value: false },
        (current) => patchPreference(current, drama.id, { liked: false }),
      )
    } else if (active === 'following') {
      void runAction(
        { type: 'drama/follow', dramaId: drama.id, value: false },
        (current) => patchPreference(current, drama.id, { following: false }),
      )
      notify(`Unfollowed ${drama.title}`, 'success')
    }
  }

  const empty = EMPTY_COPY[active]
  const EmptyIcon = empty.icon

  return (
    <div className="flex h-full flex-col bg-background">
      <header className="flex shrink-0 items-end justify-between px-4 pb-2 pt-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-primary">Your library</p>
          <h1 className="mt-1 font-display text-[34px] uppercase leading-none tracking-wide text-foreground">
            My List
          </h1>
        </div>
        <button
          type="button"
          onClick={() => navigate('home')}
          className="h-9 rounded-full border border-white/[0.08] bg-surface px-3.5 text-[12px] font-semibold text-foreground transition hover:bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Browse
        </button>
      </header>

      <div className="no-scrollbar shrink-0 overflow-x-auto border-b border-white/[0.07] px-4">
        <div className="flex items-center gap-6" role="tablist" aria-label="My List sections">
          {TABS.map(({ id, label }) => {
            const selectedTab = active === id
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={selectedTab}
                onClick={() => setActive(id)}
                className={cn(
                  'relative flex shrink-0 items-center gap-1.5 whitespace-nowrap pb-3 pt-2 text-[13.5px] font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  selectedTab ? 'text-foreground' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {label}
                {counts[id] > 0 && (
                  <span
                    className={cn(
                      'rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none tabular-nums',
                      selectedTab ? 'bg-primary text-primary-foreground' : 'bg-surface-raised text-muted-foreground',
                    )}
                  >
                    {counts[id]}
                  </span>
                )}
                {selectedTab && (
                  <span className="absolute inset-x-0 -bottom-px h-[3px] rounded-t-full bg-primary" aria-hidden="true" />
                )}
              </button>
            )
          })}
        </div>
      </div>

      <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto">
        {loadingList ? (
          <div className="flex items-center justify-center gap-2 pt-16 text-[13px] text-muted-foreground">
            <Loader2 className="size-4 animate-spin text-primary" aria-hidden="true" />
            Loading your dramas
          </div>
        ) : dramas.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center px-8 pb-10 text-center">
            <span className="grid size-16 place-items-center rounded-2xl border border-white/[0.08] bg-surface text-muted-foreground">
              <EmptyIcon className="size-7" aria-hidden="true" />
            </span>
            <h2 className="mt-4 font-display text-[26px] uppercase leading-none tracking-wide text-foreground">
              {empty.title}
            </h2>
            <p className="mt-2 max-w-[270px] text-pretty text-[13.5px] leading-relaxed text-muted-foreground">
              {empty.body}
            </p>
            <button
              type="button"
              onClick={() => navigate(active === 'history' ? 'forYou' : 'home')}
              className="mt-5 h-11 rounded-full bg-primary px-6 text-sm font-bold text-primary-foreground shadow-[0_10px_28px_-12px] shadow-primary/70 transition hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {empty.action}
            </button>
          </div>
        ) : (
          <div key={active} className="grid grid-cols-3 gap-x-2.5 gap-y-4 px-4 pb-6 pt-3.5">
            {dramas.map((drama, position) => {
              const pref = preferenceOf(state, drama.id)
              const percent = Math.min(100, (pref.progressEpisode / Math.max(drama.episodeCount, 1)) * 100)
              return (
                <article
                  key={drama.id}
                  className="animate-reel-rise group relative"
                  style={{ animationDelay: `${Math.min(position, 8) * 35}ms` }}
                >
                  <button
                    type="button"
                    onClick={() => openDrama(drama)}
                    aria-label={
                      active === 'history'
                        ? `Continue ${drama.title} at episode ${pref.progressEpisode}`
                        : `Open ${drama.title}`
                    }
                    className="block w-full text-left focus-visible:outline-none"
                  >
                    <div className="relative aspect-[2/3] overflow-hidden rounded-xl bg-surface ring-1 ring-white/[0.06] transition group-hover:ring-primary/50 group-focus-visible:ring-2 group-focus-visible:ring-primary">
                      <PosterImage drama={drama} sizes="(max-width: 430px) 30vw, 130px" />
                      <div
                        aria-hidden="true"
                        className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/75 via-black/15 to-transparent"
                      />
                      {drama.badge && (
                        <BadgeTag
                          badge={drama.badge}
                          className="absolute left-1.5 top-1.5 origin-top-left scale-90"
                        />
                      )}
                      {active === 'history' && (
                        <span className="absolute bottom-1.5 left-1.5 rounded-md bg-black/65 px-1.5 py-1 text-[10px] font-bold leading-none text-white backdrop-blur-sm">
                          EP {pref.progressEpisode}
                        </span>
                      )}
                      {active === 'history' && (
                        <span
                          aria-hidden="true"
                          className="absolute inset-x-0 bottom-0 h-[3px] bg-white/15"
                        >
                          <span
                            className="block h-full bg-primary"
                            style={{ width: `${percent}%` }}
                          />
                        </span>
                      )}
                    </div>
                    <h3 className="mt-2 line-clamp-2 min-h-[2.5em] text-[12.5px] font-semibold leading-snug text-foreground">
                      {drama.title}
                    </h3>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      {active === 'history'
                        ? `EP.${pref.progressEpisode}/EP.${drama.episodeCount}`
                        : (drama.primaryTrope ?? 'Short drama')}
                    </p>
                  </button>

                  {active !== 'history' && (
                    <button
                      type="button"
                      onClick={() => removeFromActive(drama)}
                      aria-label={
                        active === 'saved'
                          ? `Remove ${drama.title} from My List`
                          : active === 'likes'
                            ? `Unlike ${drama.title}`
                            : `Unfollow ${drama.title}`
                      }
                      className="absolute right-1.5 top-1.5 z-10 grid size-7 place-items-center rounded-full border border-white/15 bg-black/60 text-white backdrop-blur-md transition hover:bg-black/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                    >
                      {active === 'likes' ? (
                        <Heart className="size-3.5 fill-primary text-primary" aria-hidden="true" />
                      ) : active === 'saved' ? (
                        <Bookmark className="size-3.5 fill-current" aria-hidden="true" />
                      ) : (
                        <Trash2 className="size-3.5" aria-hidden="true" />
                      )}
                    </button>
                  )}
                </article>
              )
            })}
          </div>
        )}
      </div>

      <DramaDetailSheet drama={selected} onClose={() => setSelected(null)} />
    </div>
  )
}
