import { ArrowLeft } from 'lucide-react'
import { SiteLink as Link } from '@/components/site-link'

export type LegalSection = {
  heading: string
  paragraphs: string[]
  bullets?: string[]
}

export function LegalPage({
  eyebrow,
  title,
  updated,
  intro,
  sections,
}: {
  eyebrow: string
  title: string
  updated: string
  intro: string
  sections: LegalSection[]
}) {
  return (
    <div className="min-h-dvh bg-background text-foreground">
      <div className="mx-auto flex min-h-dvh w-full max-w-[430px] flex-col">
        <header className="sticky top-0 z-10 flex items-center gap-3 border-b border-white/[0.06] bg-background/90 px-4 py-3 backdrop-blur">
          <Link
            href="/"
            aria-label="Back to Rebel Dramas"
            className="grid size-9 shrink-0 place-items-center rounded-full border border-white/10 bg-surface text-muted-foreground transition hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
          </Link>
          <span className="font-display text-[20px] uppercase tracking-[0.14em] text-foreground">
            Rebel Dramas
          </span>
        </header>

        <main className="flex-1 px-4 pb-12 pt-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-primary">
            {eyebrow}
          </p>
          <h1 className="mt-1 text-balance font-display text-[34px] uppercase leading-none tracking-wide text-foreground">
            {title}
          </h1>
          <p className="mt-2 text-[12px] text-muted-foreground">Last updated: {updated}</p>
          <p className="mt-4 text-[14px] leading-relaxed text-muted-foreground">{intro}</p>

          <div className="mt-6 space-y-3">
            {sections.map((section) => (
              <section
                key={section.heading}
                aria-label={section.heading}
                className="rounded-2xl border border-white/[0.07] bg-surface p-4"
              >
                <h2 className="text-[15px] font-bold leading-snug text-foreground">
                  {section.heading}
                </h2>
                {section.paragraphs.map((paragraph) => (
                  <p
                    key={paragraph}
                    className="mt-2 text-[13px] leading-relaxed text-muted-foreground"
                  >
                    {paragraph}
                  </p>
                ))}
                {section.bullets && (
                  <ul className="mt-2 list-disc space-y-1.5 pl-4 text-[13px] leading-relaxed text-muted-foreground">
                    {section.bullets.map((bullet) => (
                      <li key={bullet}>{bullet}</li>
                    ))}
                  </ul>
                )}
              </section>
            ))}
          </div>
        </main>
      </div>
    </div>
  )
}
