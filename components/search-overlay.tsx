'use client'

import { ArrowLeft, Loader2, Search, SearchX, X } from 'lucide-react'
import { useState } from 'react'
import { BadgeTag, EpisodesPill, PosterImage } from '@/components/drama-bits'
import type { Drama } from '@/lib/dramas'
import { useCatalogFeed, useTropes } from '@/lib/use-catalog'
import { cn } from '@/lib/utils'

const SUGGESTIONS = [
  'Hidden Billionaire',
  'Too Late Regret',
  'Secret Baby',
  'Fated Mates',
  'Contract Marriage',
  'Rebirth Revenge',
]

type SearchOverlayProps = {
  onClose: () => void
  onSelect: (drama: Drama) => void
}

export function SearchOverlay({ onClose, onSelect }: SearchOverlayProps) {
  const [query, setQuery] = useState('')
  const trimmed = query.trim()
  const tropes = useTropes()

  const { dramas, total, loading } = useCatalogFeed({
    q: query,
    limit: 36,
    enabled: trimmed.length >= 2,
  })

  return (
    <div
      role="search"
      aria-label="Search Rebel Dramas"
      className="absolute inset-0 z-40 flex flex-col bg-background"
    >
      <div className="flex shrink-0 items-center gap-2 px-4 pb-3 pt-4">
        <button
          type="button"
          onClick={onClose}
          aria-label="Back to Home"
          className="grid size-11 shrink-0 place-items-center rounded-xl border border-white/[0.08] bg-surface text-foreground transition hover:bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ArrowLeft className="size-5" aria-hidden="true" />
        </button>
        <div className="relative flex-1">
          <label htmlFor="reelora-search" className="sr-only">
            Search dramas or tropes
          </label>
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <input
            id="reelora-search"
            type="search"
            value={query}
            autoFocus
            autoComplete="off"
            enterKeyHint="search"
            placeholder="Search dramas or tropes"
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') onClose()
            }}
            className="h-11 w-full rounded-xl border border-white/[0.08] bg-surface pl-10 pr-10 text-[14px] text-foreground placeholder:text-muted-foreground focus:border-primary/60 focus:outline-none focus:ring-2 focus:ring-primary/25 [&::-webkit-search-cancel-button]:hidden"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-full text-muted-foreground transition hover:bg-white/5 hover:text-foreground"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto px-4 pb-8">
        {trimmed.length < 2 && (
          <>
            <section aria-labelledby="browse-tropes" className="pt-3">
              <h2 id="browse-tropes" className="text-[12px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                Browse by trope
              </h2>
              <div className="mt-3 flex flex-wrap gap-2">
                {tropes.slice(0, 18).map((trope) => (
                  <button
                    key={trope.slug}
                    type="button"
                    onClick={() => setQuery(trope.name)}
                    className="rounded-full border border-white/[0.08] bg-surface px-3.5 py-2 text-[13px] font-medium text-foreground transition hover:border-primary/40 hover:bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {trope.name}
                  </button>
                ))}
              </div>
            </section>

            <section aria-labelledby="trending-searches" className="pt-7">
              <h2
                id="trending-searches"
                className="text-[12px] font-semibold uppercase tracking-[0.18em] text-muted-foreground"
              >
                Popular searches
              </h2>
              <div className="mt-3 flex flex-wrap gap-2">
                {SUGGESTIONS.map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    onClick={() => setQuery(suggestion)}
                    className="inline-flex items-center gap-1.5 rounded-full bg-surface-raised px-3.5 py-2 text-[13px] font-medium text-foreground transition hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Search className="size-3 text-primary" aria-hidden="true" />
                    {suggestion}
                  </button>
                ))}
              </div>
            </section>

            <section aria-labelledby="search-tip" className="mt-8 rounded-2xl border border-white/[0.06] bg-surface p-4">
              <h2 id="search-tip" className="text-[13px] font-semibold text-foreground">
                Find your next obsession
              </h2>
              <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground">
                Search every drama in the catalog by title or trope — from hidden billionaires to second-chance
                revenge.
              </p>
            </section>
          </>
        )}

        {trimmed.length >= 2 && loading && (
          <div className="flex items-center justify-center gap-2 pt-16 text-[13px] text-muted-foreground">
            <Loader2 className="size-4 animate-spin text-primary" aria-hidden="true" />
            Searching
          </div>
        )}

        {trimmed.length >= 2 && !loading && dramas.length === 0 && (
          <div className="flex flex-col items-center px-6 pt-16 text-center">
            <span className="grid size-16 place-items-center rounded-2xl border border-white/[0.08] bg-surface text-muted-foreground">
              <SearchX className="size-7" aria-hidden="true" />
            </span>
            <h2 className="mt-4 font-display text-2xl uppercase tracking-wide text-foreground">
              No stories found
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              Nothing matches “{trimmed}” yet. Try another title or trope.
            </p>
            <button
              type="button"
              onClick={() => setQuery('')}
              className="mt-5 h-10 rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground transition hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Clear search
            </button>
          </div>
        )}

        {trimmed.length >= 2 && !loading && dramas.length > 0 && (
          <section aria-labelledby="search-results" className="pt-2">
            <div className="mb-3 flex items-baseline justify-between gap-3">
              <h2 id="search-results" className="text-[12px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                Results
              </h2>
              <span className="text-[12px] text-muted-foreground">
                {total.toLocaleString()} {total === 1 ? 'story' : 'stories'}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-x-2.5 gap-y-4">
              {dramas.map((drama, index) => (
                <button
                  key={drama.id}
                  type="button"
                  onClick={() => onSelect(drama)}
                  className={cn('group text-left focus-visible:outline-none', 'animate-reel-rise')}
                  style={{ animationDelay: `${Math.min(index, 8) * 35}ms` }}
                >
                  <div className="relative aspect-[2/3] overflow-hidden rounded-xl bg-surface ring-1 ring-white/[0.06] transition group-hover:ring-primary/50 group-focus-visible:ring-2 group-focus-visible:ring-primary">
                    <PosterImage drama={drama} sizes="(max-width: 430px) 30vw, 130px" />
                    <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/70 to-transparent" aria-hidden="true" />
                    {drama.badge && (
                      <BadgeTag badge={drama.badge} className="absolute left-1.5 top-1.5 origin-top-left scale-90" />
                    )}
                    <EpisodesPill episodes={drama.episodeCount} className="absolute bottom-1.5 right-1.5 origin-bottom-right scale-90" />
                  </div>
                  <h3 className="mt-2 line-clamp-2 text-[12.5px] font-semibold leading-snug text-foreground">
                    {drama.title}
                  </h3>
                  <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                    {drama.primaryTrope ?? 'Short drama'}
                  </p>
                </button>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  )
}
