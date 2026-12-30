import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import { rewriteVastUrls } from '@/lib/ad-links'
import { VIEWER_COOKIE, isViewerId } from '@/lib/state'
import { isComplimentaryVip } from '@/lib/vip'

const DEFAULT_TAG_URL =
  'https://nautical-hand.com/d/mfF/z.dXGGNhvMZqGfUp/xeEmb9NuiZpU/lOk/P/T_co4oMGDjEWz/NfjAElt/N/zUg/wOM/TAMT2BNVQL'

const TAG_TIMEOUT_MS = 5_000
const TAG_ATTEMPTS = 2

export const dynamic = 'force-dynamic'

async function requestVast(tagUrl: string, attempt: number): Promise<string | null> {
  const url = attempt === 0 ? tagUrl : `${tagUrl}${tagUrl.includes('?') ? '&' : '?'}_=${Date.now()}`
  try {
    const response = await fetch(url, {
      cache: 'no-store',
      headers: { Accept: 'application/xml, text/xml, */*' },
      signal: AbortSignal.timeout(TAG_TIMEOUT_MS),
    })
    if (!response.ok) {
      response.body?.cancel().catch(() => {})
      return null
    }
    const xml = await response.text()
    return xml.includes('<VAST') ? xml : null
  } catch (error) {
    console.error('[v0] HilltopAds VAST tag request failed:', attempt, error)
    return null
  }
}

export async function GET() {
  try {
    const jar = await cookies()
    const viewerId = jar.get(VIEWER_COOKIE)?.value
    if (isViewerId(viewerId) && isComplimentaryVip(viewerId)) {
      return new NextResponse(null, { status: 204 })
    }
  } catch (error) {
    console.error('[v0] Ad-free eligibility check failed:', error)
  }

  const tagUrl = process.env.HILLTOP_ADS_VAST_URL || DEFAULT_TAG_URL

  let xml: string | null = null
  for (let attempt = 0; attempt < TAG_ATTEMPTS && !xml; attempt += 1) {
    xml = await requestVast(tagUrl, attempt)
  }
  if (!xml) return new NextResponse(null, { status: 204 })

  return new NextResponse(rewriteVastUrls(xml), {
    status: 200,
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  })
}
