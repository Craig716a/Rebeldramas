import type { Metadata } from 'next'
import { cookies } from 'next/headers'
import { AppShell } from '@/components/app-shell'
import { HomeSeo } from '@/components/home-seo'
import { listCatalog, listGenreSummaries, listTropes, type GenreSummary } from '@/lib/catalog'
import { DRAMA_ID_PATTERN, type Drama } from '@/lib/dramas'
import { getPlaybackPlan } from '@/lib/playback'
import type { PlaybackPlan } from '@/lib/playback-types'
import { buildOgImageUrl, INDEXABLE_ROBOTS, SITE_LOCALE, SITE_NAME, SITE_URL } from '@/lib/site'
import { getViewerState, isViewerId, VIEWER_COOKIE } from '@/lib/state'
import type { ViewerState } from '@/lib/types'
import type { CatalogResponse } from '@/lib/use-catalog'

export const dynamic = 'force-dynamic'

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

function parsePlayRequest(params: Record<string, string | string[] | undefined>) {
  const candidates = [params.play, params.drama]
  const dramaId = candidates.find(
    (value): value is string => typeof value === 'string' && DRAMA_ID_PATTERN.test(value),
  )
  if (!dramaId) return null
  const rawEpisode = typeof params.episode === 'string' ? Number(params.episode) : NaN
  const episode = Number.isFinite(rawEpisode) && rawEpisode > 0 ? Math.floor(rawEpisode) : undefined
  return { dramaId, episode }
}

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  let initialState: ViewerState | null = null

  try {
    const jar = await cookies()
    const viewerId = jar.get(VIEWER_COOKIE)?.value
    if (isViewerId(viewerId)) {
      initialState = await getViewerState(viewerId)
    }
  } catch (error) {
    console.error('[v0] Could not preload viewer state:', error)
  }

  const params = await searchParams
  const initialPlay = parsePlayRequest(params)

  let initialPlayback: PlaybackPlan | null = null
  if (initialPlay) {
    try {
      initialPlayback = await getPlaybackPlan(initialPlay.dramaId)
    } catch (error) {
      console.error('[v0] Playback plan preload failed:', error)
    }
  }

  let initialFeed: CatalogResponse | null = null
  let featured: Drama[] = []
  let genres: GenreSummary[] = []

  try {
    const [catalog, tropeList, summaries] = await Promise.all([
      listCatalog({ section: 'new', limit: 48 }),
      listTropes(24),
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
      initialState={initialState}
      initialPlay={initialPlay}
      initialPlayback={initialPlayback}
      initialFeed={initialFeed}
      homeSeo={<HomeSeo featured={featured} genres={genres} totalDramas={initialFeed?.total ?? null} />}
    />
  )
}
