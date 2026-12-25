import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ChevronLeft, ChevronRight, Play } from 'lucide-react'
import { Breadcrumbs } from '@/components/seo/breadcrumbs'
import { DramaCard } from '@/components/seo/drama-card'
import { JsonLd } from '@/components/seo/json-ld'
import { SeoShell } from '@/components/seo/seo-shell'
import { listGenreDramas, listTropes, type CatalogQueryResult } from '@/lib/catalog'
import { GENRES, getGenre, genrePath, type Genre } from '@/lib/genres'
import { breadcrumbJsonLd, collectionPageJsonLd } from '@/lib/seo'
import { buildOgImageUrl, INDEXABLE_ROBOTS, SITE_LOCALE, SITE_NAME } from '@/lib/site'
import { cn } from '@/lib/utils'

export const revalidate = 3600

const PAGE_SIZE = 24
const MAX_PAGE_INDEX = 200

type Props = {
  params: Promise<{ genre: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

function parsePageIndex(value: string | string[] | undefined): number {
  if (typeof value !== 'string') return 0
  const parsed = Number(value)
  if (!Number.isFinite(parsed) || parsed < 1) return 0
  return Math.min(Math.floor(parsed) - 1, MAX_PAGE_INDEX)
}

function pagePath(genre: Genre, pageIndex: number): string {
  return pageIndex > 0 ? `${genrePath(genre.slug)}?page=${pageIndex + 1}` : genrePath(genre.slug)
}

function GenreNav({ activeSlug }: { activeSlug: string }) {
  return (
    <nav aria-label="Short drama genres">
      <ul className="flex flex-wrap gap-2">
        {GENRES.map((genre) => {
          const active = genre.slug === activeSlug
          return (
            <li key={genre.slug}>
              <Link
                href={genrePath(genre.slug)}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'inline-flex rounded-full px-3.5 py-2 text-[12.5px] font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  active
                    ? 'bg-foreground text-background'
                    : 'border border-white/[0.08] bg-surface text-muted-foreground hover:text-foreground',
                )}
              >
                {genre.navLabel}
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { genre: slug } = await params
  const genre = getGenre(slug)
  if (!genre) {
    return { title: 'Page not found', robots: { index: false, follow: true } }
  }

  const pageIndex = parsePageIndex((await searchParams).page)
  const canonical = pagePath(genre, pageIndex)
  const title = pageIndex > 0 ? `${genre.heading} – Page ${pageIndex + 1}` : genre.seoTitle

  return {
    title,
    description: genre.description,
    alternates: { canonical },
    robots: INDEXABLE_ROBOTS,
    openGraph: {
      type: 'website',
      url: canonical,
      siteName: SITE_NAME,
      locale: SITE_LOCALE,
      title,
      description: genre.description,
      images: [
        {
          url: buildOgImageUrl({ title: genre.heading, subtitle: genre.lead }),
          width: 1200,
          height: 630,
          alt: `${genre.heading} on Rebel Dramas`,
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description: genre.description,
      images: [buildOgImageUrl({ title: genre.heading, subtitle: genre.lead })],
    },
  }
}

export default async function GenrePage({ params, searchParams }: Props) {
  const { genre: slug } = await params
  const genre = getGenre(slug)
  if (!genre) notFound()

  const pageIndex = parsePageIndex((await searchParams).page)

  let result: CatalogQueryResult | null = null
  let tropeNames: string[] = []
  try {
    const [dramas, tropeOptions] = await Promise.all([
      listGenreDramas(genre, { page: pageIndex, limit: PAGE_SIZE }),
      listTropes(24),
    ])
    result = dramas
    const names = new Map(tropeOptions.map((trope) => [trope.slug, trope.name]))
    tropeNames = genre.tropeSlugs.map((tropeSlug) => names.get(tropeSlug)).filter((name): name is string => Boolean(name))
  } catch (error) {
    console.error('[v0] Genre page query failed:', genre.slug, error)
  }

  if (result && pageIndex > 0 && result.dramas.length === 0) notFound()

  const canonical = pagePath(genre, pageIndex)
  const totalPages = result ? Math.max(1, Math.ceil(result.total / result.limit)) : 1

  const crumbs = [
    { name: 'Home', href: '/' },
    { name: 'Genres', href: '/genres' },
    { name: genre.navLabel },
  ]

  const jsonLd = [
    collectionPageJsonLd({
      name: pageIndex > 0 ? `${genre.heading} – Page ${pageIndex + 1}` : genre.heading,
      description: genre.description,
      path: canonical,
      items: (result?.dramas ?? []).map((drama) => ({ name: drama.title, path: `/drama/${drama.id}` })),
      totalItems: result?.total,
    }),
    breadcrumbJsonLd(crumbs),
  ]

  return (
    <SeoShell>
      <JsonLd data={jsonLd} />
      <Breadcrumbs items={crumbs} />

      <header>
        <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-primary">
          Genre collection
        </p>
        <h1 className="mt-2 text-balance font-display text-[38px] uppercase leading-[0.98] tracking-wide text-foreground sm:text-[46px]">
          {genre.heading}
        </h1>
        <p className="mt-3 text-pretty text-[15px] font-semibold leading-relaxed text-gold">
          {genre.lead}
        </p>
        {genre.intro.map((paragraph) => (
          <p
            key={paragraph}
            className="mt-3 max-w-2xl text-pretty text-[14.5px] leading-relaxed text-muted-foreground"
          >
            {paragraph}
          </p>
        ))}
        {tropeNames.length > 0 && (
          <p className="mt-4 text-[12.5px] leading-relaxed text-muted-foreground">
            <span className="font-semibold text-foreground">Popular tropes here:</span>{' '}
            {tropeNames.join(' · ')}
          </p>
        )}
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <Link
            href="/#watch"
            className="inline-flex h-11 items-center gap-2 rounded-full bg-primary px-5 text-[13.5px] font-bold text-primary-foreground transition hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Play className="size-4 fill-current" aria-hidden="true" />
            Watch Now
          </Link>
          <GenreNav activeSlug={genre.slug} />
        </div>
      </header>

      <section aria-labelledby="genre-listing-heading" className="mt-10">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <h2
            id="genre-listing-heading"
            className="font-display text-[26px] uppercase leading-none tracking-wide text-foreground"
          >
            {result ? `All ${result.total.toLocaleString('en-US')} ${genre.navLabel.toLowerCase()} dramas` : `All ${genre.navLabel.toLowerCase()} dramas`}
          </h2>
          {result && totalPages > 1 && (
            <span className="text-[12px] font-medium tabular-nums text-muted-foreground">
              Page {pageIndex + 1} of {totalPages}
            </span>
          )}
        </div>

        {result && result.dramas.length > 0 ? (
          <>
            <ul className="mt-5 grid grid-cols-2 gap-x-3 gap-y-4 sm:grid-cols-3">
              {result.dramas.map((drama, index) => (
                <li key={drama.id}>
                  <DramaCard drama={drama} priority={index < 3} />
                </li>
              ))}
            </ul>

            {totalPages > 1 && (
              <nav
                aria-label={`${genre.heading} pages`}
                className="mt-8 flex items-center justify-between gap-3"
              >
                {pageIndex > 0 ? (
                  <Link
                    href={pagePath(genre, pageIndex - 1)}
                    rel="prev"
                    className="inline-flex h-10 items-center gap-1.5 rounded-full border border-white/10 bg-surface px-4 text-[13px] font-semibold text-foreground transition hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <ChevronLeft className="size-4" aria-hidden="true" />
                    Previous
                  </Link>
                ) : (
                  <span aria-hidden="true" />
                )}
                <span className="text-[12.5px] font-medium tabular-nums text-muted-foreground">
                  Page {pageIndex + 1} of {totalPages}
                </span>
                {pageIndex + 1 < totalPages ? (
                  <Link
                    href={pagePath(genre, pageIndex + 1)}
                    rel="next"
                    className="inline-flex h-10 items-center gap-1.5 rounded-full border border-white/10 bg-surface px-4 text-[13px] font-semibold text-foreground transition hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    Next
                    <ChevronRight className="size-4" aria-hidden="true" />
                  </Link>
                ) : (
                  <span aria-hidden="true" />
                )}
              </nav>
            )}
          </>
        ) : (
          <p className="mt-4 max-w-2xl text-[14px] leading-relaxed text-muted-foreground">
            {result
              ? 'There are no series in this collection yet. Browse the homepage for what is new.'
              : 'The list is taking a break right now. Browse the homepage to keep watching.'}{' '}
            <Link href="/" className="font-semibold text-gold underline underline-offset-2">
              Go to the homepage
            </Link>
            .
          </p>
        )}
      </section>

      <section
        aria-labelledby="genre-watch-heading"
        className="mt-11 rounded-2xl border border-white/[0.07] bg-surface p-5"
      >
        <h2
          id="genre-watch-heading"
          className="font-display text-[24px] uppercase leading-none tracking-wide text-foreground"
        >
          Where to watch {genre.navLabel.toLowerCase()} short dramas online
        </h2>
        <p className="mt-3 text-pretty text-[13.5px] leading-relaxed text-muted-foreground">
          You can watch {genre.navLabel.toLowerCase()} short dramas online right here on Rebel
          Dramas. Open any title above to read its synopsis and episode count, then press Watch Now
          to play from episode 1 in your browser. Episodes are free to watch, and your progress is
          saved so you can pick the story back up later.
        </p>
        <p className="mt-2 text-pretty text-[13.5px] leading-relaxed text-muted-foreground">
          Not sure where to start? Read the{' '}
          <Link
            href="/faq"
            className="font-semibold text-gold underline decoration-gold/40 underline-offset-2 transition hover:text-foreground"
          >
            microdrama FAQ
          </Link>{' '}
          for quick answers about vertical dramas and how episodes work.
        </p>
      </section>

      <section aria-labelledby="genre-other-heading" className="mt-10">
        <h2
          id="genre-other-heading"
          className="font-display text-[24px] uppercase leading-none tracking-wide text-foreground"
        >
          Explore other genres
        </h2>
        <div className="mt-4">
          <GenreNav activeSlug={genre.slug} />
        </div>
        <p className="mt-4 text-[13px] text-muted-foreground">
          <Link
            href="/genres"
            className="font-semibold text-gold underline decoration-gold/40 underline-offset-2 transition hover:text-foreground"
          >
            See the full genre guide
          </Link>{' '}
          or{' '}
          <Link href="/" className="font-semibold text-gold underline decoration-gold/40 underline-offset-2 transition hover:text-foreground">
            start watching on the homepage
          </Link>
          .
        </p>
      </section>
    </SeoShell>
  )
}
