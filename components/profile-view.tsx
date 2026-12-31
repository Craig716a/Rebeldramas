'use client'

import {
  ArrowRight,
  Bell,
  BellOff,
  Bookmark,
  ChevronRight,
  CircleHelp,
  Clapperboard,
  Coins,
  Copy,
  Crown,
  FileText,
  Gift,
  Globe,
  Pencil,
  Settings,
  ShieldCheck,
  Sparkles,
  Star,
} from 'lucide-react'
import { SiteLink as Link } from '@/components/site-link'
import { useState } from 'react'
import { HelpSheet, LanguageSheet, SettingsSheet } from '@/components/profile-sheets'
import { useViewer } from '@/components/viewer-context'
import { copyToClipboard } from '@/lib/clipboard'
import { patchProfile } from '@/lib/viewer-helpers'
import { cn } from '@/lib/utils'

function MenuRow({
  icon,
  label,
  hint,
  onClick,
  href,
}: {
  icon: typeof Gift
  label: string
  hint?: string
  onClick?: () => void
  href?: string
}) {
  const Icon = icon
  const className =
    'flex w-full items-center gap-3 px-4 py-3.5 text-left transition hover:bg-white/[0.035] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring'
  const content = (
    <>
      <Icon className="size-[19px] shrink-0 text-muted-foreground" strokeWidth={1.8} aria-hidden="true" />
      <span className="flex-1 text-[14px] font-medium text-foreground">{label}</span>
      {hint && <span className="text-[12px] text-muted-foreground">{hint}</span>}
      <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
    </>
  )

  if (href) {
    return (
      <Link href={href} className={className}>
        {content}
      </Link>
    )
  }

  return (
    <button type="button" onClick={onClick} className={className}>
      {content}
    </button>
  )
}

function initialsFrom(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return 'R'
  const letters = parts.slice(0, 2).map((part) => Array.from(part)[0]?.toUpperCase() ?? '')
  return letters.join('') || 'R'
}

const VIP_PERKS = [
  { icon: Clapperboard, label: 'Every episode' },
  { icon: Sparkles, label: 'Early drops' },
  { icon: Crown, label: 'VIP badge' },
]

export function ProfileView() {
  const { state, runAction, notify, openVip, navigate } = useViewer()
  const { profile } = state
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(profile.displayName)
  const [saving, setSaving] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [languageOpen, setLanguageOpen] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)

  const savedCount = Object.values(state.preferences).filter((pref) => pref.saved).length
  const shortId = state.viewerId
    ? `${state.viewerId.slice(0, 4)}-${state.viewerId.slice(4, 8)}`.toUpperCase()
    : 'GUEST'

  function startEditing() {
    setDraft(profile.displayName)
    setEditing(true)
  }

  function cancelEditing() {
    setDraft(profile.displayName)
    setEditing(false)
  }

  async function saveNickname() {
    if (saving) return
    const name = draft.replace(/\s+/g, ' ').trim()
    if (name.length < 2 || name.length > 24) {
      notify('Nickname must be between 2 and 24 characters.', 'error')
      return
    }
    if (name === profile.displayName) {
      setEditing(false)
      return
    }
    setSaving(true)
    const ok = await runAction(
      { type: 'profile/rename', name },
      (current) => patchProfile(current, { displayName: name }),
    )
    setSaving(false)
    if (ok) {
      notify('Nickname updated', 'success')
      setEditing(false)
    }
  }

  async function copyId() {
    if (!state.viewerId) return
    const copied = await copyToClipboard(state.viewerId)
    notify(copied ? 'Profile ID copied' : 'Could not copy your ID', copied ? 'success' : 'error')
  }

  async function toggleAlerts() {
    const next = !profile.notifications
    const ok = await runAction(
      { type: 'settings/update', key: 'notifications', value: next },
      (current) => patchProfile(current, { notifications: next }),
    )
    if (ok) notify(next ? 'Story alerts turned on' : 'Story alerts muted', 'success')
  }

  return (
    <div className="flex h-full flex-col bg-background">
      <header className="flex shrink-0 items-center justify-between px-4 pt-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-primary">Your space</p>
          <h1 className="mt-1 font-display text-[34px] uppercase leading-none tracking-wide text-foreground">
            Profile
          </h1>
        </div>
        <button
          type="button"
          onClick={toggleAlerts}
          aria-label={profile.notifications ? 'Mute story alerts' : 'Turn on story alerts'}
          aria-pressed={profile.notifications}
          className={cn(
            'relative grid size-10 place-items-center rounded-full border transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            profile.notifications
              ? 'border-white/10 bg-surface text-foreground hover:bg-surface-raised'
              : 'border-white/[0.06] bg-surface text-muted-foreground hover:text-foreground',
          )}
        >
          {profile.notifications ? (
            <Bell className="size-[18px]" aria-hidden="true" />
          ) : (
            <BellOff className="size-[18px]" aria-hidden="true" />
          )}
          {profile.notifications && (
            <span className="absolute right-2.5 top-2.5 size-1.5 rounded-full bg-primary" aria-hidden="true" />
          )}
        </button>
      </header>

      <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto px-4 pb-8 pt-4">
        <section aria-label="Your profile" className="flex items-center gap-3.5">
          <button
            type="button"
            onClick={startEditing}
            aria-label="Edit your nickname"
            className="relative grid size-[72px] shrink-0 place-items-center rounded-full border border-white/10 bg-gradient-to-br from-surface-raised to-surface font-display text-[30px] leading-none text-foreground transition hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {initialsFrom(profile.displayName)}
            <span className="absolute -bottom-0.5 -right-0.5 grid size-6 place-items-center rounded-full border-2 border-background bg-primary text-primary-foreground">
              <Pencil className="size-2.5" aria-hidden="true" />
            </span>
          </button>

          <div className="min-w-0 flex-1">
            {editing ? (
              <div>
                <label
                  htmlFor="profile-nickname"
                  className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground"
                >
                  Nickname
                </label>
                <input
                  id="profile-nickname"
                  value={draft}
                  autoFocus
                  maxLength={24}
                  autoComplete="off"
                  onChange={(event) => setDraft(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Escape') {
                      event.preventDefault()
                      cancelEditing()
                      return
                    }
                    if (event.key === 'Enter') {
                      if (event.nativeEvent.isComposing || event.keyCode === 229) return
                      event.preventDefault()
                      void saveNickname()
                    }
                  }}
                  className="mt-1 h-10 w-full rounded-xl border border-primary/40 bg-surface px-3 text-[15px] font-semibold text-foreground outline-none transition focus:ring-2 focus:ring-primary/25"
                />
                <div className="mt-2 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void saveNickname()}
                    disabled={saving || draft.trim().length < 2}
                    className="h-9 rounded-lg bg-primary px-3.5 text-[12.5px] font-bold text-primary-foreground transition hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50"
                  >
                    {saving ? 'Saving…' : 'Save'}
                  </button>
                  <button
                    type="button"
                    onClick={cancelEditing}
                    className="h-9 rounded-lg border border-white/10 px-3.5 text-[12.5px] font-semibold text-muted-foreground transition hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    Cancel
                  </button>
                  <span className="ml-auto text-[10.5px] tabular-nums text-muted-foreground">
                    {draft.trim().length}/24
                  </span>
                </div>
              </div>
            ) : (
              <>
                <button
                  type="button"
                  onClick={startEditing}
                  className="inline-flex h-7 items-center gap-1.5 rounded-full bg-primary/15 px-3 text-[11px] font-semibold text-primary transition hover:bg-primary/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Pencil className="size-3" aria-hidden="true" />
                  Tap to edit nickname
                </button>
                <h2 className="mt-1.5 truncate text-[22px] font-bold leading-tight text-foreground">
                  {profile.displayName}
                </h2>
                <button
                  type="button"
                  onClick={copyId}
                  aria-label="Copy your profile ID"
                  className="mt-1 inline-flex items-center gap-1.5 rounded-lg text-[11.5px] font-medium tracking-wide text-muted-foreground transition hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="tabular-nums">ID: {shortId}</span>
                  <Copy className="size-3" aria-hidden="true" />
                </button>
              </>
            )}
          </div>
        </section>

        <section
          aria-label="Rebel Dramas VIP"
          className="relative mt-4 overflow-hidden rounded-3xl bg-gradient-to-br from-[#ffd988] via-gold to-[#f09a22] p-4 text-gold-foreground shadow-[0_18px_40px_-24px] shadow-gold/70"
        >
          <Crown
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-8 -right-5 size-40 -rotate-12 text-gold-foreground/[0.08]"
          />
          <div className="relative flex items-start gap-3">
            <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-gold-foreground text-gold">
              <Crown className="size-5 fill-current" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-gold-foreground/65">
                {profile.vip ? 'VIP preview active' : 'Rebel Dramas VIP'}
              </p>
              <h2 className="mt-0.5 text-balance text-[17px] font-bold leading-snug">
                {profile.vip
                  ? 'Every episode is unlocked for you'
                  : 'Enjoy all exclusive perks as a VIP'}
              </h2>
            </div>
          </div>

          <div className="relative mt-3 grid grid-cols-3 gap-2">
            {VIP_PERKS.map(({ icon: Icon, label }) => (
              <div
                key={label}
                className="flex flex-col items-center gap-1.5 rounded-xl bg-white/25 px-1 py-2.5 text-center backdrop-blur-sm"
              >
                <span className="grid size-7 place-items-center rounded-full bg-gold-foreground text-gold">
                  <Icon className="size-3.5" aria-hidden="true" />
                </span>
                <span className="text-[10.5px] font-semibold leading-tight">{label}</span>
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={profile.vip ? () => navigate('forYou') : openVip}
            className="relative mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-gold-foreground text-[13.5px] font-bold text-gold transition hover:bg-gold-foreground/90 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            {profile.vip ? 'Start watching' : 'Activate VIP'}
            <ArrowRight className="size-4" aria-hidden="true" />
          </button>
        </section>

        <section aria-label="Account overview" className="mt-3 grid grid-cols-3 gap-2.5">
          <button
            type="button"
            onClick={() => navigate('rewards')}
            aria-label={`Wallet, ${profile.coins} coins. Open rewards.`}
            className="flex flex-col items-start rounded-2xl border border-white/[0.07] bg-surface p-3.5 text-left transition hover:bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
              <Coins className="size-3.5 text-gold" aria-hidden="true" />
              Wallet
            </span>
            <span className="mt-2 font-display text-[26px] leading-none tabular-nums text-foreground">
              {profile.coins}
            </span>
          </button>
          <button
            type="button"
            onClick={() => navigate('rewards')}
            aria-label={`Points, ${profile.points} points. Open rewards.`}
            className="flex flex-col items-start rounded-2xl border border-white/[0.07] bg-surface p-3.5 text-left transition hover:bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
              <Star className="size-3.5 fill-primary text-primary" aria-hidden="true" />
              Points
            </span>
            <span className="mt-2 font-display text-[26px] leading-none tabular-nums text-foreground">
              {profile.points}
            </span>
          </button>
          <button
            type="button"
            onClick={() => navigate('myList')}
            aria-label={`My List, ${savedCount} saved. Open My List.`}
            className="flex flex-col items-start rounded-2xl border border-white/[0.07] bg-surface p-3.5 text-left transition hover:bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
              <Bookmark className="size-3.5 text-primary" aria-hidden="true" />
              My List
            </span>
            <span className="mt-2 font-display text-[26px] leading-none tabular-nums text-foreground">
              {savedCount}
            </span>
          </button>
        </section>

        <nav aria-label="Profile shortcuts" className="mt-4">
          <div className="divide-y divide-white/[0.06] overflow-hidden rounded-2xl border border-white/[0.07] bg-surface">
            <MenuRow icon={Gift} label="Earn Rewards" onClick={() => navigate('rewards')} />
            <MenuRow icon={Bookmark} label="My List" onClick={() => navigate('myList')} />
            <MenuRow icon={Clapperboard} label="For You" onClick={() => navigate('forYou')} />
          </div>

          <div className="mt-3 divide-y divide-white/[0.06] overflow-hidden rounded-2xl border border-white/[0.07] bg-surface">
            <MenuRow icon={Settings} label="Settings" onClick={() => setSettingsOpen(true)} />
            <MenuRow
              icon={Globe}
              label="Language"
              hint={profile.language}
              onClick={() => setLanguageOpen(true)}
            />
            <MenuRow icon={CircleHelp} label="Help & Feedback" onClick={() => setHelpOpen(true)} />
          </div>

          <div className="mt-3 divide-y divide-white/[0.06] overflow-hidden rounded-2xl border border-white/[0.07] bg-surface">
            <MenuRow icon={FileText} label="Terms of Service" href="/terms" />
            <MenuRow icon={ShieldCheck} label="Privacy Policy" href="/privacy" />
          </div>
        </nav>
      </div>

      <SettingsSheet open={settingsOpen} onClose={() => setSettingsOpen(false)} />
      <LanguageSheet open={languageOpen} onClose={() => setLanguageOpen(false)} />
      <HelpSheet open={helpOpen} onClose={() => setHelpOpen(false)} />
    </div>
  )
}
