'use client'

import { RotateCw, ShieldAlert } from 'lucide-react'

type AdBlockGateProps = {
  onRetry: () => void
  onDismiss?: () => void
  dismissLabel?: string
  busy?: boolean
}

export function AdBlockGate({
  onRetry,
  onDismiss,
  dismissLabel = 'Close',
  busy = false,
}: AdBlockGateProps) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="adblock-gate-title"
      aria-describedby="adblock-gate-desc"
      className="fixed inset-0 z-[110] flex items-center justify-center bg-black/85 px-5 backdrop-blur-md"
    >
      <div className="w-full max-w-sm rounded-3xl border border-white/10 bg-surface p-6 text-center shadow-2xl">
        <span className="mx-auto grid size-14 place-items-center rounded-2xl border border-primary/25 bg-primary/10 text-primary">
          <ShieldAlert className="size-7" aria-hidden="true" />
        </span>
        <h2
          id="adblock-gate-title"
          className="mt-4 font-display text-2xl uppercase leading-tight tracking-wide text-foreground"
        >
          Ads are blocked
        </h2>
        <p
          id="adblock-gate-desc"
          className="mt-2 text-[13px] leading-relaxed text-muted-foreground"
        >
          Rebel Dramas is free because of the short ads that play between episodes. An ad blocker,
          privacy extension or DNS filter stopped this ad from loading, so it could not be counted.
        </p>
        <p className="mt-3 rounded-2xl border border-white/10 bg-background/60 px-3.5 py-3 text-left text-[12.5px] leading-relaxed text-foreground/85">
          <span className="font-semibold text-foreground">To continue:</span> turn off your ad
          blocker for this site (or allow ads in your privacy extension), then tap try again.
        </p>
        <div className="mt-5 flex flex-col gap-2">
          <button
            type="button"
            onClick={onRetry}
            disabled={busy}
            autoFocus
            className="inline-flex h-12 items-center justify-center gap-2 rounded-2xl bg-primary px-5 text-sm font-bold text-primary-foreground transition hover:bg-primary/90 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:opacity-60"
          >
            <RotateCw className={busy ? 'size-4 animate-spin' : 'size-4'} aria-hidden="true" />
            {busy ? 'Checking…' : 'Try again'}
          </button>
          {onDismiss && (
            <button
              type="button"
              onClick={onDismiss}
              className="inline-flex h-11 items-center justify-center rounded-2xl border border-white/10 bg-transparent px-5 text-[13px] font-semibold text-muted-foreground transition hover:bg-white/5 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
            >
              {dismissLabel}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
