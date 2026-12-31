import type { Metadata } from 'next'
import { SiteLink as Link } from '@/components/site-link'
import { Breadcrumbs } from '@/components/seo/breadcrumbs'
import { JsonLd } from '@/components/seo/json-ld'
import { SeoShell } from '@/components/seo/seo-shell'
import { FAQ_ITEMS } from '@/lib/faq'
import { GENRES, genrePath } from '@/lib/genres'
import { breadcrumbJsonLd, faqPageJsonLd } from '@/lib/seo'
import { buildOgImageUrl, INDEXABLE_ROBOTS, SITE_LOCALE, SITE_NAME } from '@/lib/site'

const TITLE = 'Microdrama & Short Drama FAQ'
const DESCRIPTION =
  'Answers about microdramas, vertical dramas and watching short drama episodes online free on Rebel Dramas: how episodes work, genres, devices and more.'

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: '/faq' },
  robots: INDEXABLE_ROBOTS,
  openGraph: {
    type: 'website',
    url: '/faq',
    siteName: SITE_NAME,
    locale: SITE_LOCALE,
    title: TITLE,
    description: DESCRIPTION,
    images: [
      {
        url: buildOgImageUrl({ title: 'Microdrama FAQ', subtitle: 'Short dramas, vertical episodes and how to watch' }),
        width: 1200,
        height: 630,
        alt: 'Rebel Dramas microdrama FAQ',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: TITLE,
    description: DESCRIPTION,
  },
}

export default function FaqPage() {
  const crumbs = [
    { name: 'Home', href: '/' },
    { name: 'FAQ' },
  ]

  const jsonLd = [
    faqPageJsonLd(FAQ_ITEMS.map((item) => ({ question: item.question, answer: item.answer }))),
    breadcrumbJsonLd(crumbs),
  ]

  return (
    <SeoShell>
      <JsonLd data={jsonLd} />
      <Breadcrumbs items={crumbs} />

      <header>
        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-primary">
          Help centre
        </p>
        <h1 className="mt-2 text-balance font-display text-[38px] uppercase leading-[0.98] tracking-wide text-foreground sm:text-[46px]">
          Microdrama &amp; Short Drama FAQ
        </h1>
        <p className="mt-3 max-w-2xl text-pretty text-[14.5px] leading-relaxed text-muted-foreground">
          New to microdramas or wondering how Rebel Dramas works? These are the questions viewers ask
          most, answered plainly. If you still need help, the Help &amp; Feedback option inside your
          profile is the fastest way to reach us.
        </p>
      </header>

      <div className="mt-7 space-y-3">
        {FAQ_ITEMS.map((item, index) => (
          <section
            key={item.question}
            aria-labelledby={`faq-${index}`}
            className="rounded-2xl border border-white/[0.07] bg-surface p-4 sm:p-5"
          >
            <h2
              id={`faq-${index}`}
              className="text-balance text-[16px] font-bold leading-snug text-foreground"
            >
              {item.question}
            </h2>
            <p className="mt-2 text-pretty text-[13.5px] leading-relaxed text-muted-foreground">
              {item.answer}
            </p>
            {item.links && item.links.length > 0 && (
              <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5">
                {item.links.map((link) => (
                  <li key={link.href}>
                    <Link
                      href={link.href}
                      className="rounded-sm text-[12.5px] font-semibold text-gold underline decoration-gold/40 underline-offset-2 transition hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        ))}
      </div>

      <section aria-labelledby="faq-genres-heading" className="mt-10">
        <h2
          id="faq-genres-heading"
          className="font-display text-[24px] uppercase leading-none tracking-wide text-foreground"
        >
          Start with a genre
        </h2>
        <ul className="mt-4 flex flex-wrap gap-2">
          {GENRES.map((genre) => (
            <li key={genre.slug}>
              <Link
                href={genrePath(genre.slug)}
                className="inline-flex rounded-full border border-white/[0.08] bg-surface px-3.5 py-2 text-[12.5px] font-semibold text-foreground transition hover:border-gold/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {genre.heading}
              </Link>
            </li>
          ))}
          <li>
            <Link
              href="/genres"
              className="inline-flex rounded-full border border-white/[0.08] bg-surface px-3.5 py-2 text-[12.5px] font-semibold text-gold transition hover:border-gold/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Full genre guide
            </Link>
          </li>
        </ul>
      </section>
    </SeoShell>
  )
}
