export type PlaybackMode = 'direct' | 'embed'

export type PlaybackEpisode = {
  number: number
  mode: PlaybackMode
  url: string | null
}

export type PlaybackPlan = {
  dramaId: string
  episodes: PlaybackEpisode[]
}
