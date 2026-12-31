import { SiteLink as Link } from '@/components/site-link'
import { BadgeTag, EpisodesPill, PosterImage } from '@/components/drama-bits'
import type { Drama } from '@/lib/dramas'
import { dramaPath, playPath } from '@/lib/site'

export function DramaCard({
  drama,
  priority,
  sizes = '(max-width: 640px) 45vw, 220px',
  play = false,
}: {
  drama: Drama
  priority?: boolean
  sizes?: string
  play?: boolean
}) {
  return (
    <Link
      href={play ? playPath(drama.id) : dramaPath(drama.id)}
      prefetch={play ? false : undefined}
      aria-label={play ? `Play ${drama.title}` : undefined}
      className="group overflow-hidden rounded-2xl border border-white/[0.06] bg-surface transition hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <div className="relative aspect-[3/4] overflow-hidden bg-surface-raised">
        <PosterImage
          drama={drama}
          priority={priority}
          sizes={sizes}
          className="transition duration-500 group-hover:scale-[1.03]"
        />
        <div
          aria-hidden="true"
          className="absolute inset-x-0 bottom-0 h-2/5 bg-gradient-to-t from-black/75 via-black/15 to-transparent"
        />
        {drama.badge && <BadgeTag badge={drama.badge} className="absolute right-2 top-2" />}
        <EpisodesPill episodes={drama.episodeCount} className="absolute bottom-2 right-2" />
      </div>
      <div className="px-3 pb-3 pt-2.5">
        <h3 className="line-clamp-2 min-h-[2.5em] text-[13.5px] font-semibold leading-snug text-foreground">
          {drama.title}
        </h3>
        <p className="mt-1.5 truncate text-[11px] font-semibold text-gold">
          {drama.primaryTrope ?? 'Short drama'}
        </p>
      </div>
    </Link>
  )
}
