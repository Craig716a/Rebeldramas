import { NextResponse } from 'next/server'
import { verifyAdTarget } from '@/lib/ad-links'

export const dynamic = 'force-dynamic'

const PIXEL_TIMEOUT_MS = 6_000

const UPSTREAM_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: '*/*',
}

function expandBeacon(template: string, cacheBuster: string, errorCode: string): string {
  const withTime = template
    .replace(/\[CACHEBUSTING\]|%5BCACHEBUSTING%5D/gi, cacheBuster)
    .replace(/\[RANDOM\]|%5BRANDOM%5D/gi, cacheBuster)
    .replace(/\[TIMESTAMP\]|%5BTIMESTAMP%5D/gi, String(Date.now()))
  return errorCode ? withTime.replace(/\[ERRORCODE\]|%5BERRORCODE%5D/gi, errorCode) : withTime
}

export async function GET(request: Request) {
  const url = new URL(request.url)
  const target = verifyAdTarget(url.searchParams.get('t'))
  if (!target) return new NextResponse(null, { status: 204 })

  const cacheBuster =
    (url.searchParams.get('cb') ?? '').replace(/\D/g, '').slice(0, 24) ||
    `${Date.now()}${Math.floor(Math.random() * 1000)}`
  const errorCode = (url.searchParams.get('code') ?? '').replace(/\D/g, '').slice(0, 3)
  const beacon = expandBeacon(target, cacheBuster, errorCode)

  try {
    const response = await fetch(beacon, {
      cache: 'no-store',
      redirect: 'follow',
      headers: UPSTREAM_HEADERS,
      signal: AbortSignal.timeout(PIXEL_TIMEOUT_MS),
    })
    response.body?.cancel().catch(() => {})
  } catch (error) {
    console.error('[v0] Ad beacon failed:', beacon.slice(0, 120), error)
  }

  return new NextResponse(null, { status: 204 })
}
