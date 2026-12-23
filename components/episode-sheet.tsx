'use client'

import { Crown, X } from 'lucide-react'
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

      <ul
        className="no-scrollbar grid min-h-0 flex-1 grid-cols-5 content-start gap-2 overflow-y-auto px-4 pb-3"
        aria-label="Episodes"
      >
        {episodeNumbers.map((number) => {
          const locked = !vip && number > 1
          const isCurrent = currentEpisode === number
          return (
            <li key={number}>
              <button
                type="button"
                onClick={() => (locked ? onLocked() : onPlay(number))}
                aria-label={`Episode ${number}${isCurrent ? ' — now playing' : locked ? ' — VIP required' : ''}`}
                aria-current={isCurrent ? 'true' : undefined}
                className={cn(
                  'relative flex aspect-square w-full items-center justify-center rounded-xl border transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:scale-95',
                  isCurrent
                    ? 'border-primary bg-primary text-primary-foreground shadow-[0_8px_22px_-10px] shadow-primary/80'
                    : locked
                      ? 'border-white/[0.06] bg-surface-raised/45 text-muted-foreground hover:border-gold/35 hover:text-foreground'
                      : 'border-white/[0.08] bg-surface-raised text-foreground hover:border-primary/40',
                )}
              >
                <span className="text-[12px] font-bold leading-none tracking-wide">
                  EP {number}
                </span>
                {locked && (
                  <Crown
                    className="absolute right-1.5 top-1.5 size-3 text-gold"
                    aria-hidden="true"
                  />
                )}
              </button>
            </li>
          )
        })}
      </ul>
    </BottomSheet>
  )
}
