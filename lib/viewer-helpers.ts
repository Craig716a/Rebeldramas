import {
  EMPTY_PREFERENCE,
  type DramaPreference,
  type ViewerProfile,
  type ViewerState,
} from '@/lib/types'

export function patchProfile(state: ViewerState, patch: Partial<ViewerProfile>): ViewerState {
  return { ...state, profile: { ...state.profile, ...patch } }
}

export function preferenceOf(state: ViewerState, dramaId: string): DramaPreference {
  return state.preferences[dramaId] ?? EMPTY_PREFERENCE
}

export function patchPreference(
  state: ViewerState,
  dramaId: string,
  patch: Partial<DramaPreference>,
): ViewerState {
  const current = state.preferences[dramaId] ?? EMPTY_PREFERENCE
  return {
    ...state,
    preferences: {
      ...state.preferences,
      [dramaId]: { ...current, ...patch, updatedAt: new Date().toISOString() },
    },
  }
}

export function nextEpisode(pref: DramaPreference, episodeCount: number): number {
  if (pref.progressEpisode <= 0) return 1
  return Math.min(pref.progressEpisode, episodeCount)
}
