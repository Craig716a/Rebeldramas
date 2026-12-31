export type Badge = 'New'

export type Drama = {
  id: string
  title: string
  poster: string
  episodeCount: number
  badge?: Badge
  primaryTrope?: string
  synopsis?: string | null
  tropes?: string[]
  releaseDate?: string | null
  previewUrl?: string | null
}

export const DRAMA_ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,119}$/

export const MAX_PROGRESS_SECONDS = 900

export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00'
  const mins = Math.floor(seconds / 60)
  const secs = Math.floor(seconds % 60)
  return `${mins}:${secs.toString().padStart(2, '0')}`
}
