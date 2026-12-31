import type { Metadata } from 'next'

export const SITE_URL = 'https://rebeldramas.com'
export const SITE_NAME = 'Rebel Dramas'
export const SITE_LOCALE = 'en_US'
export const SITE_TAGLINE = 'Watch free micro dramas & short drama series'

export const INDEXABLE_ROBOTS: Metadata['robots'] = {
  index: true,
  follow: true,
  googleBot: {
    index: true,
    follow: true,
    'max-image-preview': 'large',
    'max-snippet': -1,
    'max-video-preview': -1,
  },
}

export function absoluteUrl(path = '/'): string {
  if (/^https?:\/\//i.test(path)) return path
  return new URL(path, SITE_URL).toString()
}

export function buildOgImageUrl(options: { title?: string; subtitle?: string } = {}): string {
  const url = new URL('/og', SITE_URL)
  if (options.title) url.searchParams.set('title', options.title)
  if (options.subtitle) url.searchParams.set('subtitle', options.subtitle)
  return url.toString()
}

export function truncateDescription(text: string, maxLength = 155): string {
  const clean = text.replace(/\s+/g, ' ').trim()
  if (clean.length <= maxLength) return clean
  const cut = clean.slice(0, maxLength - 1)
  const lastSpace = cut.lastIndexOf(' ')
  const clipped = lastSpace > 60 ? cut.slice(0, lastSpace) : cut
  return `${clipped.replace(/[\s,.;:–—-]+$/, '')}…`
}

export function dramaPath(id: string): string {
  return `/drama/${id}`
}

export function playPath(id: string, episode = 1): string {
  return `/?play=${encodeURIComponent(id)}&episode=${episode}`
}

export const EMBED_ORIGIN = 'https://dramabee.app'

/**
 * DramaBee's own watch page for an episode. Mirrors that refuse the viewer's
 * browser (no CORS grant or a hotlink referer check) can only be played
 * directly from the source origin, so those episodes open here instead of
 * relaying every segment through the Worker.
 */
export function embedPlayerUrl(dramaId: string, episode = 1): string {
  return `${EMBED_ORIGIN}/drama/${encodeURIComponent(dramaId)}?ep=${Math.max(1, Math.floor(episode))}`
}
