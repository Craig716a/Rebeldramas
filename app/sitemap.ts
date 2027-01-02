import type { MetadataRoute } from 'next'
import { listDramaSitemapEntries } from '@/lib/catalog'
import { GENRES, genrePath } from '@/lib/genres'
import { SITE_URL } from '@/lib/site'

export const revalidate = 43200

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date()

  const entries: MetadataRoute.Sitemap = [
    { url: `${SITE_URL}/`, lastModified: now, changeFrequency: 'daily', priority: 1 },
    { url: `${SITE_URL}/genres`, lastModified: now, changeFrequency: 'weekly', priority: 0.8 },
    ...GENRES.map((genre) => ({
      url: `${SITE_URL}${genrePath(genre.slug)}`,
      lastModified: now,
      changeFrequency: 'daily' as const,
      priority: 0.9,
    })),
    { url: `${SITE_URL}/faq`, lastModified: now, changeFrequency: 'monthly', priority: 0.5 },
    { url: `${SITE_URL}/privacy`, lastModified: now, changeFrequency: 'yearly', priority: 0.2 },
    { url: `${SITE_URL}/terms`, lastModified: now, changeFrequency: 'yearly', priority: 0.2 },
  ]

  try {
    const dramas = await listDramaSitemapEntries()
    for (const drama of dramas) {
      entries.push({
        url: `${SITE_URL}/drama/${drama.id}`,
        lastModified: drama.syncedAt ?? now,
        changeFrequency: 'weekly',
        priority: 0.7,
      })
    }
  } catch (error) {
    console.error('[v0] Sitemap drama entries failed:', error)
  }

  return entries
}
