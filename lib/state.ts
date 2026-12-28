import { and, desc, eq } from 'drizzle-orm'
import { db } from './db'
import { dramas, rewardEvents, viewerDramas, viewers } from './db/schema'
import { DRAMA_ID_PATTERN, MAX_PROGRESS_SECONDS } from './dramas'
import type { DramaPreference, ViewerAction, ViewerState } from './types'
import { isComplimentaryVip } from './vip'

export const VIEWER_COOKIE = 'reelora_vid'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const LANGUAGES = new Set(['English', 'Español', '中文', 'Português', 'Français'])
const SETTING_KEYS = new Set(['autoplay', 'subtitles', 'soundOn', 'notifications'])

export class ActionError extends Error {}

export function isViewerId(value: string | undefined | null): value is string {
  return typeof value === 'string' && UUID_PATTERN.test(value)
}

type ViewerRow = typeof viewers.$inferSelect
type PreferenceRow = typeof viewerDramas.$inferSelect
type RewardRow = typeof rewardEvents.$inferSelect

function toState(
  viewer: ViewerRow,
  preferences: PreferenceRow[],
  rewards: RewardRow[],
): ViewerState {
  const preferenceMap: Record<string, DramaPreference> = {}
  for (const row of preferences) {
    if (!DRAMA_ID_PATTERN.test(row.dramaId)) continue
    preferenceMap[row.dramaId] = {
      liked: row.liked,
      saved: row.saved,
      following: row.following,
      progressEpisode: row.progressEpisode,
      progressSeconds: row.progressSeconds,
      updatedAt: row.updatedAt.toISOString(),
    }
  }

  return {
    viewerId: viewer.id,
    profile: {
      displayName: viewer.displayName,
      coins: viewer.coins,
      points: viewer.points,
      streak: viewer.streak,
      bonusClaims: viewer.bonusClaims,
      adClaims: viewer.adClaims,
      loginClaimed: viewer.loginClaimed,
      autoplay: viewer.autoplay,
      subtitles: viewer.subtitles,
      soundOn: viewer.soundOn,
      notifications: viewer.notifications,
      vip: viewer.vip || isComplimentaryVip(viewer.id),
      language: viewer.language,
    },
    preferences: preferenceMap,
    rewards: rewards.map((row) => ({
      id: row.id,
      kind: row.kind,
      amount: row.amount,
      note: row.note,
      createdAt: row.createdAt.toISOString(),
    })),
  }
}

export async function ensureViewer(viewerId: string): Promise<void> {
  await db.insert(viewers).values({ id: viewerId }).onConflictDoNothing()
}

export async function getViewerState(viewerId: string): Promise<ViewerState | null> {
  const [viewer] = await db.select().from(viewers).where(eq(viewers.id, viewerId)).limit(1)
  if (!viewer) return null

  const [preferences, rewards] = await Promise.all([
    db.select().from(viewerDramas).where(eq(viewerDramas.viewerId, viewerId)),
    db
      .select()
      .from(rewardEvents)
      .where(eq(rewardEvents.viewerId, viewerId))
      .orderBy(desc(rewardEvents.createdAt), desc(rewardEvents.id))
      .limit(40),
  ])

  return toState(viewer, preferences, rewards)
}

export async function isViewerAdFree(viewerId: string): Promise<boolean> {
  if (isComplimentaryVip(viewerId)) return true
  const [viewer] = await db
    .select({ vip: viewers.vip })
    .from(viewers)
    .where(eq(viewers.id, viewerId))
    .limit(1)
  return viewer?.vip === true
}

async function requireDrama(value: unknown) {
  if (typeof value !== 'string' || !DRAMA_ID_PATTERN.test(value)) {
    throw new ActionError('That drama could not be found.')
  }
  const [drama] = await db
    .select({ id: dramas.id, episodeCount: dramas.episodeCount })
    .from(dramas)
    .where(eq(dramas.id, value))
    .limit(1)
  if (!drama) throw new ActionError('That drama could not be found.')
  return drama
}

async function setFlag(
  viewerId: string,
  action: { type: 'drama/like' | 'drama/save' | 'drama/follow'; dramaId: string; value: boolean },
) {
  const { id: dramaId } = await requireDrama(action.dramaId)
  const value = typeof action.value === 'boolean' ? action.value : true
  const flag =
    action.type === 'drama/like' ? 'liked' : action.type === 'drama/save' ? 'saved' : 'following'

  const [current] = await db
    .select()
    .from(viewerDramas)
    .where(and(eq(viewerDramas.viewerId, viewerId), eq(viewerDramas.dramaId, dramaId)))
    .limit(1)

  const now = new Date()
  if (!current) {
    if (!value) return
    await db.insert(viewerDramas).values({ viewerId, dramaId, [flag]: true, updatedAt: now })
    return
  }

  const update: Partial<typeof viewerDramas.$inferInsert> = { updatedAt: now }
  update[flag] = value

  if (
    !update.liked &&
    !update.saved &&
    !update.following &&
    current.liked === false &&
    current.saved === false &&
    current.following === false &&
    current.progressEpisode === 0
  ) {
    await db
      .delete(viewerDramas)
      .where(and(eq(viewerDramas.viewerId, viewerId), eq(viewerDramas.dramaId, dramaId)))
    return
  }

  await db
    .update(viewerDramas)
    .set(update)
    .where(and(eq(viewerDramas.viewerId, viewerId), eq(viewerDramas.dramaId, dramaId)))
}

async function updateProgress(
  viewerId: string,
  action: { type: 'drama/progress'; dramaId: string; episode: number; seconds: number },
) {
  const drama = await requireDrama(action.dramaId)
  const dramaId = drama.id

  const episode = Number(action.episode)
  const seconds = Number(action.seconds)
  if (!Number.isInteger(episode) || episode < 1 || episode > drama.episodeCount) {
    throw new ActionError('Invalid episode.')
  }
  if (!Number.isFinite(seconds) || seconds < 0 || seconds > MAX_PROGRESS_SECONDS) {
    throw new ActionError('Invalid playback position.')
  }

  const now = new Date()
  await db
    .insert(viewerDramas)
    .values({
      viewerId,
      dramaId,
      progressEpisode: episode,
      progressSeconds: Math.round(seconds * 10) / 10,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: [viewerDramas.viewerId, viewerDramas.dramaId],
      set: {
        progressEpisode: episode,
        progressSeconds: Math.round(seconds * 10) / 10,
        updatedAt: now,
      },
    })
}

async function removeDrama(viewerId: string, action: { type: 'drama/remove'; dramaId: string }) {
  const { id: dramaId } = await requireDrama(action.dramaId)
  await db
    .update(viewerDramas)
    .set({ liked: false, saved: false, following: false, updatedAt: new Date() })
    .where(and(eq(viewerDramas.viewerId, viewerId), eq(viewerDramas.dramaId, dramaId)))

  await db
    .delete(viewerDramas)
    .where(
      and(
        eq(viewerDramas.viewerId, viewerId),
        eq(viewerDramas.dramaId, dramaId),
        eq(viewerDramas.progressEpisode, 0),
        eq(viewerDramas.liked, false),
        eq(viewerDramas.saved, false),
        eq(viewerDramas.following, false),
      ),
    )
}

async function renameViewer(viewerId: string, name: unknown) {
  if (typeof name !== 'string') throw new ActionError('Enter a nickname.')
  const cleaned = name.replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim()
  if (cleaned.length < 2 || cleaned.length > 24) {
    throw new ActionError('Nickname must be between 2 and 24 characters.')
  }
  await db
    .update(viewers)
    .set({ displayName: cleaned, updatedAt: new Date() })
    .where(eq(viewers.id, viewerId))
}

async function updateSetting(viewerId: string, key: unknown, value: unknown) {
  if (typeof key !== 'string' || !SETTING_KEYS.has(key) || typeof value !== 'boolean') {
    throw new ActionError('Invalid setting.')
  }
  const update: Partial<typeof viewers.$inferInsert> = { updatedAt: new Date() }
  update[key as 'autoplay' | 'subtitles' | 'soundOn' | 'notifications'] = value
  await db.update(viewers).set(update).where(eq(viewers.id, viewerId))
}

async function updateLanguage(viewerId: string, language: unknown) {
  if (typeof language !== 'string' || !LANGUAGES.has(language)) {
    throw new ActionError('That language is not available yet.')
  }
  await db
    .update(viewers)
    .set({ language, updatedAt: new Date() })
    .where(eq(viewers.id, viewerId))
}

async function activateVip(viewerId: string) {
  await db.update(viewers).set({ vip: true, updatedAt: new Date() }).where(eq(viewers.id, viewerId))
}

type RewardKind = 'bonus' | 'ad' | 'login'

async function claimReward(viewerId: string, kind: RewardKind) {
  await db.transaction(async (tx) => {
    const [viewer] = await tx
      .select()
      .from(viewers)
      .where(eq(viewers.id, viewerId))
      .limit(1)
      .for('update')

    if (!viewer) throw new ActionError('Your session could not be found. Refresh and try again.')

    const now = new Date()
    let coins = 0
    let points = 0
    let eventKind = ''
    let note = ''
    const update: Partial<typeof viewers.$inferInsert> = { updatedAt: now }

    if (kind === 'bonus') {
      if (viewer.bonusClaims >= 10) {
        throw new ActionError('You have reached today’s bonus limit. Come back tomorrow.')
      }
      coins = 10
      points = 5
      eventKind = 'Bonus video'
      note = `Bonus ${viewer.bonusClaims + 1} of 10`
      update.bonusClaims = viewer.bonusClaims + 1
    } else if (kind === 'ad') {
      if (viewer.adClaims >= 20) {
        throw new ActionError('You have watched all 20 rewarded ads for today.')
      }
      coins = 10
      points = 15
      eventKind = 'Watch Ads'
      note = `Ad ${viewer.adClaims + 1} of 20`
      update.adClaims = viewer.adClaims + 1
    } else {
      if (viewer.loginClaimed) {
        throw new ActionError('Your login reward is already claimed for today.')
      }
      coins = 80
      points = 50
      eventKind = 'Login Reward'
      note = 'Daily sign-in bonus'
      update.loginClaimed = true
    }

    update.coins = viewer.coins + coins
    update.points = viewer.points + points

    await tx.update(viewers).set(update).where(eq(viewers.id, viewerId))
    await tx.insert(rewardEvents).values({ viewerId, kind: eventKind, amount: coins, note })
  })
}

export async function applyViewerAction(viewerId: string, rawAction: unknown): Promise<ViewerState> {
  if (!rawAction || typeof rawAction !== 'object') {
    throw new ActionError('Invalid request.')
  }
  const action = rawAction as ViewerAction
  await ensureViewer(viewerId)

  switch (action.type) {
    case 'profile/rename':
      await renameViewer(viewerId, action.name)
      break
    case 'drama/like':
    case 'drama/save':
    case 'drama/follow':
      await setFlag(viewerId, action)
      break
    case 'drama/progress':
      await updateProgress(viewerId, action)
      break
    case 'drama/remove':
      await removeDrama(viewerId, action)
      break
    case 'rewards/bonus':
      await claimReward(viewerId, 'bonus')
      break
    case 'rewards/ad':
      await claimReward(viewerId, 'ad')
      break
    case 'rewards/login':
      await claimReward(viewerId, 'login')
      break
    case 'vip/activate':
      await activateVip(viewerId)
      break
    case 'settings/update':
      await updateSetting(viewerId, action.key, action.value)
      break
    case 'settings/language':
      await updateLanguage(viewerId, action.language)
      break
    default:
      throw new ActionError('Unsupported action.')
  }

  const state = await getViewerState(viewerId)
  if (!state) throw new ActionError('Your session could not be found. Refresh and try again.')
  return state
}
