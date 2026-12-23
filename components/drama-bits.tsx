import Image from 'next/image'
import { Play } from 'lucide-react'
import type { Badge, Drama } from '@/lib/dramas'
import { cn } from '@/lib/utils'

export function badgeClasses(badge: Badge): string {
  if (badge === 'New') return 'bg-gold text-gold-foreground'
  return 'bg-foreground text-background'
}

export function BadgeTag({ badge, className }: { badge: Badge; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-md px-2 py-1 text-[10px] font-bold uppercase tracking-wider shadow-lg',
        badgeClasses(badge),
        className,
      )}
    >
      {badge}
    </span>
  )
}

type PosterProps = {
  drama: Drama
  priority?: boolean
  sizes?: string
  decorative?: boolean
  className?: string
}

export function PosterImage({ drama, priority, sizes, decorative, className }: PosterProps) {
  return (
    <Image
      src={drama.poster}
      alt={decorative ? '' : `${drama.title} poster`}
      fill
      priority={priority}
      sizes={sizes ?? '(max-width: 430px) 50vw, 215px'}
      className={cn('object-cover', className)}
    />
  )
}

export function EpisodesPill({
  episodes,
  className,
}: {
  episodes: number
  className?: string
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-md bg-black/55 px-1.5 py-1 text-[10px] font-semibold leading-none text-white backdrop-blur-sm',
        className,
      )}
    >
      <Play className="size-2.5 fill-current" aria-hidden="true" />
      {episodes} eps
    </span>
  )
}

export function EpisodeProgress({
  current,
  total,
  className,
}: {
  current: number
  total: number
  className?: string
}) {
  const percent = Math.min(100, Math.max(0, (current / total) * 100))
  return (
    <div className={cn('flex items-center gap-2', className)}>
      <div className="h-1 flex-1 overflow-hidden rounded-full bg-white/10">
        <div className="h-full rounded-full bg-primary transition-[width] duration-500" style={{ width: `${percent}%` }} />
      </div>
      <span className="text-[11px] font-medium tabular-nums text-muted-foreground">
        {current}/{total}
      </span>
    </div>
  )
}
