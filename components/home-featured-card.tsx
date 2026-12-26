'use client'

import { BadgeTag, EpisodesPill, PosterImage } from '@/components/drama-bits'
import { useViewer } from '@/components/viewer-context'
import type { Drama } from '@/lib/dramas'

export function HomeFeaturedCard({
  drama,
  priority,
  sizes = '(max-width: 640px) 45vw, 220px',
}: {
  drama: Drama
  priority?: boolean
  sizes?: string
}) {
  const { launchDrama } = useViewer()

  return (
    <button
      type="button"
      onClick={() => launchDrama(drama.id)}
      aria-label={`Play ${drama.title}`}
      className="group block w-full overflow-hidden rounded-2xl border border-white/[0.06] bg-surface text-left transition hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span className="relative block aspect-[3/4] overflow-hidden bg-surface-raised">
        <PosterImage
          drama={drama}
          priority={priority}
          sizes={sizes}
          className="transition duration-500 group-hover:scale-[1.03]"
        />
        <span
          aria-hidden="true"
          className="absolute inset-x-0 bottom-0 h-2/5 bg-gradient-to-t from-black/75 via-black/15 to-transparent"
        />
        {drama.badge && <BadgeTag badge={drama.badge} className="absolute right-2 top-2" />}
        <EpisodesPill episodes={drama.episodeCount} className="absolute bottom-2 right-2" />
      </span>
      <span className="block px-3 pb-3 pt-2.5">
        <span className="line-clamp-2 min-h-[2.5em] text-[13.5px] font-semibold leading-snug text-foreground">
          {drama.title}
        </span>
        <span className="mt-1.5 block truncate text-[11px] font-semibold text-gold">
          {drama.primaryTrope ?? 'Short drama'}
        </span>
      </span>
    </button>
  )
}
