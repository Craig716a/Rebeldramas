import { SiteLink as Link } from '@/components/site-link'
import { Play } from 'lucide-react'
import { SeoShell } from '@/components/seo/seo-shell'
import { GENRES, genrePath } from '@/lib/genres'

export default function NotFound() {
  return (
    <SeoShell>
      <div className="py-6 sm:py-10">
        <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-primary">
          Error 404
        </p>
        <h1 className="mt-2 text-balance font-display text-[40px] uppercase leading-[0.98] tracking-wide text-foreground sm:text-[52px]">
          This page left the story
        </h1>
        <p className="mt-4 max-w-xl text-pretty text-[14.5px] leading-relaxed text-muted-foreground">
          The page you were looking for does not exist, may have been removed, or the link had a
          typo. The dramas are still here, though. Jump back into the player or browse a genre to
          find your next series.
        </p>

        <div className="mt-6 flex flex-wrap gap-2.5">
          <Link
            href="/#watch"
            className="inline-flex h-11 items-center gap-2 rounded-full bg-primary px-5 text-[13.5px] font-bold text-primary-foreground transition hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Play className="size-4 fill-current" aria-hidden="true" />
            Watch Now
          </Link>
          <Link
            href="/"
            className="inline-flex h-11 items-center rounded-full border border-white/10 bg-surface px-5 text-[13.5px] font-semibold text-foreground transition hover:border-gold/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Go to the homepage
          </Link>
        </div>

        <section aria-labelledby="not-found-genres" className="mt-10">
          <h2
            id="not-found-genres"
            className="font-display text-[24px] uppercase leading-none tracking-wide text-foreground"
          >
            Popular genres
          </h2>
          <ul className="mt-4 flex flex-wrap gap-2">
            {GENRES.map((genre) => (
              <li key={genre.slug}>
                <Link
                  href={genrePath(genre.slug)}
                  className="inline-flex rounded-full border border-white/[0.08] bg-surface px-3.5 py-2 text-[12.5px] font-semibold text-foreground transition hover:border-gold/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {genre.navLabel}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </SeoShell>
  )
}
