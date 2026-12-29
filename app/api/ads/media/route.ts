import { NextResponse } from 'next/server'
import { verifyAdTarget } from '@/lib/ad-links'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

const MEDIA_TIMEOUT_MS = 55_000

const UPSTREAM_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'video/*,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.9',
}

export async function GET(request: Request) {
  const target = verifyAdTarget(new URL(request.url).searchParams.get('t'))
  if (!target) {
    return NextResponse.json({ error: 'Invalid ad token.' }, { status: 400 })
  }

  try {
    const range = request.headers.get('range')
    const upstream = await fetch(target, {
      headers: range ? { ...UPSTREAM_HEADERS, Range: range } : UPSTREAM_HEADERS,
      cache: 'no-store',
      redirect: 'follow',
      signal: AbortSignal.timeout(MEDIA_TIMEOUT_MS),
    })

    if (!upstream.ok || !upstream.body) {
      console.error('[v0] Ad media upstream rejected:', target.slice(0, 100), upstream.status)
      upstream.body?.cancel().catch(() => {})
      return NextResponse.json({ error: 'Ad unavailable.' }, { status: 502 })
    }

    const headers = new Headers({
      'Content-Type': upstream.headers.get('content-type') ?? 'video/mp4',
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'public, max-age=3600, s-maxage=86400',
    })
    const length = upstream.headers.get('content-length')
    if (length) headers.set('Content-Length', length)
    const contentRange = upstream.headers.get('content-range')
    if (contentRange) headers.set('Content-Range', contentRange)

    return new NextResponse(upstream.body, {
      status: upstream.status === 206 ? 206 : 200,
      headers,
    })
  } catch (error) {
    console.error('[v0] Ad media proxy failed:', target.slice(0, 100), error)
    return NextResponse.json({ error: 'Ad unavailable.' }, { status: 502 })
  }
}
