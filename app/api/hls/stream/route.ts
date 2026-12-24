import { NextResponse } from 'next/server'
import { UPSTREAM_HEADERS, rewritePlaylist, verifyHlsToken } from '@/lib/hls'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

function sniffContentType(buffer: Buffer, upstreamType: string): string {
  const head = buffer.subarray(0, 16).toString('latin1')
  if (head.startsWith('#EXTM3U')) return 'application/vnd.apple.mpegurl'
  if (buffer.length > 0 && buffer[0] === 0x47) return 'video/mp2t'
  if (buffer.length > 12 && buffer.subarray(4, 8).toString('latin1') === 'ftyp') return 'video/mp4'
  return upstreamType || 'application/octet-stream'
}

export async function GET(request: Request) {
  const token = new URL(request.url).searchParams.get('t')
  const target = token ? verifyHlsToken(token) : null
  if (!target) {
    return NextResponse.json({ error: 'Invalid stream token.' }, { status: 400 })
  }

  try {
    const upstream = await fetch(target, {
      headers: UPSTREAM_HEADERS,
      signal: AbortSignal.timeout(20000),
      cache: 'no-store',
    })
    if (!upstream.ok) {
      return NextResponse.json({ error: 'Stream unavailable.' }, { status: 502 })
    }

    const buffer = Buffer.from(await upstream.arrayBuffer())
    const upstreamType = upstream.headers.get('content-type') ?? ''

    if (buffer.subarray(0, 16).toString('latin1').startsWith('#EXTM3U')) {
      return new NextResponse(rewritePlaylist(buffer.toString('utf8'), target), {
        status: 200,
        headers: {
          'Content-Type': 'application/vnd.apple.mpegurl',
          'Cache-Control': 'private, max-age=60',
        },
      })
    }

    const contentType = sniffContentType(buffer, upstreamType)
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Content-Length': String(buffer.length),
        'Cache-Control': contentType === 'video/mp2t' ? 'public, max-age=3600' : 'private, max-age=300',
      },
    })
  } catch (error) {
    console.error('[v0] HLS segment proxy failed:', target, error)
    return NextResponse.json({ error: 'Stream unavailable.' }, { status: 502 })
  }
}
