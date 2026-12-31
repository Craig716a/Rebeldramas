import { ChevronRight, Play } from 'lucide-react'
import { SiteLink as Link } from '@/components/site-link'
import { HomeFeaturedCard } from '@/components/home-featured-card'
import { JsonLd } from '@/components/seo/json-ld'
import type { GenreSummary } from '@/lib/catalog'
import type { Drama } from '@/lib/dramas'
import { HOME_FAQ_ITEMS } from '@/lib/faq'
import { genrePath } from '@/lib/genres'
import { organizationJsonLd, websiteJsonLd } from '@/lib/seo'

const EXPLORE_LINKS = [
  { label: 'All genres', href: '/genres' },
  { label: 'FAQ', href: '/faq' },
  { label: 'Privacy', href: '/privacy' },
  { label: 'Terms', href: '/terms' },
]

const STEPS = [
  {
    title: 'Pick a story',
    body: 'Browse the New shelf, open a genre, or search by trope such as contract marriage, hidden billionaire or fated mates.',
  },
  {
    title: 'Press play',
    body: 'Every drama plays vertically in your browser from episode 1. No download, no sign-up form to fill in.',
  },
  {
    title: 'Keep your place',
    body: 'Your episode progress, likes and saved titles stay with your viewing profile so you can continue later.',
  },
]

export function HomeSeo({
  featured,
  genres,
  totalDramas,
}: {
  featured: Drama[]
  genres: GenreSummary[]
  totalDramas: number | null
}) {
  return (
    <>
      <JsonLd data={websiteJsonLd()} />
      <JsonLd data={organizationJsonLd()} />

      <h1 id="home-seo-heading" className="sr-only">
        {'Watch Free Micro Dramas & Short Drama Series Online'}
      </h1>

      <section aria-labelledby="home-seo-heading" inert className="sr-only">
        <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-primary">
          Short drama streaming
        </p>
        <p className="mt-4 text-pretty text-[14px] leading-relaxed text-muted-foreground">
          Rebel Dramas is a free short drama website built for vertical storytelling. Stream micro
          dramas and mini drama series online, from billionaire romance and revenge stories to mafia,
          werewolf, family and fantasy dramas, in bite-sized episodes made for your phone.
        </p>
        <p className="mt-3 text-pretty text-[14px] leading-relaxed text-muted-foreground">
          {totalDramas
            ? `Over ${totalDramas.toLocaleString('en-US')} short drama series are ready to watch. `
            : ''}
          Tap any poster to start episode 1 straight away and pick up right where you left off next
          time.
        </p>

        <div className="mt-5 flex flex-wrap gap-2.5">
          <Link
            href="/#watch"
            className="inline-flex h-11 items-center gap-2 rounded-full bg-primary px-5 text-[13.5px] font-bold text-primary-foreground transition hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Play className="size-4 fill-current" aria-hidden="true" />
            Watch Now
          </Link>
          <Link
            href="/genres"
            className="inline-flex h-11 items-center rounded-full border border-white/10 bg-surface px-5 text-[13.5px] font-semibold text-foreground transition hover:border-gold/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Browse genres
          </Link>
        </div>

        {featured.length > 0 && (
          <section aria-labelledby="home-featured-heading" className="mt-10">
            <h2
              id="home-featured-heading"
              className="font-display text-[24px] uppercase leading-none tracking-wide text-foreground"
            >
              Featured short dramas
            </h2>
            <p className="mt-2 text-[13.5px] leading-relaxed text-muted-foreground">
              A hand-picked look at standout series on Rebel Dramas right now. Tap a poster to start
              watching episode 1.
            </p>
            <ul className="mt-4 grid grid-cols-2 gap-x-3 gap-y-4">
              {featured.map((drama) => (
                <li key={drama.id}>
                  <HomeFeaturedCard drama={drama} sizes="(max-width: 430px) 45vw, 200px" />
                </li>
              ))}
            </ul>
          </section>
        )}

        <section aria-labelledby="home-genres-heading" className="mt-10">
          <div className="flex items-end justify-between gap-3">
            <h2
              id="home-genres-heading"
              className="font-display text-[24px] uppercase leading-none tracking-wide text-foreground"
            >
              Browse short drama genres
            </h2>
            <Link
              href="/genres"
              className="shrink-0 rounded-sm pb-0.5 text-[12px] font-semibold text-gold transition hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              All genres
            </Link>
          </div>
          <p className="mt-2 text-[13.5px] leading-relaxed text-muted-foreground">
            Every genre page explains the stories inside it and lists matching series, so you can go
            from mood to first episode in a couple of taps.
          </p>
          <ul className="mt-4 divide-y divide-white/[0.06] overflow-hidden rounded-2xl border border-white/[0.07] bg-surface">
            {genres.map(({ genre, count }) => (
              <li key={genre.slug}>
                <Link
                  href={genrePath(genre.slug)}
                  className="group flex items-center gap-3 px-4 py-3.5 transition hover:bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline gap-2">
                      <span className="text-[14px] font-bold text-foreground">{genre.navLabel}</span>
                      {count > 0 && (
                        <span className="shrink-0 text-[11px] font-semibold tabular-nums text-gold">
                          {count.toLocaleString('en-US')} dramas
                        </span>
                      )}
                    </span>
                    <span className="mt-0.5 line-clamp-2 block text-[12.5px] leading-snug text-muted-foreground">
                      {genre.lead}
                    </span>
                  </span>
                  <ChevronRight
                    className="size-4 shrink-0 text-muted-foreground/70 transition group-hover:text-foreground"
                    aria-hidden="true"
                  />
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="home-how-heading" className="mt-10">
          <h2
            id="home-how-heading"
            className="font-display text-[24px] uppercase leading-none tracking-wide text-foreground"
          >
            How Rebel Dramas works
          </h2>
          <ul className="mt-4 grid gap-3">
            {STEPS.map((step) => (
              <li key={step.title} className="rounded-2xl border border-white/[0.07] bg-surface p-4">
                <h3 className="text-[14.5px] font-bold text-foreground">{step.title}</h3>
                <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground">{step.body}</p>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="home-faq-heading" className="mt-10">
          <h2
            id="home-faq-heading"
            className="font-display text-[24px] uppercase leading-none tracking-wide text-foreground"
          >
            Microdrama questions, answered
          </h2>
          <dl className="mt-4 divide-y divide-white/[0.06] overflow-hidden rounded-2xl border border-white/[0.07] bg-surface">
            {HOME_FAQ_ITEMS.map((item) => (
              <div key={item.question} className="px-4 py-4">
                <dt className="text-[14px] font-bold leading-snug text-foreground">{item.question}</dt>
                <dd className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground">
                  {item.answer}
                </dd>
              </div>
            ))}
          </dl>
          <Link
            href="/faq"
            className="mt-4 inline-flex items-center gap-1 rounded-sm text-[13px] font-semibold text-primary transition hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Read all microdrama FAQs
            <ChevronRight className="size-4" aria-hidden="true" />
          </Link>
        </section>

        <nav aria-label="Explore Rebel Dramas" className="mt-10 border-t border-white/[0.06] pt-5">
          <ul className="flex flex-wrap gap-x-4 gap-y-2 text-[12.5px] font-medium text-muted-foreground">
            {EXPLORE_LINKS.map((link) => (
              <li key={link.href}>
                <Link href={link.href} className="transition hover:text-foreground">
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </section>
    </>
  )
}
