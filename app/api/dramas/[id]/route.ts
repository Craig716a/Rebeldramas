import { NextResponse } from 'next/server'
import { getDramaDetail } from '@/lib/catalog'
import { DRAMA_ID_PATTERN } from '@/lib/dramas'

export const dynamic = 'force-dynamic'

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!DRAMA_ID_PATTERN.test(id)) {
    return NextResponse.json({ error: 'That drama could not be found.' }, { status: 400 })
  }

  try {
    const drama = await getDramaDetail(id)
    if (!drama) {
      return NextResponse.json({ error: 'That drama could not be found.' }, { status: 404 })
    }
    return NextResponse.json({ drama }, { headers: { 'Cache-Control': 'private, max-age=120' } })
  } catch (error) {
    console.error('[v0] Drama detail request failed:', id, error)
    return NextResponse.json({ error: 'Could not load that drama.' }, { status: 500 })
  }
}
