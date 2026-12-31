'use client'

import useSWR from 'swr'
import type { PlaybackPlan } from '@/lib/playback-types'

// Plans already fetched in this tab are reused so opening the same drama again
// (or its cover preview) never asks the Worker for the same data twice.
const planCache = new Map<string, PlaybackPlan>()

export function getCachedPlaybackPlan(dramaId: string): PlaybackPlan | null {
  return planCache.get(dramaId) ?? null
}

async function loadPlaybackPlan(dramaId: string): Promise<PlaybackPlan> {
  const response = await fetch(`/api/play/${dramaId}`)
  if (!response.ok) throw new Error('Playback plan unavailable')
  const plan = (await response.json()) as PlaybackPlan
  planCache.set(dramaId, plan)
  return plan
}

export function usePlaybackPlan(dramaId: string, initial?: PlaybackPlan | null) {
  const fallback = initial ?? getCachedPlaybackPlan(dramaId) ?? undefined
  return useSWR<PlaybackPlan>(`/api/play/${dramaId}`, () => loadPlaybackPlan(dramaId), {
    fallbackData: fallback,
    revalidateOnMount: !fallback,
    revalidateIfStale: false,
    revalidateOnFocus: false,
    revalidateOnReconnect: false,
    shouldRetryOnError: false,
  })
}
