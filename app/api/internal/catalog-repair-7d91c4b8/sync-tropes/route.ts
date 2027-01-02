import { NextResponse, type NextRequest } from 'next/server'
import { syncDramaBeeTropeCatalog } from '@/lib/catalog-sync'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

export async function GET(request: NextRequest) {
  try {
    const offset = Math.max(0, Number(request.nextUrl.searchParams.get('offset') || 0) || 0)
    const result = await syncDramaBeeTropeCatalog(offset, 8)
    return NextResponse.json({ ok: true, ...result }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    console.error('[v0] Temporary DramaBee category repair failed:', error)
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : 'Category repair failed.' },
      { status: 502, headers: { 'Cache-Control': 'no-store' } },
    )
  }
}
