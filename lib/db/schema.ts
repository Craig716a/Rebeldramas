import {
  boolean,
  doublePrecision,
  index,
  integer,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core'

export const dramas = pgTable(
  'dramas',
  {
    id: text('id').primaryKey(),
    sourceId: integer('source_id').notNull(),
    title: text('title').notNull(),
    poster: text('poster').notNull(),
    episodeCount: integer('episode_count').notNull(),
    synopsis: text('synopsis'),
    featuredRank: integer('featured_rank').notNull(),
    releaseDate: timestamp('release_date', { withTimezone: true }),
    syncedAt: timestamp('synced_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('dramas_source_id_idx').on(table.sourceId),
    index('dramas_featured_rank_idx').on(table.featuredRank),
    index('dramas_episode_count_idx').on(table.episodeCount),
  ],
)

export const tropes = pgTable('tropes', {
  slug: text('slug').primaryKey(),
  name: text('name').notNull(),
  dramaCount: integer('drama_count').notNull().default(0),
  featuredRank: integer('featured_rank').notNull().default(0),
})

export const dramaTropes = pgTable(
  'drama_tropes',
  {
    tropeSlug: text('trope_slug').notNull(),
    dramaId: text('drama_id').notNull(),
    position: integer('position').notNull().default(0),
  },
  (table) => [
    primaryKey({ columns: [table.tropeSlug, table.dramaId] }),
    index('drama_tropes_drama_idx').on(table.dramaId),
  ],
)

export const dramaEpisodes = pgTable(
  'drama_episodes',
  {
    dramaId: text('drama_id').notNull(),
    number: integer('number').notNull(),
    host: text('host').notNull(),
    url: text('url').notNull(),
    fetchedAt: timestamp('fetched_at', { withTimezone: true }).notNull().defaultNow(),
    playMode: text('play_mode'),
    playUrl: text('play_url'),
    checkedAt: timestamp('checked_at', { withTimezone: true }),
  },
  (table) => [primaryKey({ columns: [table.dramaId, table.number] })],
)

export const viewers = pgTable('viewers', {
  id: text('id').primaryKey(),
  displayName: text('display_name').notNull().default('Guest Viewer'),
  coins: integer('coins').notNull().default(120),
  points: integer('points').notNull().default(0),
  streak: integer('streak').notNull().default(1),
  bonusClaims: integer('bonus_claims').notNull().default(0),
  adClaims: integer('ad_claims').notNull().default(0),
  loginClaimed: boolean('login_claimed').notNull().default(false),
  autoplay: boolean('autoplay').notNull().default(true),
  subtitles: boolean('subtitles').notNull().default(true),
  soundOn: boolean('sound_on').notNull().default(true),
  notifications: boolean('notifications').notNull().default(true),
  vip: boolean('vip').notNull().default(false),
  language: text('language').notNull().default('English'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

export const viewerDramas = pgTable(
  'viewer_dramas',
  {
    viewerId: text('viewer_id').notNull(),
    dramaId: text('drama_id').notNull(),
    liked: boolean('liked').notNull().default(false),
    saved: boolean('saved').notNull().default(false),
    following: boolean('following').notNull().default(false),
    progressEpisode: integer('progress_episode').notNull().default(0),
    progressSeconds: doublePrecision('progress_seconds').notNull().default(0),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.viewerId, table.dramaId] })],
)

export const rewardEvents = pgTable('reward_events', {
  id: serial('id').primaryKey(),
  viewerId: text('viewer_id').notNull(),
  kind: text('kind').notNull(),
  amount: integer('amount').notNull(),
  note: text('note').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

export const catalogSyncState = pgTable('catalog_sync_state', {
  id: integer('id').primaryKey(),
  lastCheckedAt: timestamp('last_checked_at', { withTimezone: true }),
  lastNewAt: timestamp('last_new_at', { withTimezone: true }),
  lastError: text('last_error'),
})
