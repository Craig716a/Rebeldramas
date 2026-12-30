'use client'

import {
  Check,
  Clapperboard,
  Coins,
  Crown,
  Flame,
  Gift,
  Loader2,
  Play,
  Star,
  Video,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import useSWR from 'swr'
import { AdBlockGate } from '@/components/ad-block-gate'
import { AdInterstitial, type AdCloseReason } from '@/components/ad-interstitial'
import { BadgeTag, PosterImage } from '@/components/drama-bits'
import { useViewer } from '@/components/viewer-context'
import { detectAdBlock, loadInterstitialAd, type VastAd } from '@/lib/ads'
import type { Drama } from '@/lib/dramas'
import { jsonFetcher, type CatalogResponse } from '@/lib/use-catalog'
import { cn } from '@/lib/utils'

type ClaimKind = 'bonus' | 'ad' | 'login'

const STREAK_DAYS = [
  { day: 1, reward: 10 },
  { day: 2, reward: 10 },
  { day: 3, reward: 20 },
  { day: 4, reward: 20 },
  { day: 5, reward: 30 },
  { day: 6, reward: 40 },
  { day: 7, reward: 55 },
]

export function RewardsView() {
  const { state, runAction, notify, openVip, launchDrama } = useViewer()
  const { profile } = state
  const [busy, setBusy] = useState<ClaimKind | null>(null)
  const [ad, setAd] = useState<VastAd | null>(null)
  const [adBlocked, setAdBlocked] = useState(false)
  const pendingClaimRef = useRef<ClaimKind | null>(null)
  const mountedRef = useRef(true)
  const { data: picksData } = useSWR<CatalogResponse>('/api/catalog?section=new&limit=3', jsonFetcher, {
    revalidateOnFocus: false,
  })
  const picks = picksData?.dramas ?? []
  const activeDay = ((Math.max(profile.streak, 1) - 1) % 7) + 1

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  async function grant(kind: ClaimKind) {
    const action =
      kind === 'bonus'
        ? ({ type: 'rewards/bonus' } as const)
        : kind === 'ad'
          ? ({ type: 'rewards/ad' } as const)
          : ({ type: 'rewards/login' } as const)
    const ok = await runAction(action)
    setBusy(null)
    if (!ok) return
    if (kind === 'bonus') notify('+10 coins from your bonus video', 'success')
    if (kind === 'ad') notify('+10 coins from watching ads', 'success')
    if (kind === 'login') notify('+80 coins from your login reward', 'success')
  }

  async function claim(kind: ClaimKind) {
    if (busy) return
    setBusy(kind)
    if (profile.adFree) {
      void grant(kind)
      return
    }

    const result = await loadInterstitialAd()
    if (!mountedRef.current) return
    if (result.status === 'ad') {
      pendingClaimRef.current = kind
      setAd(result.ad)
      return
    }
    // No countable impression reached HilltopAds because the request was
    // blocked: keep the reward locked until ads are allowed again.
    if (result.status === 'blocked' || detectAdBlock()) {
      pendingClaimRef.current = kind
      setAdBlocked(true)
      setBusy(null)
      return
    }
    void grant(kind)
  }

  function finishAd(reason: AdCloseReason) {
    setAd(null)
    if (reason === 'failed' && detectAdBlock()) {
      setAdBlocked(true)
      return
    }
    const kind = pendingClaimRef.current
    pendingClaimRef.current = null
    if (kind) {
      void grant(kind)
    } else {
      setBusy(null)
    }
  }

  function retryAfterAdBlock() {
    const kind = pendingClaimRef.current
    setAdBlocked(false)
    if (kind) {
      void claim(kind)
    } else {
      setBusy(null)
    }
  }

  function dismissAdBlock() {
    pendingClaimRef.current = null
    setAdBlocked(false)
    setBusy(null)
  }

  function openPick(drama: Drama) {
    if (!profile.vip) {
      openVip()
      return
    }
    launchDrama(drama.id, 1)
  }

  const bonusMaxed = profile.bonusClaims >= 10
  const adsMaxed = profile.adClaims >= 20

  return (
    <div className="flex h-full flex-col bg-background">
      <header className="shrink-0 px-4 pb-1 pt-4">
        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-primary">
          Perks for watching
        </p>
        <h1 className="mt-1 font-display text-[34px] uppercase leading-none tracking-wide text-foreground">
          Rewards
        </h1>
      </header>

      <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto px-4 pb-8 pt-3">
        <section aria-label="Reward balance" className="grid grid-cols-2 gap-2.5">
          <div className="rounded-2xl border border-gold/20 bg-gold/[0.07] p-4">
            <div className="flex items-center gap-2 text-gold">
              <Coins className="size-4" aria-hidden="true" />
              <span className="text-[11px] font-semibold uppercase tracking-[0.14em]">Coins</span>
            </div>
            <p className="mt-2 font-display text-[38px] leading-none tabular-nums text-foreground">
              {profile.coins}
            </p>
            <p className="mt-1.5 text-[11px] text-muted-foreground">Reward balance</p>
          </div>
          <div className="rounded-2xl border border-white/[0.07] bg-surface p-4">
            <div className="flex items-center gap-2 text-primary">
              <Star className="size-4 fill-current" aria-hidden="true" />
              <span className="text-[11px] font-semibold uppercase tracking-[0.14em]">Points</span>
            </div>
            <p className="mt-2 font-display text-[38px] leading-none tabular-nums text-foreground">
              {profile.points}
            </p>
            <p className="mt-1.5 text-[11px] text-muted-foreground">Member points</p>
          </div>
        </section>

        <section
          aria-labelledby="streak-title"
          className="mt-3 rounded-3xl border border-white/[0.07] bg-surface p-4"
        >
          <div className="flex items-center gap-2">
            <span className="grid size-8 place-items-center rounded-xl bg-primary/15 text-primary">
              <Flame className="size-4 fill-current" aria-hidden="true" />
            </span>
            <h2 id="streak-title" className="text-[13.5px] font-semibold text-foreground">
              You’ve maintained a streak of{' '}
              <span className="text-primary">{profile.streak} day{profile.streak === 1 ? '' : 's'}</span>
            </h2>
          </div>

          <ol className="mt-3.5 grid grid-cols-7 gap-1.5">
            {STREAK_DAYS.map(({ day, reward }) => {
              const active = day === activeDay
              const done = day < activeDay
              return (
                <li
                  key={day}
                  aria-current={active ? 'step' : undefined}
                  className={cn(
                    'flex flex-col items-center gap-1 rounded-xl border px-0.5 py-2 text-center',
                    active
                      ? 'border-primary/50 bg-primary text-primary-foreground'
                      : done
                        ? 'border-gold/25 bg-gold/10 text-gold'
                        : 'border-white/[0.05] bg-surface-raised text-foreground',
                  )}
                >
                  <span
                    className={cn(
                      'text-[9px] font-semibold uppercase tracking-wide',
                      active ? 'text-white/80' : 'text-muted-foreground',
                    )}
                  >
                    Day{day}
                  </span>
                  <span
                    className={cn(
                      'grid size-6 place-items-center rounded-full',
                      active ? 'bg-white/20 text-white' : done ? 'bg-gold/15 text-gold' : 'bg-gold/10 text-gold',
                    )}
                  >
                    {done ? (
                      <Check className="size-3" strokeWidth={3} aria-hidden="true" />
                    ) : (
                      <Coins className="size-3.5" aria-hidden="true" />
                    )}
                  </span>
                  <span className="text-[10px] font-bold tabular-nums">+{reward}</span>
                </li>
              )
            })}
          </ol>

          <button
            type="button"
            onClick={() => claim('bonus')}
            disabled={bonusMaxed || busy !== null}
            className="mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary text-[14px] font-bold text-primary-foreground shadow-[0_12px_28px_-14px] shadow-primary/80 transition hover:bg-primary/90 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50"
          >
            {busy === 'bonus' ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Gift className="size-4" aria-hidden="true" />
            )}
            {bonusMaxed ? 'Bonus limit reached' : `Get Bonus (${profile.bonusClaims}/10)`}
          </button>
          <p className="mt-2 text-center text-[11px] text-muted-foreground">
            Earn up to <span className="font-semibold text-primary">100 coins</span> from bonus videos
            today
          </p>
        </section>

        <section aria-labelledby="picks-title" className="mt-6">
          <div className="flex items-end justify-between gap-3">
            <div>
              <h2
                id="picks-title"
                className="font-display text-[22px] uppercase leading-none tracking-wide text-foreground"
              >
                Today’s free picks
              </h2>
              <p className="mt-1.5 text-[12px] text-muted-foreground">
                Included with your free VIP preview
              </p>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full border border-gold/25 bg-gold/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-gold">
              <Crown className="size-3 fill-current" aria-hidden="true" />
              VIP
            </span>
          </div>

          <div className="mt-3 grid grid-cols-3 gap-x-2.5">
            {picks.map((drama) => (
              <button
                key={drama.id}
                type="button"
                onClick={() => openPick(drama)}
                aria-label={
                  profile.vip
                    ? `Watch episode 1 of ${drama.title}`
                    : `Unlock VIP preview to watch ${drama.title}`
                }
                className="group text-left focus-visible:outline-none"
              >
                <div className="relative aspect-[2/3] overflow-hidden rounded-xl bg-surface ring-1 ring-white/[0.06] transition group-hover:ring-gold/50 group-focus-visible:ring-2 group-focus-visible:ring-ring">
                  <PosterImage drama={drama} sizes="(max-width: 430px) 30vw, 130px" />
                  <div
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/80 via-black/10 to-transparent"
                  />
                  {drama.badge && (
                    <BadgeTag
                      badge={drama.badge}
                      className="absolute left-1.5 top-1.5 origin-top-left scale-90"
                    />
                  )}
                  <span className="absolute bottom-1.5 left-1.5 inline-flex items-center gap-1 rounded-md bg-gold px-1.5 py-1 text-[9px] font-bold uppercase leading-none text-gold-foreground">
                    <Play className="size-2.5 fill-current" aria-hidden="true" />
                    EP 1 free
                  </span>
                </div>
                <h3 className="mt-2 line-clamp-2 text-[12.5px] font-semibold leading-snug text-foreground">
                  {drama.title}
                </h3>
                <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                  {drama.primaryTrope ?? 'Short drama'}
                </p>
              </button>
            ))}
          </div>
        </section>

        <section aria-labelledby="earn-title" className="mt-6">
          <h2
            id="earn-title"
            className="font-display text-[22px] uppercase leading-none tracking-wide text-foreground"
          >
            Earn Rewards
          </h2>

          <div className="mt-3 divide-y divide-white/[0.06] overflow-hidden rounded-2xl border border-white/[0.07] bg-surface">
            <div className="flex items-center gap-3 p-3.5">
              <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-surface-raised text-gold">
                <Video className="size-5" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <h3 className="text-[13.5px] font-semibold text-foreground">
                  Watch Ads ({profile.adClaims}/20)
                </h3>
                <p className="mt-0.5 flex items-center gap-1 text-[11.5px] text-muted-foreground">
                  <Coins className="size-3 text-gold" aria-hidden="true" />
                  +10 coins · after each ad
                </p>
              </div>
              <button
                type="button"
                onClick={() => claim('ad')}
                disabled={adsMaxed || busy !== null}
                aria-label={busy === 'ad' ? 'Adding ad reward' : 'Watch ad for 10 coins'}
                className="inline-flex h-10 min-w-[82px] shrink-0 items-center justify-center rounded-xl bg-gold px-4 text-[13px] font-bold text-gold-foreground transition hover:bg-gold/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold disabled:pointer-events-none disabled:bg-surface-raised disabled:text-muted-foreground"
              >
                {busy === 'ad' ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : adsMaxed ? (
                  'Maxed'
                ) : (
                  'Watch'
                )}
              </button>
            </div>

            <div className="flex items-center gap-3 p-3.5">
              <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-surface-raised text-primary">
                <Clapperboard className="size-5" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <h3 className="text-[13.5px] font-semibold text-foreground">Login Reward</h3>
                <p className="mt-0.5 flex items-center gap-1 text-[11.5px] text-muted-foreground">
                  <Coins className="size-3 text-gold" aria-hidden="true" />
                  +80 coins · once per day · after an ad
                </p>
              </div>
              <button
                type="button"
                onClick={() => claim('login')}
                disabled={profile.loginClaimed || busy !== null}
                aria-label={busy === 'login' ? 'Claiming login reward' : 'Claim 80 coin login reward'}
                className="inline-flex h-10 min-w-[82px] shrink-0 items-center justify-center rounded-xl bg-primary px-4 text-[13px] font-bold text-primary-foreground transition hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:bg-surface-raised disabled:text-muted-foreground"
              >
                {busy === 'login' ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : profile.loginClaimed ? (
                  'Claimed'
                ) : (
                  'Claim'
                )}
              </button>
            </div>
          </div>
        </section>

        {state.rewards.length > 0 && (
          <section aria-labelledby="activity-title" className="mt-6">
            <h2
              id="activity-title"
              className="font-display text-[22px] uppercase leading-none tracking-wide text-foreground"
            >
              Recent activity
            </h2>
            <ul className="mt-3 divide-y divide-white/[0.06] overflow-hidden rounded-2xl border border-white/[0.07] bg-surface">
              {state.rewards.slice(0, 6).map((event) => (
                <li key={event.id} className="flex items-center gap-3 px-3.5 py-3">
                  <span className="grid size-8 shrink-0 place-items-center rounded-full bg-gold/10 text-gold">
                    <Coins className="size-3.5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[12.5px] font-semibold text-foreground">{event.kind}</p>
                    <p className="truncate text-[11px] text-muted-foreground">{event.note}</p>
                  </div>
                  <span className="shrink-0 text-[13px] font-bold tabular-nums text-gold">
                    +{event.amount}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      {ad && <AdInterstitial ad={ad} onClose={finishAd} />}

      {adBlocked && (
        <AdBlockGate onRetry={retryAfterAdBlock} onDismiss={dismissAdBlock} dismissLabel="Not now" />
      )}
    </div>
  )
}
