'use client'

import { Bell, BellRing, Bookmark, Heart, Play, Share2, X } from 'lucide-react'
import useSWR from 'swr'
import { BadgeTag, PosterImage } from '@/components/drama-bits'
import { BottomSheet } from '@/components/ui/sheet'
import { useViewer } from '@/components/viewer-context'
import { copyToClipboard } from '@/lib/clipboard'
import { formatTime, type Drama } from '@/lib/dramas'
import { jsonFetcher } from '@/lib/use-catalog'
import { patchPreference, preferenceOf } from '@/lib/viewer-helpers'
import { cn } from '@/lib/utils'

type DramaDetailSheetProps = {
  drama: Drama | null
  onClose: () => void
}

export function DramaDetailSheet({ drama, onClose }: DramaDetailSheetProps) {
  const { state, runAction, notify, launchDrama } = useViewer()
  const { data, isLoading } = useSWR<{ drama: Drama }>(
    drama ? `/api/dramas/${drama.id}` : null,
    jsonFetcher,
    { revalidateOnFocus: false },
  )

  if (!drama) return null
  const detail = data?.drama ?? drama
  const pref = preferenceOf(state, detail.id)
  const episode = pref.progressEpisode > 0 ? pref.progressEpisode : 1
  const total = detail.episodeCount
  const hasProgress = pref.progressEpisode > 0
  const progressPercent = hasProgress ? Math.min(100, (pref.progressEpisode / total) * 100) : 0
  const releaseYear = detail.releaseDate ? new Date(detail.releaseDate).getFullYear() : null

  async function toggleLike() {
    const next = !pref.liked
    await runAction(
      { type: 'drama/like', dramaId: detail.id, value: next },
      (current) => patchPreference(current, detail.id, { liked: next }),
    )
  }

  async function toggleSave() {
    const next = !pref.saved
    const ok = await runAction(
      { type: 'drama/save', dramaId: detail.id, value: next },
      (current) => patchPreference(current, detail.id, { saved: next }),
    )
    if (ok) notify(next ? 'Added to My List' : 'Removed from My List', 'success')
  }

  async function toggleFollow() {
    const next = !pref.following
    const ok = await runAction(
      { type: 'drama/follow', dramaId: detail.id, value: next },
      (current) => patchPreference(current, detail.id, { following: next }),
    )
    if (ok) notify(next ? `Following ${detail.title}` : `Unfollowed ${detail.title}`, 'success')
  }

  async function share() {
    const url = new URL(window.location.href)
    url.searchParams.set('drama', detail.id)
    const shareData = {
      title: detail.title,
      text: detail.synopsis ?? `${detail.title} on Rebel Dramas`,
      url: url.toString(),
    }
    try {
      if (navigator.share) {
        await navigator.share(shareData)
        return
      }
    } catch (error) {
      if ((error as DOMException).name === 'AbortError') return
    }
    const copied = await copyToClipboard(url.toString())
    notify(copied ? 'Link copied to clipboard' : 'Could not copy the link', copied ? 'success' : 'error')
  }

  function watch() {
    launchDrama(detail.id, episode)
    onClose()
  }

  return (
    <BottomSheet open={Boolean(drama)} onClose={onClose} label={`${detail.title} details`}>
      <div className="no-scrollbar overflow-y-auto">
        <div className="relative h-48 w-full shrink-0 overflow-hidden">
          <PosterImage
            drama={detail}
            decorative
            sizes="430px"
            priority
            className="object-[center_25%]"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-surface via-surface/25 to-black/35"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close drama details"
            className="absolute right-4 top-3 grid size-9 place-items-center rounded-full border border-white/15 bg-black/45 text-white backdrop-blur-md transition hover:bg-black/65 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
          {detail.badge && <BadgeTag badge={detail.badge} className="absolute left-4 top-3" />}
          <div className="absolute inset-x-0 bottom-0 px-5 pb-1">
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-white/70">
              {detail.primaryTrope ?? 'Short drama'}
            </p>
            <h2 className="mt-1 text-balance font-display text-[34px] uppercase leading-[0.98] tracking-wide text-white">
              {detail.title}
            </h2>
          </div>
        </div>

        <div className="px-5 pb-5 pt-3">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <span className="text-[12px] font-semibold text-gold">{total} episodes</span>
            {releaseYear && <span className="text-[12px] text-muted-foreground">{releaseYear}</span>}
            <span className="text-[12px] text-muted-foreground">Full episodes</span>
          </div>

          {detail.tropes && detail.tropes.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {detail.tropes.map((trope) => (
                <span
                  key={trope}
                  className="rounded-full border border-white/[0.08] bg-surface-raised px-2.5 py-1 text-[11px] font-medium text-foreground"
                >
                  {trope}
                </span>
              ))}
            </div>
          )}

          <p className="mt-3 text-pretty text-[13.5px] leading-relaxed text-muted-foreground">
            {detail.synopsis
              ? detail.synopsis
              : isLoading
                ? 'Loading synopsis…'
                : 'No synopsis has been published for this drama yet.'}
          </p>

          {hasProgress && (
            <div className="mt-4 rounded-2xl border border-white/[0.07] bg-surface-raised/60 p-3.5">
              <div className="flex items-center justify-between text-[12px]">
                <span className="font-semibold text-foreground">
                  Episode {pref.progressEpisode} of {total}
                </span>
                <span className="tabular-nums text-muted-foreground">
                  paused at {formatTime(pref.progressSeconds)}
                </span>
              </div>
              <div className="mt-2 h-1 overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-primary"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={watch}
            className="mt-4 flex h-13 w-full items-center justify-center gap-2 rounded-2xl bg-primary text-[15px] font-bold text-primary-foreground shadow-[0_10px_30px_-10px] shadow-primary/70 transition hover:bg-primary/90 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Play className="size-4 fill-current" aria-hidden="true" />
            {hasProgress ? `Continue episode ${episode}` : 'Watch episode 1'}
          </button>

          <div className="mt-3 grid grid-cols-4 gap-1.5">
            <button
              type="button"
              onClick={toggleLike}
              aria-pressed={pref.liked}
              className={cn(
                'flex h-12 flex-col items-center justify-center gap-1 rounded-xl border text-[10.5px] font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                pref.liked
                  ? 'border-primary/40 bg-primary/10 text-primary'
                  : 'border-white/[0.07] bg-surface-raised/70 text-muted-foreground hover:text-foreground',
              )}
            >
              <Heart className={cn('size-4', pref.liked && 'fill-current')} aria-hidden="true" />
              {pref.liked ? 'Liked' : 'Like'}
            </button>
            <button
              type="button"
              onClick={toggleSave}
              aria-pressed={pref.saved}
              className={cn(
                'flex h-12 flex-col items-center justify-center gap-1 rounded-xl border text-[10.5px] font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                pref.saved
                  ? 'border-gold/40 bg-gold/10 text-gold'
                  : 'border-white/[0.07] bg-surface-raised/70 text-muted-foreground hover:text-foreground',
              )}
            >
              <Bookmark className={cn('size-4', pref.saved && 'fill-current')} aria-hidden="true" />
              {pref.saved ? 'Saved' : 'My List'}
            </button>
            <button
              type="button"
              onClick={toggleFollow}
              aria-pressed={pref.following}
              className={cn(
                'flex h-12 flex-col items-center justify-center gap-1 rounded-xl border text-[10.5px] font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                pref.following
                  ? 'border-primary/40 bg-primary/10 text-primary'
                  : 'border-white/[0.07] bg-surface-raised/70 text-muted-foreground hover:text-foreground',
              )}
            >
              {pref.following ? (
                <BellRing className="size-4" aria-hidden="true" />
              ) : (
                <Bell className="size-4" aria-hidden="true" />
              )}
              {pref.following ? 'Following' : 'Follow'}
            </button>
            <button
              type="button"
              onClick={share}
              className="flex h-12 flex-col items-center justify-center gap-1 rounded-xl border border-white/[0.07] bg-surface-raised/70 text-[10.5px] font-medium text-muted-foreground transition hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Share2 className="size-4" aria-hidden="true" />
              Share
            </button>
          </div>
        </div>
      </div>
    </BottomSheet>
  )
}
