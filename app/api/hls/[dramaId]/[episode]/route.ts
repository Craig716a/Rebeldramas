import { NextResponse } from 'next/server'
import { ensureEpisodes } from '@/lib/catalog'
import { DRAMA_ID_PATTERN } from '@/lib/dramas'
import {
  absoluteUpstreamUrl,
  corsPreferredMediaUrls,
  fetchUpstreamMedia,
  isBlockedFromServer,
  rewritePlaylistForPlayback,
} from '@/lib/hls'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

type PlaylistResult =
  | { ok: true; body: string; playlistUrl: string }
  | { ok: false; status: 404 | 502; directUrl?: string }

async function loadPlaylist(
  dramaId: string,
  episode: number,
  refresh: boolean,
): Promise<PlaylistResult> {
  const episodes = await ensureEpisodes(dramaId, refresh)
  const target = episodes?.find((item) => item.number === episode)
  if (!target) return { ok: false, status: 404 }

  const playlistUrl = absoluteUpstreamUrl(target.url)
  const candidates = corsPreferredMediaUrls(playlistUrl)
  let rejected: Response | null = null

  for (const candidate of candidates) {
    const upstream = await fetchUpstreamMedia(candidate)
    if (!upstream.ok) {
      console.error('[v0] Playlist upstream rejected:', dramaId, episode, candidate, upstream.status)
      rejected?.body?.cancel().catch(() => {})
      rejected = upstream
      continue
    }
    const text = await upstream.text()
    // A relative playlist resolves against whatever host served it, so the
    // candidate that answered becomes the base for every segment URL.
    if (!text.trimStart().startsWith('#EXTM3U')) continue
    rejected?.body?.cancel().catch(() => {})
    return { ok: true, body: text, playlistUrl: candidate }
  }

  rejected?.body?.cancel().catch(() => {})
  return {
    ok: false,
    status: 502,
    directUrl: rejected && isBlockedFromServer(rejected.status) ? candidates[0] : undefined,
  }
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ dramaId: string; episode: string }> },
) {
  const { dramaId, episode: episodeParam } = await params
  const episode = Number(episodeParam)

  if (!DRAMA_ID_PATTERN.test(dramaId) || !Number.isInteger(episode) || episode < 1 || episode > 500) {
    return NextResponse.json({ error: 'Invalid episode.' }, { status: 400 })
  }

  try {
    let result = await loadPlaylist(dramaId, episode, false)
    if (!result.ok && result.status === 502) {
      result = await loadPlaylist(dramaId, episode, true)
    }
    if (!result.ok) {
      if (result.directUrl) {
        // The mirror refuses our server's IP, so let the viewer's browser load it directly.
        return NextResponse.redirect(result.directUrl, 302)
      }
      return NextResponse.json({ error: 'Episode unavailable.' }, { status: result.status })
    }

    const url = new URL(request.url)
    const rewritten = await rewritePlaylistForPlayback(result.body, result.playlistUrl, url.origin, {
      // Segments are handed to the browser as direct mirror URLs whenever the
      // mirror allows it, so one episode costs a single playlist request here
      // instead of one Worker request per ~500 KB fragment. `?proxy=1` is the
      // player's silent retry and still asks for the full relay path.
      forceProxy: url.searchParams.get('proxy') === '1',
      // Players without MSE (iOS Safari) fetch segments outside CORS, so they
      // can load mirrors whose only issue is a missing CORS header.
      native: url.searchParams.get('native') === '1',
    })

    const forcedProxy = url.searchParams.get('proxy') === '1'

    // Cover previews are decorative: when the mirror refuses browsers and every
    // segment would need the relay, skip the preview and keep the poster.
    if (url.searchParams.get('preview') === '1' && rewritten.proxied) {
      return new NextResponse(null, { status: 204, headers: { 'Cache-Control': 'no-store' } })
    }

    // Relaying video segments through a function costs ~1 MB per 6-second
    // segment in origin transfer. A browser that cannot read the mirror's
    // segments directly is sent to the source player (same-origin there, so no
    // relay is needed) instead. `proxy=1` is the player's explicit retry and
    // still gets the relay path.
    if (rewritten.proxied && !forcedProxy) {
      return NextResponse.json(
        { error: 'This episode plays in the source player.' },
        { status: 409, headers: { 'Cache-Control': 'no-store' } },
      )
    }

    return new NextResponse(rewritten.body, {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.apple.mpegurl',
        // Episode playlists are VOD manifests whose URLs are stable. Share the
        // rewritten manifest at the CDN so opening an episode does not hit a
        // function at all for viewers behind the same edge cache.
        'Cache-Control': forcedProxy
          ? 'public, max-age=60, s-maxage=3600, stale-while-revalidate=86400'
          : 'public, max-age=60, s-maxage=3600, stale-while-revalidate=86400',
      },
    })
  } catch (error) {
    console.error('[v0] Playlist proxy failed:', dramaId, episode, error)
    return NextResponse.json({ error: 'Episode unavailable.' }, { status: 502 })
  }
}
