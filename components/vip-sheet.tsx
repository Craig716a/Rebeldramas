'use client'

import { Check, Crown, Sparkles, X } from 'lucide-react'
import { BottomSheet } from '@/components/ui/sheet'
import { useViewer } from '@/components/viewer-context'

type VipSheetProps = {
  open: boolean
  onClose: () => void
}

const PERKS = [
  'Every episode unlocked instantly',
  'No ads between episodes',
  'New drops before anyone else',
  'Save unlimited dramas to My List',
]

export function VipSheet({ open, onClose }: VipSheetProps) {
  const { state, runAction, notify, navigate } = useViewer()
  const active = state.profile.vip

  async function activate() {
    if (active) {
      onClose()
      navigate('forYou')
      return
    }
    const ok = await runAction(
      { type: 'vip/activate' },
      (current) => ({ ...current, profile: { ...current.profile, vip: true } }),
    )
    if (ok) {
      notify('VIP preview unlocked. Every episode is yours.', 'success')
    }
  }

  return (
    <BottomSheet open={open} onClose={onClose} label="Rebel Dramas VIP">
      <div className="relative overflow-hidden px-5 pb-2 pt-3">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-16 -top-20 size-56 rounded-full bg-gold/15 blur-3xl"
        />
        <div className="relative flex items-start justify-between">
          <div className="flex items-center gap-3">
            <span className="grid size-12 place-items-center rounded-2xl border border-gold/30 bg-gold/10 text-gold">
              <Crown className="size-6" aria-hidden="true" />
            </span>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-gold">Rebel Dramas VIP</p>
              <h2 className="font-display text-3xl uppercase tracking-wide text-foreground">
                {active ? 'You’re in' : 'All access'}
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close VIP sheet"
            className="grid size-9 place-items-center rounded-full border border-white/10 bg-white/5 text-muted-foreground transition hover:text-foreground"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>

        <p className="relative mt-4 text-sm leading-relaxed text-muted-foreground">
          {active
            ? 'Your VIP preview is active on this device. Every episode, every ending — unlocked.'
            : 'Unlock every episode and skip the wait. This preview is on us while Rebel Dramas is in soft launch.'}
        </p>

        <ul className="relative mt-5 space-y-3">
          {PERKS.map((perk) => (
            <li key={perk} className="flex items-center gap-3 text-sm text-foreground">
              <span className="grid size-5 shrink-0 place-items-center rounded-full bg-gold/15 text-gold">
                <Check className="size-3" strokeWidth={3} aria-hidden="true" />
              </span>
              {perk}
            </li>
          ))}
        </ul>

        <button
          type="button"
          onClick={activate}
          className="relative mt-6 flex h-13 w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-gold to-[#ffd06a] py-3.5 text-[15px] font-bold text-gold-foreground transition active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
        >
          {active ? (
            <>
              Start watching
              <Sparkles className="size-4" aria-hidden="true" />
            </>
          ) : (
            <>
              <Crown className="size-4" aria-hidden="true" />
              Unlock VIP preview — free
            </>
          )}
        </button>
        <p className="relative mt-2.5 text-center text-[11px] leading-relaxed text-muted-foreground">
          No card required. No subscription. Just stories.
        </p>
      </div>
    </BottomSheet>
  )
}
