import { NextResponse } from 'next/server'
import {
  fetchUpstreamMedia,
  isBlockedFromServer,
  rewritePlaylistForPlayback,
  verifyHlsToken,
} from '@/lib/hls'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

const SEGMENT_TYPES: Record<string, string> = {
  ts: 'video/mp2t',
  m2ts: 'video/mp2t',
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  m4s: 'video/iso.segment',
  webm: 'video/webm',
  aac: 'audio/aac',
  mp3: 'audio/mpeg',
  vtt: 'text/vtt',
}

function extensionOf(url: string): string {
  try {
    const path = new URL(url).pathname
    const dot = path.lastIndexOf('.')
    return dot === -1 ? '' : path.slice(dot + 1).toLowerCase()
  } catch {
    return ''
  }
}

export async function GET(request: Request) {
  const token = new URL(request.url).searchParams.get('t')
  const target = token ? verifyHlsToken(token) : null
  if (!target) {
    return NextResponse.json({ error: 'Invalid stream token.' }, { status: 400 })
  }

  try {
    const upstream = await fetchUpstreamMedia(target, { range: request.headers.get('range') })
    if (!upstream.ok) {
      console.error('[v0] HLS upstream rejected:', target, upstream.status)
      upstream.body?.cancel().catch(() => {})
      if (isBlockedFromServer(upstream.status)) {
        return NextResponse.redirect(target, 307)
      }
      return NextResponse.json({ error: 'Stream unavailable.' }, { status: 502 })
    }

    const upstreamType = upstream.headers.get('content-type') ?? ''
    const extension = extensionOf(target)
    const isPlaylist = /mpegurl/i.test(upstreamType) || extension === 'm3u8'

    if (isPlaylist) {
      const text = await upstream.text()
      if (!text.trimStart().startsWith('#EXTM3U')) {
        return NextResponse.json({ error: 'Stream unavailable.' }, { status: 502 })
      }
      const url = new URL(request.url)
      const { body } = await rewritePlaylistForPlayback(text, target, url.origin, {
        forceProxy: true,
        native: url.searchParams.get('native') === '1',
      })
      return new NextResponse(body, {
        status: 200,
        headers: {
          'Content-Type': 'application/vnd.apple.mpegurl',
          'Cache-Control': 'public, max-age=60, s-maxage=3600, stale-while-revalidate=86400',
        },
      })
    }

    const headers = new Headers({
      'Content-Type': SEGMENT_TYPES[extension] ?? (upstreamType || 'application/octet-stream'),
      'Accept-Ranges': 'bytes',
      // Segment URLs are content-addressed by their signed token, so once a
      // segment is cached at the edge it never needs to be fetched again.
      'Cache-Control': 'public, max-age=31536000, s-maxage=31536000, immutable',
    })
    const length = upstream.headers.get('content-length')
    if (length) headers.set('Content-Length', length)
    const contentRange = upstream.headers.get('content-range')
    if (contentRange) headers.set('Content-Range', contentRange)

    return new NextResponse(upstream.body, { status: upstream.status === 206 ? 206 : 200, headers })
  } catch (error) {
    console.error('[v0] HLS stream proxy failed:', target, error)
    return NextResponse.json({ error: 'Stream unavailable.' }, { status: 502 })
  }
}
