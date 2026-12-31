import { SiteLink as Link } from '@/components/site-link'
import type { ReactNode } from 'react'
import { GENRES, genrePath } from '@/lib/genres'

function BrandMark() {
  return (
    <span className="flex items-center gap-2">
      <span
        aria-hidden="true"
        className="grid size-7 place-items-center rounded-lg bg-primary font-display text-[19px] leading-none text-primary-foreground"
      >
        R
      </span>
      <span className="font-display text-[18px] leading-none tracking-[0.06em] text-foreground">
        REBEL DRAMAS
      </span>
    </span>
  )
}

export function SeoShell({ children }: { children: ReactNode }) {
  const year = new Date().getFullYear()

  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-primary-foreground"
      >
        Skip to content
      </a>

      <header className="sticky top-0 z-40 border-b border-white/[0.06] bg-background/90 backdrop-blur">
        <div className="mx-auto flex w-full max-w-3xl items-center justify-between gap-3 px-4 py-3">
          <Link
            href="/"
            aria-label="Rebel Dramas home"
            className="rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <BrandMark />
          </Link>
          <nav aria-label="Primary" className="flex items-center gap-1.5">
            <Link
              href="/genres"
              className="rounded-full px-2.5 py-2 text-[12.5px] font-semibold text-muted-foreground transition hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Genres
            </Link>
            <Link
              href="/faq"
              className="hidden rounded-full px-2.5 py-2 text-[12.5px] font-semibold text-muted-foreground transition hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:inline-flex"
            >
              FAQ
            </Link>
            <Link
              href="/#watch"
              className="inline-flex h-9 items-center rounded-full bg-primary px-4 text-[12.5px] font-bold text-primary-foreground transition hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Watch Now
            </Link>
          </nav>
        </div>
      </header>

      <main id="main-content" className="mx-auto w-full max-w-3xl flex-1 px-4 pb-14 pt-5">
        {children}
      </main>

      <footer className="border-t border-white/[0.06] bg-surface/50">
        <div className="mx-auto w-full max-w-3xl px-4 py-8">
          <Link
            href="/"
            aria-label="Rebel Dramas home"
            className="inline-flex rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <BrandMark />
          </Link>
          <p className="mt-3 max-w-md text-[13px] leading-relaxed text-muted-foreground">
            Free short dramas, microdramas and vertical series, streamed in quick episodes on your
            phone or desktop.
          </p>

          <nav aria-label="Genres" className="mt-6">
            <h2 className="text-[11px] font-semibold uppercase tracking-[0.2em] text-gold">Genres</h2>
            <ul className="mt-2.5 grid grid-cols-2 gap-x-4 gap-y-2 text-[13px] sm:grid-cols-3">
              {GENRES.map((genre) => (
                <li key={genre.slug}>
                  <Link
                    href={genrePath(genre.slug)}
                    className="rounded-sm text-muted-foreground transition hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {genre.navLabel}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <div className="mt-6 flex flex-wrap gap-x-5 gap-y-2 border-t border-white/[0.06] pt-4 text-[12.5px] text-muted-foreground">
            <Link href="/" className="transition hover:text-foreground">
              Watch now
            </Link>
            <Link href="/genres" className="transition hover:text-foreground">
              All genres
            </Link>
            <Link href="/faq" className="transition hover:text-foreground">
              FAQ
            </Link>
            <Link href="/privacy" className="transition hover:text-foreground">
              Privacy
            </Link>
            <Link href="/terms" className="transition hover:text-foreground">
              Terms
            </Link>
          </div>

          <p className="mt-4 text-[11.5px] leading-relaxed text-muted-foreground/80">
            © {year} Rebel Dramas. All titles, posters and videos belong to their respective owners.
          </p>
        </div>
      </footer>
    </div>
  )
}
