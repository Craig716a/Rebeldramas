export type DramaPreference = {
  liked: boolean
  saved: boolean
  following: boolean
  progressEpisode: number
  progressSeconds: number
  updatedAt: string | null
}

export const EMPTY_PREFERENCE: DramaPreference = {
  liked: false,
  saved: false,
  following: false,
  progressEpisode: 0,
  progressSeconds: 0,
  updatedAt: null,
}

export type RewardEvent = {
  id: number
  kind: string
  amount: number
  note: string
  createdAt: string
}

export type ViewerProfile = {
  displayName: string
  coins: number
  points: number
  streak: number
  bonusClaims: number
  adClaims: number
  loginClaimed: boolean
  autoplay: boolean
  subtitles: boolean
  soundOn: boolean
  notifications: boolean
  vip: boolean
  adFree: boolean
  language: string
}

export type ViewerState = {
  viewerId: string
  profile: ViewerProfile
  preferences: Record<string, DramaPreference>
  rewards: RewardEvent[]
}

export type ViewerAction =
  | { type: 'profile/rename'; name: string }
  | { type: 'drama/like'; dramaId: string; value: boolean }
  | { type: 'drama/save'; dramaId: string; value: boolean }
  | { type: 'drama/follow'; dramaId: string; value: boolean }
  | { type: 'drama/remove'; dramaId: string }
  | { type: 'drama/progress'; dramaId: string; episode: number; seconds: number }
  | { type: 'rewards/bonus' }
  | { type: 'rewards/ad' }
  | { type: 'rewards/login' }
  | { type: 'vip/activate' }
  | {
      type: 'settings/update'
      key: 'autoplay' | 'subtitles' | 'soundOn' | 'notifications'
      value: boolean
    }
  | { type: 'settings/language'; language: string }

export const DEFAULT_PROFILE: ViewerProfile = {
  displayName: 'Guest Viewer',
  coins: 120,
  points: 0,
  streak: 1,
  bonusClaims: 0,
  adClaims: 0,
  loginClaimed: false,
  autoplay: true,
  subtitles: true,
  soundOn: true,
  notifications: true,
  vip: false,
  adFree: false,
  language: 'English',
}

export const GUEST_STATE: ViewerState = {
  viewerId: '',
  profile: DEFAULT_PROFILE,
  preferences: {},
  rewards: [],
}
