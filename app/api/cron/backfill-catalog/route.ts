import { NextResponse, type NextRequest } from 'next/server'
import { syncFullCatalogRange } from '@/lib/catalog-sync'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

const MAX_PAGE_LIMIT = 20

function readPositiveInteger(value: string | null, fallback: number): number | null {
  if (value === null) return fallback
  if (!/^[1-9]\d*$/.test(value)) return null
  const parsed = Number(value)
  return Number.isSafeInteger(parsed) ? parsed : null
}

export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const startPage = readPositiveInteger(request.nextUrl.searchParams.get('startPage'), 1)
  const pageLimit = readPositiveInteger(request.nextUrl.searchParams.get('pageLimit'), MAX_PAGE_LIMIT)
  const dryRun = request.nextUrl.searchParams.get('dryRun') === '1'

  if (startPage === null || pageLimit === null || pageLimit > MAX_PAGE_LIMIT) {
    return NextResponse.json(
      { error: `startPage must be positive and pageLimit must be between 1 and ${MAX_PAGE_LIMIT}.` },
      { status: 400 },
    )
  }

  try {
    const result = await syncFullCatalogRange(startPage, pageLimit, dryRun)
    return NextResponse.json({ ok: true, ...result }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    console.error('[v0] Full catalog backfill failed:', error)
    return NextResponse.json(
      {
        ok: false,
        error: error instanceof Error ? error.message : 'Full catalog backfill failed.',
      },
      { status: 502, headers: { 'Cache-Control': 'no-store' } },
    )
  }
}
