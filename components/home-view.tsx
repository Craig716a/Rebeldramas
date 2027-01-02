'use client'

import { Crown, Flame, Loader2, Search, SlidersHorizontal } from 'lucide-react'
import Image from 'next/image'
import { SiteLink as Link } from '@/components/site-link'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { BadgeTag, EpisodesPill, PosterImage } from '@/components/drama-bits'
import { SearchOverlay } from '@/components/search-overlay'
import { useViewer } from '@/components/viewer-context'
import { useCatalogFeed, useTropes, type CatalogResponse } from '@/lib/use-catalog'
import { cn } from '@/lib/utils'

type Section = 'new' | 'short'

const SECTIONS: Array<{ id: Section; label: string; flame?: boolean }> = [
  { id: 'new', label: 'New', flame: true },
  { id: 'short', label: 'Binge tonight' },
]

export function HomeView({
  initialFeed,
  seo,
}: {
  initialFeed?: CatalogResponse | null
  seo?: ReactNode
}) {
  const { openVip, launchDrama } = useViewer()
  const [section, setSection] = useState<Section>('new')
  const [trope, setTrope] = useState<string | null>(null)
  const [searchOpen, setSearchOpen] = useState(false)
  const scrollRef = useRef<HTMLDivElement>(null)

  const { dramas, total, hasMore, loading, loadingMore, error, loadMore } = useCatalogFeed({
    section,
    trope,
    limit: 24,
    initial: initialFeed ? { key: 'new|||24', data: initialFeed } : null,
  })
  const tropes = useTropes(initialFeed?.tropes)

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 })
  }, [section, trope])

  return (
    <div className="flex h-full flex-col bg-background">
      <header className="shrink-0 px-4 pt-3">
        <div className="flex items-center justify-between">
          <Link
            href="/"
            className="flex items-center gap-2 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Image
              src="/logo.png"
              alt="Rebel Dramas"
              width={28}
              height={28}
              className="size-7 rounded-lg object-cover"
            />
            <span className="font-display text-[18px] leading-none tracking-[0.06em] text-foreground">
              REBEL DRAMAS
            </span>
          </Link>
          <button
            type="button"
            onClick={openVip}
            aria-label="Open Rebel Dramas VIP"
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-gold/25 bg-gold/10 pl-2.5 pr-3.5 text-gold transition hover:bg-gold/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
          >
            <Crown className="size-4 fill-current" aria-hidden="true" />
            <span className="text-[12px] font-bold tracking-wide">VIP</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => setSearchOpen(true)}
          aria-label="Search dramas or tropes"
          className="mt-3 flex h-11 w-full items-center gap-2.5 rounded-xl border border-white/[0.07] bg-surface px-3.5 text-left text-[13.5px] text-muted-foreground transition hover:border-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Search className="size-4 shrink-0" aria-hidden="true" />
          <span className="truncate">Search {total > 0 ? `${total.toLocaleString()} dramas` : 'dramas'} or tropes</span>
        </button>
      </header>

      <div className="no-scrollbar mt-2.5 shrink-0 overflow-x-auto border-b border-white/[0.07] px-4">
        <div className="flex items-center gap-5" role="tablist" aria-label="Drama sections">
          {SECTIONS.map(({ id, label, flame }) => {
            const active = section === id
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSection(id)}
                className={cn(
                  'relative flex shrink-0 items-center gap-1 whitespace-nowrap pb-2.5 pt-1.5 text-[13px] font-bold uppercase tracking-wide transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  active ? 'text-foreground' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {flame && <Flame className="size-3.5 fill-gold text-gold" aria-hidden="true" />}
                {label}
                {active && (
                  <span className="absolute inset-x-0 -bottom-px h-[3px] rounded-t-full bg-primary" aria-hidden="true" />
                )}
              </button>
            )
          })}
        </div>
      </div>

      <div className="no-scrollbar flex shrink-0 items-center gap-2 overflow-x-auto px-4 py-2.5">
        <SlidersHorizontal className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
        <button
          type="button"
          aria-pressed={trope === null}
          onClick={() => setTrope(null)}
          className={cn(
            'shrink-0 rounded-full px-3 py-1.5 text-[12px] font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            trope === null
              ? 'bg-foreground text-background'
              : 'border border-white/[0.06] bg-surface text-muted-foreground hover:text-foreground',
          )}
        >
          All
        </button>
        {tropes.slice(0, 24).map((item) => {
          const active = trope === item.slug
          return (
            <button
              key={item.slug}
              type="button"
              aria-pressed={active}
              onClick={() => setTrope(active ? null : item.slug)}
              className={cn(
                'shrink-0 rounded-full px-3 py-1.5 text-[12px] font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                active
                  ? 'bg-foreground text-background'
                  : 'border border-white/[0.06] bg-surface text-muted-foreground hover:text-foreground',
              )}
            >
              {item.name}
            </button>
          )
        })}
      </div>

      <div ref={scrollRef} className="no-scrollbar min-h-0 flex-1 overflow-y-auto">
        {loading ? (
          <div className="flex items-center justify-center gap-2 pt-16 text-[13px] text-muted-foreground">
            <Loader2 className="size-4 animate-spin text-primary" aria-hidden="true" />
            Loading dramas
          </div>
        ) : error ? (
          <div className="flex flex-col items-center px-8 pt-10 text-center">
            <p className="font-display text-2xl uppercase tracking-wide text-foreground">Catalog paused</p>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{error}</p>
          </div>
        ) : dramas.length === 0 ? (
          <div className="flex flex-col items-center px-8 pt-10 text-center">
            <p className="font-display text-2xl uppercase tracking-wide text-foreground">Nothing here yet</p>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              No dramas are in this collection right now.
            </p>
            <button
              type="button"
              onClick={() => {
                setTrope(null)
                setSection('new')
              }}
              className="mt-4 h-10 rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground transition hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Show all dramas
            </button>
          </div>
        ) : (
          <div key={`${section}-${trope ?? 'all'}`} className="grid grid-cols-2 gap-x-3 gap-y-4 px-4 pb-6 pt-1">
            {dramas.map((drama, index) => (
              <article
                key={drama.id}
                className="animate-reel-rise overflow-hidden rounded-2xl border border-white/[0.06] bg-surface"
                style={{ animationDelay: `${Math.min(index, 8) * 40}ms` }}
              >
                <button
                  type="button"
                  onClick={() => launchDrama(drama.id)}
                  aria-label={`Play ${drama.title}`}
                  className="group block w-full text-left focus-visible:outline-none"
                >
                  <div className="relative aspect-[3/4.05] overflow-hidden bg-surface-raised">
                    <PosterImage
                      drama={drama}
                      priority={index < 2}
                      sizes="(max-width: 430px) 46vw, 200px"
                      className="transition duration-500 group-hover:scale-[1.03]"
                    />
                    <div
                      aria-hidden="true"
                      className="absolute inset-x-0 bottom-0 h-2/5 bg-gradient-to-t from-black/70 via-black/15 to-transparent"
                    />
                    {drama.badge && (
                      <BadgeTag badge={drama.badge} className="absolute right-2 top-2" />
                    )}
                    <EpisodesPill episodes={drama.episodeCount} className="absolute bottom-2 right-2" />
                  </div>
                  <div className="px-3 pb-3 pt-2.5">
                    <h3 className="line-clamp-2 min-h-[2.5em] text-[14px] font-semibold leading-snug text-foreground">
                      {drama.title}
                    </h3>
                    <div className="mt-2 flex items-center gap-1.5">
                      <span className="truncate text-[11px] font-semibold text-gold">
                        {drama.primaryTrope ?? 'Short drama'}
                      </span>
                    </div>
                  </div>
                </button>
              </article>
            ))}
          </div>
        )}

        {!loading && !error && hasMore && (
          <div className="flex justify-center pb-8">
            <button
              type="button"
              onClick={() => void loadMore()}
              disabled={loadingMore}
              className="inline-flex h-11 items-center gap-2 rounded-full border border-white/10 bg-surface px-6 text-[13px] font-semibold text-foreground transition hover:border-primary/40 hover:bg-surface-raised disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {loadingMore && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
              {loadingMore ? 'Loading' : `Load more · ${Math.max(total - dramas.length, 0).toLocaleString()} left`}
            </button>
          </div>
        )}

        {seo}
      </div>

      {searchOpen && (
        <SearchOverlay
          onClose={() => setSearchOpen(false)}
          onSelect={(drama) => {
            setSearchOpen(false)
            launchDrama(drama.id)
          }}
        />
      )}
    </div>
  )
}
