import { NextResponse } from 'next/server'
import { ensureEpisodes } from '@/lib/catalog'
import { DRAMA_ID_PATTERN } from '@/lib/dramas'
import { UPSTREAM_HEADERS, rewritePlaylist } from '@/lib/hls'

export const dynamic = 'force-dynamic'

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ dramaId: string; episode: string }> },
) {
  const { dramaId, episode: episodeParam } = await params
  const episode = Number(episodeParam)

  if (!DRAMA_ID_PATTERN.test(dramaId) || !Number.isInteger(episode) || episode < 1 || episode > 500) {
    return NextResponse.json({ error: 'Invalid episode.' }, { status: 400 })
  }

  try {
    const episodes = await ensureEpisodes(dramaId)
    const target = episodes?.find((item) => item.number === episode)
    if (!target) {
      return NextResponse.json({ error: 'Episode unavailable.' }, { status: 404 })
    }

    const upstream = await fetch(target.url, {
      headers: UPSTREAM_HEADERS,
      signal: AbortSignal.timeout(15000),
      cache: 'no-store',
    })
    if (!upstream.ok) {
      return NextResponse.json({ error: 'Episode unavailable.' }, { status: 502 })
    }

    const text = await upstream.text()
    if (!text.trimStart().startsWith('#EXTM3U')) {
      return NextResponse.json({ error: 'Episode unavailable.' }, { status: 502 })
    }

    return new NextResponse(rewritePlaylist(text, target.url), {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.apple.mpegurl',
        'Cache-Control': 'private, max-age=60',
      },
    })
  } catch (error) {
    console.error('[v0] Playlist proxy failed:', dramaId, episode, error)
    return NextResponse.json({ error: 'Episode unavailable.' }, { status: 502 })
  }
}
