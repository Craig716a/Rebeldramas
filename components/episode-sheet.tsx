'use client'

import { Crown, Play, X } from 'lucide-react'
import { BottomSheet } from '@/components/ui/sheet'
import { useViewer } from '@/components/viewer-context'
import type { Drama } from '@/lib/dramas'
import { cn } from '@/lib/utils'

type EpisodeSheetProps = {
  drama: Drama
  open: boolean
  onClose: () => void
  onPlay: (episode: number) => void
  onLocked: () => void
  currentEpisode?: number
}

export function EpisodeSheet({
  drama,
  open,
  onClose,
  onPlay,
  onLocked,
  currentEpisode,
}: EpisodeSheetProps) {
  const { state } = useViewer()
  const vip = state.profile.vip
  const total = drama.episodeCount
  const episodeNumbers = Array.from({ length: total }, (_, index) => index + 1)

  return (
    <BottomSheet open={open} onClose={onClose} label={`${drama.title} episodes`}>
      <div className="flex shrink-0 items-start justify-between gap-3 px-5 pb-3 pt-2">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-primary">Episodes</p>
          <h2 className="mt-1 line-clamp-2 text-balance font-display text-[26px] uppercase leading-none tracking-wide text-foreground">
            {drama.title}
          </h2>
          <p className="mt-2 text-[12px] text-muted-foreground">{total} episodes · full episodes</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close episode list"
          className="grid size-9 shrink-0 place-items-center rounded-full border border-white/10 bg-white/5 text-muted-foreground transition hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      </div>

      {!vip && (
        <div className="mx-5 mb-3 flex shrink-0 items-center gap-3 rounded-2xl border border-gold/20 bg-gold/[0.07] p-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-gold/15 text-gold">
            <Crown className="size-4" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[12.5px] font-semibold leading-tight text-foreground">
              Episode 1 is free
            </p>
            <p className="mt-0.5 text-[11px] leading-tight text-muted-foreground">
              VIP preview unlocks all {total} episodes.
            </p>
          </div>
          <button
            type="button"
            onClick={onLocked}
            className="h-9 shrink-0 rounded-full bg-gold px-3.5 text-[12px] font-bold text-gold-foreground transition hover:bg-gold/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
          >
            Unlock free
          </button>
        </div>
      )}

      <ul className="no-scrollbar min-h-0 flex-1 space-y-2 overflow-y-auto px-5 pb-3">
        {episodeNumbers.map((number) => {
          const locked = !vip && number > 1
          const isCurrent = currentEpisode === number
          return (
            <li key={number}>
              <button
                type="button"
                onClick={() => (locked ? onLocked() : onPlay(number))}
                aria-label={`Episode ${number}${locked ? ' — VIP required' : ''}`}
                className={cn(
                  'flex w-full items-center gap-3 rounded-2xl border px-3 py-2.5 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  isCurrent
                    ? 'border-primary/45 bg-primary/10'
                    : 'border-white/[0.06] bg-surface-raised/50 hover:border-white/15 hover:bg-surface-raised',
                )}
              >
                <span
                  className={cn(
                    'grid h-12 w-12 shrink-0 place-items-center rounded-xl border font-display text-[22px] leading-none',
                    isCurrent
                      ? 'border-primary/40 bg-primary/15 text-primary'
                      : 'border-white/[0.07] bg-black/25 text-white/85',
                  )}
                >
                  {String(number).padStart(2, '0')}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13.5px] font-semibold text-foreground">
                    Episode {number}
                  </span>
                  <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted-foreground">
                    {isCurrent && (
                      <span className="rounded-full bg-primary px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide text-primary-foreground">
                        Playing
                      </span>
                    )}
                    {number === 1 && !vip && (
                      <span className="rounded-full bg-white/10 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide text-foreground">
                        Free
                      </span>
                    )}
                    {locked && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-gold/10 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide text-gold">
                        <Crown className="size-2.5" aria-hidden="true" />
                        VIP
                      </span>
                    )}
                  </span>
                </span>
                <span
                  className={cn(
                    'grid size-9 shrink-0 place-items-center rounded-full',
                    locked ? 'bg-gold/10 text-gold' : 'bg-primary text-primary-foreground',
                  )}
                  aria-hidden="true"
                >
                  {locked ? <Crown className="size-4" /> : <Play className="size-4 fill-current" />}
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    </BottomSheet>
  )
}
