'use client'

import { cn } from '@/lib/utils'

type ToggleProps = {
  checked: boolean
  onChange: (value: boolean) => void
  label: string
}

export function Toggle({ checked, onChange, label }: ToggleProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative h-7 w-12 shrink-0 rounded-full border transition-colors duration-200',
        checked ? 'border-primary/60 bg-primary' : 'border-white/10 bg-surface-raised',
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'absolute top-0.5 block size-6 rounded-full bg-white shadow-sm transition-transform duration-200',
          checked ? 'translate-x-[22px]' : 'translate-x-0.5',
        )}
      />
    </button>
  )
}
