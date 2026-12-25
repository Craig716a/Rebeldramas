import { NextResponse } from 'next/server'

const DEFAULT_TAG_URL =
  'https://nautical-hand.com/dqmKF.zSdxGsNkv/Z-G/Uq/ieAm/9UuzZQUalskgP_TIc/3uNtzbg/5COJTkc/tINrz_cK3/OFTnAUwiMeQu'

const TAG_TIMEOUT_MS = 6_000

export const dynamic = 'force-dynamic'

export async function GET() {
  const tagUrl = process.env.HILLTOP_ADS_VAST_URL || DEFAULT_TAG_URL

  try {
    const response = await fetch(tagUrl, {
      cache: 'no-store',
      headers: { Accept: 'application/xml, text/xml, */*' },
      signal: AbortSignal.timeout(TAG_TIMEOUT_MS),
    })
    if (!response.ok) return new NextResponse(null, { status: 204 })

    const xml = await response.text()
    if (!xml.includes('<VAST')) return new NextResponse(null, { status: 204 })

    return new NextResponse(xml, {
      status: 200,
      headers: {
        'Content-Type': 'application/xml; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    })
  } catch (error) {
    console.error('[v0] HilltopAds VAST tag request failed:', error)
    return new NextResponse(null, { status: 204 })
  }
}
