'use client'

import { Check, ChevronDown, X } from 'lucide-react'
import { BottomSheet } from '@/components/ui/sheet'
import { Toggle } from '@/components/ui/toggle'
import { useViewer } from '@/components/viewer-context'
import { patchProfile } from '@/lib/viewer-helpers'

type SheetControlProps = {
  open: boolean
  onClose: () => void
}

function SheetHeader({
  eyebrow,
  title,
  onClose,
}: {
  eyebrow: string
  title: string
  onClose: () => void
}) {
  return (
    <div className="flex shrink-0 items-start justify-between gap-3 px-5 pb-3 pt-2">
      <div className="min-w-0">
        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-primary">{eyebrow}</p>
        <h2 className="mt-1 font-display text-[28px] uppercase leading-none tracking-wide text-foreground">
          {title}
        </h2>
      </div>
      <button
        type="button"
        onClick={onClose}
        aria-label={`Close ${title}`}
        className="grid size-9 shrink-0 place-items-center rounded-full border border-white/10 bg-white/5 text-muted-foreground transition hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <X className="size-4" aria-hidden="true" />
      </button>
    </div>
  )
}

type ToggleKey = 'subtitles' | 'soundOn' | 'notifications'

const SETTING_ROWS: Array<{ key: ToggleKey; title: string; body: string }> = [
  {
    key: 'subtitles',
    title: 'Subtitles',
    body: 'Show story captions while episodes play.',
  },
  {
    key: 'soundOn',
    title: 'Start with sound',
    body: 'Open new episodes with sound turned on.',
  },
  {
    key: 'notifications',
    title: 'Story alerts',
    body: 'In-app alerts about new episodes and drops.',
  },
]

export function SettingsSheet({ open, onClose }: SheetControlProps) {
  const { state, runAction } = useViewer()
  const { profile } = state

  function update(key: ToggleKey, value: boolean) {
    const patch =
      key === 'subtitles'
        ? { subtitles: value }
        : key === 'soundOn'
          ? { soundOn: value }
          : { notifications: value }
    void runAction(
      { type: 'settings/update', key, value },
      (current) => patchProfile(current, patch),
    )
  }

  return (
    <BottomSheet open={open} onClose={onClose} label="Settings">
      <SheetHeader eyebrow="Your preferences" title="Settings" onClose={onClose} />
      <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto px-5 pb-3">
        <ul className="divide-y divide-white/[0.06] overflow-hidden rounded-2xl border border-white/[0.07] bg-surface-raised/45">
          {SETTING_ROWS.map((row) => (
            <li key={row.key} className="flex items-center gap-4 px-4 py-3.5">
              <div className="min-w-0 flex-1">
                <p className="text-[13.5px] font-semibold text-foreground">{row.title}</p>
                <p className="mt-0.5 text-[12px] leading-snug text-muted-foreground">{row.body}</p>
              </div>
              <Toggle
                checked={profile[row.key]}
                onChange={(value) => update(row.key, value)}
                label={`${row.title}: ${profile[row.key] ? 'on' : 'off'}`}
              />
            </li>
          ))}
        </ul>
        <p className="mt-3 px-1 text-[11.5px] leading-relaxed text-muted-foreground">
          Playback changes apply the next time you open an episode. Subtitles can also be toggled while
          watching.
        </p>
      </div>
    </BottomSheet>
  )
}

const LANGUAGES = [
  { value: 'English', label: 'English', available: true },
  { value: 'Español', label: 'Español', available: false },
  { value: '中文', label: 'Chinese (Simplified)', available: false },
  { value: 'Português', label: 'Português', available: false },
  { value: 'Français', label: 'Français', available: false },
]

export function LanguageSheet({ open, onClose }: SheetControlProps) {
  const { state, runAction, notify } = useViewer()

  async function choose(language: string) {
    if (language === state.profile.language) {
      onClose()
      return
    }
    const ok = await runAction(
      { type: 'settings/language', language },
      (current) => patchProfile(current, { language }),
    )
    if (ok) {
      notify(`Language set to ${language}`, 'success')
      onClose()
    }
  }

  return (
    <BottomSheet open={open} onClose={onClose} label="Language">
      <SheetHeader eyebrow="App language" title="Language" onClose={onClose} />
      <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto px-5 pb-3">
        <ul className="divide-y divide-white/[0.06] overflow-hidden rounded-2xl border border-white/[0.07] bg-surface-raised/45">
          {LANGUAGES.map((option) => {
            const active = option.value === state.profile.language
            return (
              <li key={option.value}>
                <button
                  type="button"
                  onClick={() => choose(option.value)}
                  disabled={!option.available}
                  aria-pressed={active}
                  className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition hover:bg-white/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-55"
                >
                  <span className="flex-1 text-[14px] font-medium text-foreground">{option.label}</span>
                  {active ? (
                    <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-primary">
                      <Check className="size-4" aria-hidden="true" />
                      Current
                    </span>
                  ) : !option.available ? (
                    <span className="rounded-full border border-white/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                      Soon
                    </span>
                  ) : null}
                </button>
              </li>
            )
          })}
        </ul>
        <p className="mt-3 px-1 text-[11.5px] leading-relaxed text-muted-foreground">
          English is the only subtitle language available in preview. More languages are on the way.
        </p>
      </div>
    </BottomSheet>
  )
}

const FAQS = [
  {
    question: 'What is included with the VIP preview?',
    answer:
      'VIP unlocks every episode of every story, with no card or subscription. Turn it on once and it stays active on this device.',
  },
  {
    question: 'Why are later episodes locked?',
    answer:
      'Episode 1 of every story is free. Episodes 2 and beyond open when VIP is active — which is a free preview while Reelora is in soft launch.',
  },
  {
    question: 'How does the episode player work?',
    answer:
      'Tap Watch now on For You to open the episode list. In the player, swipe or scroll down for the next episode, swipe up for the previous one, and use the seek bar to move within an episode.',
  },
  {
    question: 'How do coins and points work?',
    answer:
      'Claim the daily bonus, login reward, and rewarded ads in Rewards to grow your balance. Coins and points are saved to your viewing profile.',
  },
  {
    question: 'Where do the stories come from?',
    answer:
      'Every story, poster, and episode clip in Reelora is original content made for this app. Each episode is a short, locally hosted preview.',
  },
]

export function HelpSheet({ open, onClose }: SheetControlProps) {
  return (
    <BottomSheet open={open} onClose={onClose} label="Help and feedback">
      <SheetHeader eyebrow="Need a hand?" title="Help" onClose={onClose} />
      <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto px-5 pb-4">
        <div className="space-y-2">
          {FAQS.map((item) => (
            <details
              key={item.question}
              className="group rounded-2xl border border-white/[0.07] bg-surface-raised/45 px-4 py-3 open:bg-surface-raised/70"
            >
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-[13px] font-semibold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
                {item.question}
                <ChevronDown
                  className="size-4 shrink-0 text-muted-foreground transition group-open:rotate-180"
                  aria-hidden="true"
                />
              </summary>
              <p className="mt-2 text-[12.5px] leading-relaxed text-muted-foreground">{item.answer}</p>
            </details>
          ))}
        </div>
        <p className="mt-4 text-center text-[11.5px] leading-relaxed text-muted-foreground">
          Reelora is a microdrama preview experience. New stories and features are added regularly.
        </p>
      </div>
    </BottomSheet>
  )
}
