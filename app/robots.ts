import type { MetadataRoute } from 'next'
import { SITE_URL } from '@/lib/site'

// AI training/indexing crawlers hammer the catalogue (ClaudeBot alone was
// fetching the homepage ~260 times a minute) without sending viewers. Search
// engines stay allowed; only these bulk AI agents are asked to stay out.
const AI_CRAWLERS = [
  'ClaudeBot',
  'Claude-User',
  'Claude-SearchBot',
  'GPTBot',
  'OAI-SearchBot',
  'ChatGPT-User',
  'CCBot',
  'Bytespider',
  'Amazonbot',
  'Applebot-Extended',
  'Google-Extended',
  'meta-externalagent',
]

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: AI_CRAWLERS,
        disallow: '/',
      },
      {
        userAgent: '*',
        allow: '/',
        disallow: ['/api/'],
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  }
}
