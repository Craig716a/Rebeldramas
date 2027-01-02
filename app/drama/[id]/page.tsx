import type { Metadata } from 'next'
import { SiteLink as Link } from '@/components/site-link'
import { notFound } from 'next/navigation'
import { ChevronRight, Play } from 'lucide-react'
import { PosterImage } from '@/components/drama-bits'
import { Breadcrumbs } from '@/components/seo/breadcrumbs'
import { DramaCard } from '@/components/seo/drama-card'
import { JsonLd } from '@/components/seo/json-ld'
import { SeoShell } from '@/components/seo/seo-shell'
import { getDramaPageData, listRelatedDramas, type DramaPageData, type DramaTrope } from '@/lib/catalog'
import { DRAMA_ID_PATTERN } from '@/lib/dramas'
import { GENRES, genreForTrope, genrePath, type Genre } from '@/lib/genres'
import { breadcrumbJsonLd, tvSeriesJsonLd } from '@/lib/seo'
import { dramaPath, INDEXABLE_ROBOTS, playPath, SITE_NAME, truncateDescription } from '@/lib/site'

export const revalidate = 1800

const MAX_EPISODE_LINKS = 36

type Params = { params: Promise<{ id: string }> }

type GenreLink = { genre: Genre; trope: DramaTrope }

function genreLinksFor(tropes: DramaTrope[]): GenreLink[] {
  const seen = new Set<string>()
  const links: GenreLink[] = []
  for (const trope of tropes) {
    const genre = genreForTrope(trope.slug)
    if (genre && !seen.has(genre.slug)) {
      seen.add(genre.slug)
      links.push({ genre, trope })
    }
  }
  return links
}

function buildCopy(data: DramaPageData) {
  const links = genreLinksFor(data.tropes)
  const primaryGenre = links[0]?.genre ?? null
  const fallback = primaryGenre
    ? `${data.drama.title} is a ${primaryGenre.navLabel.toLowerCase()} short drama series with ${data.drama.episodeCount} episodes. Watch it free on Rebel Dramas, starting from episode 1.`
    : `${data.drama.title} is a short drama series with ${data.drama.episodeCount} episodes. Watch it free on Rebel Dramas, starting from episode 1.`
  const synopsis = data.drama.synopsis?.trim() || null
  return {
    links,
    primaryGenre,
    synopsis,
    metaDescription: truncateDescription(synopsis ?? fallback),
  }
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { id } = await params
  if (!DRAMA_ID_PATTERN.test(id)) {
    return { title: 'Page not found', robots: { index: false, follow: true } }
  }

  const data = await getDramaPageData(id)
  if (!data) {
    return { title: 'Page not found', robots: { index: false, follow: true } }
  }

  const { metaDescription } = buildCopy(data)
  const title = `${data.drama.title} – Watch Free Full Episodes`
  const path = dramaPath(data.drama.id)

  return {
    title,
    description: metaDescription,
    alternates: { canonical: path },
    robots: INDEXABLE_ROBOTS,
    openGraph: {
      type: 'video.tv_show',
      url: path,
      siteName: SITE_NAME,
      title,
      description: metaDescription,
      images: [{ url: data.drama.poster, alt: `Poster for ${data.drama.title}` }],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description: metaDescription,
      images: [data.drama.poster],
    },
  }
}

export default async function DramaPage({ params }: Params) {
  const { id } = await params
  if (!DRAMA_ID_PATTERN.test(id)) notFound()

  const data = await getDramaPageData(id)
  if (!data) notFound()

  const { drama, tropes } = data
  const { links, primaryGenre, synopsis } = buildCopy(data)

  let related: Awaited<ReturnType<typeof listRelatedDramas>> = []
  try {
    related = await listRelatedDramas(
      drama.id,
      tropes.map((trope) => trope.slug),
      6,
    )
  } catch (error) {
    console.error('[v0] Related dramas failed:', drama.id, error)
  }

  const crumbs = [
    { name: 'Home', href: '/' },
    primaryGenre
      ? { name: primaryGenre.navLabel, href: genrePath(primaryGenre.slug) }
      : { name: 'Genres', href: '/genres' },
    { name: drama.title },
  ]

  const releaseYear = drama.releaseDate ? new Date(drama.releaseDate).getFullYear() : null
  const visibleEpisodes = Math.min(drama.episodeCount, MAX_EPISODE_LINKS)
  const linkedGenres = new Set(links.map((link) => link.genre.slug))
  const synopsisText = synopsis
    ? synopsis
    : `A full synopsis for ${drama.title} has not been published yet. The series has ${drama.episodeCount} episodes, and you can start watching from episode 1 below.`

  const jsonLd = [
    tvSeriesJsonLd({
      title: drama.title,
      description: synopsisText,
      poster: drama.poster,
      path: dramaPath(drama.id),
      episodeCount: drama.episodeCount,
      genres: tropes.length > 0 ? tropes.map((trope) => trope.name) : primaryGenre ? [primaryGenre.navLabel] : [],
      releaseDate: drama.releaseDate,
    }),
    breadcrumbJsonLd(crumbs),
  ]

  return (
    <SeoShell>
      <JsonLd data={jsonLd} />
      <Breadcrumbs items={crumbs} />

      <article>
        <header className="flex flex-col gap-5 sm:flex-row sm:items-start">
          <a
            href={playPath(drama.id, 1)}
            aria-label={`Watch ${drama.title} from episode 1`}
            className="relative mx-auto block aspect-[3/4] w-[196px] shrink-0 overflow-hidden rounded-2xl border border-white/[0.08] bg-surface-raised shadow-[0_24px_60px_-24px_rgba(0,0,0,0.9)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:mx-0 sm:w-[216px]"
          >
            <PosterImage drama={drama} priority sizes="216px" />
          </a>

          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-primary">
              {primaryGenre ? primaryGenre.heading : 'Short drama series'}
            </p>
            <h1 className="mt-1.5 text-balance font-display text-[36px] uppercase leading-[0.98] tracking-wide text-foreground sm:text-[44px]">
              {drama.title}
            </h1>

            <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[12.5px]">
              <span className="font-semibold text-gold">{drama.episodeCount} episodes</span>
              {releaseYear && <span className="text-muted-foreground">{releaseYear}</span>}
              <span className="text-muted-foreground">Watching is free</span>
            </div>

            {tropes.length > 0 && (
              <ul className="mt-3 flex flex-wrap gap-1.5" aria-label="Story tropes">
                {tropes.map((trope) => {
                  const genre = genreForTrope(trope.slug)
                  return (
                    <li key={trope.slug}>
                      {genre ? (
                        <Link
                          href={genrePath(genre.slug)}
                          className="inline-flex rounded-full border border-white/[0.08] bg-surface-raised px-2.5 py-1 text-[11.5px] font-medium text-foreground transition hover:border-gold/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          {trope.name}
                        </Link>
                      ) : (
                        <span className="inline-flex rounded-full border border-white/[0.08] bg-surface-raised px-2.5 py-1 text-[11.5px] font-medium text-foreground">
                          {trope.name}
                        </span>
                      )}
                    </li>
                  )
                })}
              </ul>
            )}

            <div className="mt-5 flex flex-wrap items-center gap-3">
              <a
                href={playPath(drama.id, 1)}
                className="inline-flex h-12 items-center gap-2 rounded-full bg-primary px-6 text-[14.5px] font-bold text-primary-foreground shadow-[0_12px_30px_-12px] shadow-primary/70 transition hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Play className="size-4 fill-current" aria-hidden="true" />
                Watch Now
              </a>
              <span className="text-[12px] text-muted-foreground">
                Starts at episode 1 · {drama.episodeCount} episodes
              </span>
            </div>
          </div>
        </header>

        <section aria-labelledby="drama-synopsis-heading" className="mt-9">
          <h2
            id="drama-synopsis-heading"
            className="font-display text-[24px] uppercase leading-none tracking-wide text-foreground"
          >
            Synopsis
          </h2>
          <p className="mt-3 max-w-2xl text-pretty text-[14.5px] leading-relaxed text-muted-foreground">
            {synopsisText}
          </p>
          {primaryGenre && (
            <p className="mt-3 max-w-2xl text-pretty text-[13.5px] leading-relaxed text-muted-foreground">
              If you enjoy {primaryGenre.heading.toLowerCase()}, browse the full{' '}
              <Link
                href={genrePath(primaryGenre.slug)}
                className="font-semibold text-gold underline decoration-gold/40 underline-offset-2 transition hover:text-foreground"
              >
                {primaryGenre.navLabel.toLowerCase()} collection
              </Link>{' '}
              for more series with the same kind of story.
            </p>
          )}
        </section>

        {drama.episodeCount > 1 && (
          <section aria-labelledby="drama-episodes-heading" className="mt-9">
            <h2
              id="drama-episodes-heading"
              className="font-display text-[24px] uppercase leading-none tracking-wide text-foreground"
            >
              Episodes
            </h2>
            <p className="mt-2 text-[13.5px] leading-relaxed text-muted-foreground">
              All {drama.episodeCount} episodes are free to watch. Choose an episode to jump straight
              in, or press Watch Now above to start from the beginning.
            </p>
            <ul className="mt-4 grid grid-cols-5 gap-2 sm:grid-cols-8">
              {Array.from({ length: visibleEpisodes }, (_, index) => index + 1).map((number) => (
                <li key={number}>
                  <a
                    href={playPath(drama.id, number)}
                    aria-label={`Watch ${drama.title} episode ${number}`}
                    className="flex h-10 items-center justify-center rounded-lg border border-white/[0.08] bg-surface text-[12.5px] font-semibold tabular-nums text-foreground transition hover:border-primary/50 hover:bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {number}
                  </a>
                </li>
              ))}
            </ul>
            {drama.episodeCount > visibleEpisodes && (
              <p className="mt-3 text-[12.5px] text-muted-foreground">
                Showing episodes 1–{visibleEpisodes} of {drama.episodeCount}. Every episode is
                available in the player.
              </p>
            )}
          </section>
        )}

        {related.length > 0 && (
          <section aria-labelledby="drama-related-heading" className="mt-10">
            <h2
              id="drama-related-heading"
              className="font-display text-[24px] uppercase leading-none tracking-wide text-foreground"
            >
              {primaryGenre ? `More ${primaryGenre.heading.toLowerCase()} to watch` : 'More short dramas to watch'}
            </h2>
            <p className="mt-2 text-[13.5px] leading-relaxed text-muted-foreground">
              Series that share tropes with {drama.title}.
            </p>
            <ul className="mt-4 grid grid-cols-2 gap-x-3 gap-y-4 sm:grid-cols-3">
              {related.map((item) => (
                <li key={item.id}>
                  <DramaCard drama={item} sizes="(max-width: 640px) 45vw, 220px" play />
                </li>
              ))}
            </ul>
          </section>
        )}

        <section aria-labelledby="drama-genres-heading" className="mt-10">
          <h2
            id="drama-genres-heading"
            className="font-display text-[24px] uppercase leading-none tracking-wide text-foreground"
          >
            Explore short drama genres
          </h2>
          <ul className="mt-4 flex flex-wrap gap-2">
            {GENRES.filter((genre) => !linkedGenres.has(genre.slug)).map((genre) => (
              <li key={genre.slug}>
                <Link
                  href={genrePath(genre.slug)}
                  className="inline-flex items-center gap-1 rounded-full border border-white/[0.08] bg-surface px-3.5 py-2 text-[12.5px] font-semibold text-foreground transition hover:border-gold/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {genre.navLabel}
                  <ChevronRight className="size-3.5 text-muted-foreground" aria-hidden="true" />
                </Link>
              </li>
            ))}
            <li>
              <Link
                href="/genres"
                className="inline-flex items-center gap-1 rounded-full border border-white/[0.08] bg-surface px-3.5 py-2 text-[12.5px] font-semibold text-gold transition hover:border-gold/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                All genres
              </Link>
            </li>
          </ul>
        </section>
      </article>
    </SeoShell>
  )
}
