import { absoluteUrl, SITE_NAME, SITE_URL, SITE_TAGLINE } from './site'

type JsonLdObject = Record<string, unknown>

const PUBLISHER = {
  '@type': 'Organization',
  name: SITE_NAME,
  url: `${SITE_URL}/`,
}

export function websiteJsonLd(): JsonLdObject {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: SITE_NAME,
    alternateName: 'Rebel Dramas – Micro Dramas & Short Drama Series',
    url: `${SITE_URL}/`,
    description: `${SITE_NAME} is a free short drama website for streaming micro dramas, mini drama series and vertical short-form dramas online.`,
    inLanguage: 'en',
    publisher: PUBLISHER,
  }
}

export function organizationJsonLd(): JsonLdObject {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: 'Rebel Dramas',
    url: 'https://rebeldramas.com',
    logo: 'https://rebeldramas.com/logo.png',
  }
}

export function breadcrumbJsonLd(items: Array<{ name: string; href?: string }>): JsonLdObject {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      ...(item.href ? { item: absoluteUrl(item.href) } : {}),
    })),
  }
}

export function tvSeriesJsonLd(args: {
  title: string
  description: string
  poster: string
  path: string
  episodeCount: number
  genres: string[]
  releaseDate?: string | null
}): JsonLdObject {
  const data: JsonLdObject = {
    '@context': 'https://schema.org',
    '@type': 'TVSeries',
    name: args.title,
    url: absoluteUrl(args.path),
    description: args.description,
    image: args.poster,
    numberOfEpisodes: args.episodeCount,
    inLanguage: 'en',
    publisher: PUBLISHER,
  }
  if (args.genres.length > 0) data.genre = args.genres
  if (args.releaseDate) {
    const parsed = new Date(args.releaseDate)
    if (!Number.isNaN(parsed.getTime())) data.datePublished = parsed.toISOString().slice(0, 10)
  }
  return data
}

export function collectionPageJsonLd(args: {
  name: string
  description: string
  path: string
  items: Array<{ name: string; path: string }>
  totalItems?: number
}): JsonLdObject {
  return {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: args.name,
    description: args.description,
    url: absoluteUrl(args.path),
    isPartOf: { '@type': 'WebSite', name: SITE_NAME, url: `${SITE_URL}/` },
    mainEntity: {
      '@type': 'ItemList',
      numberOfItems: args.totalItems ?? args.items.length,
      itemListElement: args.items.map((item, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        url: absoluteUrl(item.path),
        name: item.name,
      })),
    },
  }
}

export function faqPageJsonLd(items: Array<{ question: string; answer: string }>): JsonLdObject {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: items.map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.answer,
      },
    })),
  }
}

export function itemListJsonLd(items: Array<{ name: string; path: string }>): JsonLdObject {
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: `${SITE_NAME} genre collections`,
    description: SITE_TAGLINE,
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      url: absoluteUrl(item.path),
      name: item.name,
    })),
  }
}
