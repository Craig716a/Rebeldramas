import { cookies } from 'next/headers'
import { AppShell } from '@/components/app-shell'
import { getViewerState, isViewerId, VIEWER_COOKIE } from '@/lib/state'
import type { ViewerState } from '@/lib/types'

export const dynamic = 'force-dynamic'

export default async function Page() {
  let initialState: ViewerState | null = null

  try {
    const jar = await cookies()
    const viewerId = jar.get(VIEWER_COOKIE)?.value
    if (isViewerId(viewerId)) {
      initialState = await getViewerState(viewerId)
    }
  } catch (error) {
    console.error('[v0] Could not preload viewer state:', error)
  }

  return <AppShell initialState={initialState} />
}
