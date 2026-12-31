import type { Metadata } from 'next'
import { SiteLink as Link } from '@/components/site-link'
import { ChevronRight } from 'lucide-react'
import { Breadcrumbs } from '@/components/seo/breadcrumbs'
import { JsonLd } from '@/components/seo/json-ld'
import { SeoShell } from '@/components/seo/seo-shell'
import { listGenreSummaries, type GenreSummary } from '@/lib/catalog'
import { GENRES, genrePath } from '@/lib/genres'
import { breadcrumbJsonLd, collectionPageJsonLd } from '@/lib/seo'
import { buildOgImageUrl, INDEXABLE_ROBOTS, SITE_LOCALE, SITE_NAME } from '@/lib/site'

export const revalidate = 3600

const TITLE = 'Short Drama Genres – Romance, Billionaire, Revenge & More'
const DESCRIPTION =
  'Browse every short drama genre on Rebel Dramas: romance, billionaire, revenge, mafia romance, werewolf, family, fantasy and secret identity collections.'

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: '/genres' },
  robots: INDEXABLE_ROBOTS,
  openGraph: {
    type: 'website',
    url: '/genres',
    siteName: SITE_NAME,
    locale: SITE_LOCALE,
    title: TITLE,
    description: DESCRIPTION,
    images: [
      {
        url: buildOgImageUrl({ title: 'Short Drama Genres', subtitle: 'Find your next microdrama by genre' }),
        width: 1200,
        height: 630,
        alt: 'Short drama genres on Rebel Dramas',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: TITLE,
    description: DESCRIPTION,
  },
}

export default async function GenresPage() {
  let summaries: GenreSummary[] = []
  try {
    summaries = await listGenreSummaries()
  } catch (error) {
    console.error('[v0] Genre guide counts failed:', error)
    summaries = GENRES.map((genre) => ({ genre, count: 0 }))
  }

  const crumbs = [
    { name: 'Home', href: '/' },
    { name: 'Genres' },
  ]

  const jsonLd = [
    collectionPageJsonLd({
      name: 'Short Drama Genres',
      description: DESCRIPTION,
      path: '/genres',
      items: GENRES.map((genre) => ({ name: genre.heading, path: genrePath(genre.slug) })),
    }),
    breadcrumbJsonLd(crumbs),
  ]

  return (
    <SeoShell>
      <JsonLd data={jsonLd} />
      <Breadcrumbs items={crumbs} />

      <header>
        <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-primary">
          Genre guide
        </p>
        <h1 className="mt-2 text-balance font-display text-[38px] uppercase leading-[0.98] tracking-wide text-foreground sm:text-[46px]">
          Short Drama Genres
        </h1>
        <p className="mt-3 max-w-2xl text-pretty text-[14.5px] leading-relaxed text-muted-foreground">
          Whether you are looking for a romance short drama online, a billionaire romance mini
          series, a revenge drama series, a werewolf story or a fantasy epic, this guide points you
          to the right shelf. Every collection below is built from titles that are already streaming
          on Rebel Dramas, and each genre page explains what to expect before you press play.
        </p>
      </header>

      <ul className="mt-8 grid gap-3 sm:grid-cols-2">
        {summaries.map(({ genre, count }) => (
          <li key={genre.slug}>
            <Link
              href={genrePath(genre.slug)}
              className="group flex h-full flex-col rounded-2xl border border-white/[0.07] bg-surface p-4 transition hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="flex items-center justify-between gap-2">
                <h2 className="font-display text-[22px] uppercase leading-none tracking-wide text-foreground">
                  {genre.navLabel}
                </h2>
                <ChevronRight
                  className="size-4 shrink-0 text-muted-foreground/70 transition group-hover:text-primary"
                  aria-hidden="true"
                />
              </span>
              <span className="mt-2 text-[12px] font-semibold text-gold">
                {count > 0 ? `${count.toLocaleString('en-US')} dramas` : 'Drama collection'}
              </span>
              <span className="mt-1.5 text-[13px] font-medium leading-snug text-foreground">
                {genre.lead}
              </span>
              <span className="mt-2 line-clamp-3 text-[12.5px] leading-relaxed text-muted-foreground">
                {genre.intro[0]}
              </span>
            </Link>
          </li>
        ))}
      </ul>

      <section aria-labelledby="genres-next-heading" className="mt-10">
        <h2
          id="genres-next-heading"
          className="font-display text-[24px] uppercase leading-none tracking-wide text-foreground"
        >
          Ready to press play?
        </h2>
        <p className="mt-2 max-w-2xl text-[13.5px] leading-relaxed text-muted-foreground">
          Jump straight into the vertical player on the homepage, or check the FAQ for how episodes,
          progress and free viewing work.
        </p>
        <div className="mt-4 flex flex-wrap gap-2.5">
          <Link
            href="/#watch"
            className="inline-flex h-11 items-center rounded-full bg-primary px-5 text-[13.5px] font-bold text-primary-foreground transition hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Watch Now
          </Link>
          <Link
            href="/faq"
            className="inline-flex h-11 items-center rounded-full border border-white/10 bg-surface px-5 text-[13.5px] font-semibold text-foreground transition hover:border-gold/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Read the FAQ
          </Link>
        </div>
      </section>
    </SeoShell>
  )
}
