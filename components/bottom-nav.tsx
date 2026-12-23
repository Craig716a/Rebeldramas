'use client'

import { Clapperboard, Coins, Compass, House, UserRound } from 'lucide-react'
import { cn } from '@/lib/utils'

export type Tab = 'home' | 'forYou' | 'rewards' | 'myList' | 'profile'

const TABS: Array<{ id: Tab; label: string; icon: typeof House }> = [
  { id: 'home', label: 'Home', icon: House },
  { id: 'forYou', label: 'For You', icon: Clapperboard },
  { id: 'rewards', label: 'Rewards', icon: Coins },
  { id: 'myList', label: 'My List', icon: Compass },
  { id: 'profile', label: 'Profile', icon: UserRound },
]

type BottomNavProps = {
  tab: Tab
  onChange: (tab: Tab) => void
}

export function BottomNav({ tab, onChange }: BottomNavProps) {
  return (
    <nav
      aria-label="Main navigation"
      className="relative z-40 shrink-0 border-t border-white/[0.07] bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl"
    >
      <ul className="grid h-[62px] grid-cols-5">
        {TABS.map(({ id, label, icon: Icon }) => {
          const active = tab === id
          return (
            <li key={id}>
              <button
                type="button"
                onClick={() => onChange(id)}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'group flex h-full w-full flex-col items-center justify-center gap-1 transition-colors',
                  active ? 'text-primary' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                <span className="relative">
                  <Icon
                    size={22}
                    strokeWidth={active ? 2.4 : 1.8}
                    fill={active && id === 'home' ? 'currentColor' : 'none'}
                    aria-hidden="true"
                  />
                  {active && (
                    <span className="absolute -bottom-[7px] left-1/2 h-1 w-1 -translate-x-1/2 rounded-full bg-primary" />
                  )}
                </span>
                <span className={cn('text-[10px] leading-none', active ? 'font-semibold' : 'font-medium')}>
                  {label}
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
