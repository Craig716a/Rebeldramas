import { NextResponse, type NextRequest } from 'next/server'
import { listCatalog, listTropes, type CatalogSection } from '@/lib/catalog'
import { refreshCatalogIfStale } from '@/lib/catalog-sync'
import { DRAMA_ID_PATTERN } from '@/lib/dramas'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams

  try {
    const idsParam = params.get('ids')
    if (idsParam) {
      const ids = idsParam
        .split(',')
        .map((value) => value.trim())
        .filter((value) => DRAMA_ID_PATTERN.test(value))
        .slice(0, 60)
      const result = await listCatalog({ ids })
      return NextResponse.json(result, {
        headers: { 'Cache-Control': 'private, max-age=30' },
      })
    }

    // Pull dramas published on the source site before answering listing requests.
    await refreshCatalogIfStale()

    const sectionParam = params.get('section')
    const section: CatalogSection = sectionParam === 'short' ? 'short' : 'new'
    const tropeParam = params.get('trope')
    const trope = tropeParam && DRAMA_ID_PATTERN.test(tropeParam) ? tropeParam : undefined
    const qRaw = params.get('q') ?? ''
    const q = qRaw.trim().slice(0, 80)

    const page = Number(params.get('page') ?? '0')
    const limit = Number(params.get('limit') ?? '48')

    const result = await listCatalog({
      section,
      trope,
      q: q.length >= 2 ? q : undefined,
      page: Number.isFinite(page) ? page : 0,
      limit: Number.isFinite(limit) ? limit : 48,
    })

    const payload: typeof result & { tropes?: Awaited<ReturnType<typeof listTropes>> } = result
    if (params.get('includeTropes') === '1') {
      payload.tropes = await listTropes(323)
    }

    return NextResponse.json(payload, {
      headers: { 'Cache-Control': 'public, max-age=60, s-maxage=60, stale-while-revalidate=300' },
    })
  } catch (error) {
    console.error('[v0] Catalog request failed:', error)
    return NextResponse.json({ error: 'Could not load dramas.' }, { status: 500 })
  }
}
