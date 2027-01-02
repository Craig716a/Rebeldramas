import { NextResponse, type NextRequest } from 'next/server'
import { syncCatalogNow } from '@/lib/catalog-sync'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const result = await syncCatalogNow()
    return NextResponse.json({ ok: true, ...result })
  } catch (error) {
    console.error('[v0] Catalog sync endpoint failed:', error)
    return NextResponse.json({ ok: false, error: 'Catalog sync failed.' }, { status: 500 })
  }
}
