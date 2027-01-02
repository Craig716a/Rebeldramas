import type { Metadata } from 'next'
import { AppShell } from '@/components/app-shell'
import { HomeSeo } from '@/components/home-seo'
import { listCatalog, listGenreSummaries, listTropes, type GenreSummary } from '@/lib/catalog'
import type { Drama } from '@/lib/dramas'
import { buildOgImageUrl, INDEXABLE_ROBOTS, SITE_LOCALE, SITE_NAME, SITE_URL } from '@/lib/site'
import type { CatalogResponse } from '@/lib/use-catalog'

// Statically rendered and shared at the CDN edge. Anything visitor-specific
// (viewer state, deep links) is loaded by the client shell instead, so crawler
// and repeat visits never re-render this page on a function.
export const revalidate = 300

const INITIAL_FEED_LIMIT = 24
const INITIAL_TROPE_LIMIT = 24

const HOME_TITLE = 'Rebel Dramas – Watch Free Micro Dramas & Short Drama Series'
const HOME_DESCRIPTION =
  'Watch free micro dramas and short drama series on Rebel Dramas. Explore romance, billionaire, revenge, mafia, werewolf, family and fantasy stories online.'

export const metadata: Metadata = {
  title: { absolute: HOME_TITLE },
  description: HOME_DESCRIPTION,
  alternates: { canonical: `${SITE_URL}/` },
  robots: INDEXABLE_ROBOTS,
  openGraph: {
    type: 'website',
    url: `${SITE_URL}/`,
    siteName: SITE_NAME,
    locale: SITE_LOCALE,
    title: HOME_TITLE,
    description: HOME_DESCRIPTION,
    images: [
      {
        url: buildOgImageUrl(),
        width: 1200,
        height: 630,
        alt: 'Rebel Dramas – watch free micro dramas and short drama series',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: HOME_TITLE,
    description: HOME_DESCRIPTION,
    images: [buildOgImageUrl()],
  },
}

export default async function Page() {
  let initialFeed: CatalogResponse | null = null
  let featured: Drama[] = []
  let genres: GenreSummary[] = []

  try {
    const [catalog, tropeList, summaries] = await Promise.all([
      listCatalog({ section: 'new', limit: INITIAL_FEED_LIMIT }),
      listTropes(INITIAL_TROPE_LIMIT),
      listGenreSummaries(),
    ])
    initialFeed = { ...catalog, tropes: tropeList }
    featured = catalog.dramas.slice(0, 6)
    genres = summaries
  } catch (error) {
    console.error('[v0] Homepage catalogue preload failed:', error)
  }

  return (
    <AppShell
      initialFeed={initialFeed}
      homeSeo={<HomeSeo featured={featured} genres={genres} totalDramas={initialFeed?.total ?? null} />}
    />
  )
}
