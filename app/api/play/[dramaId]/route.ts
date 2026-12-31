import { NextResponse } from 'next/server'
import { DRAMA_ID_PATTERN } from '@/lib/dramas'
import { getPlaybackPlan } from '@/lib/playback'

export const dynamic = 'force-dynamic'

export async function GET(_request: Request, { params }: { params: Promise<{ dramaId: string }> }) {
  const { dramaId } = await params
  if (!DRAMA_ID_PATTERN.test(dramaId)) {
    return NextResponse.json({ error: 'Invalid drama.' }, { status: 400 })
  }

  try {
    const plan = await getPlaybackPlan(dramaId)
    if (!plan) return NextResponse.json({ error: 'That drama could not be found.' }, { status: 404 })
    return NextResponse.json(plan, { headers: { 'Cache-Control': 'private, max-age=600' } })
  } catch (error) {
    console.error('[v0] Playback plan request failed:', dramaId, error)
    return NextResponse.json({ error: 'Playback plan unavailable.' }, { status: 500 })
  }
}
