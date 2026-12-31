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
import { embedPlayerUrl } from '@/lib/site'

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
  let rejected: Response | null = null

  for (const candidate of corsPreferredMediaUrls(playlistUrl)) {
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
    directUrl: rejected && isBlockedFromServer(rejected.status) ? playlistUrl : undefined,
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
      forceProxy: url.searchParams.get('proxy') === '1',
      // Players without MSE (iOS Safari) fetch segments outside CORS, so they
      // can load mirrors whose only issue is a missing CORS header.
      native: url.searchParams.get('native') === '1',
    })

    // Cover previews are decorative: when the mirror refuses browsers and every
    // segment would need the Worker relay, skip the preview and keep the poster.
    if (url.searchParams.get('preview') === '1' && rewritten.proxied) {
      return new NextResponse(null, { status: 204, headers: { 'Cache-Control': 'no-store' } })
    }

    // Relaying segments through the Worker costs one request per ~500 KB
    // fragment, so it never happens automatically. A 409 tells the player to
    // swap in DramaBee's own embed player, which runs from the source origin
    // and is allowed to load the mirror as-is. `?proxy=1` still asks for the
    // relay explicitly.
    if (rewritten.proxied && url.searchParams.get('proxy') !== '1') {
      return NextResponse.json(
        { fallback: 'embed', embedUrl: embedPlayerUrl(dramaId, episode) },
        { status: 409, headers: { 'Cache-Control': 'public, max-age=15, s-maxage=60, stale-while-revalidate=300' } },
      )
    }

    return new NextResponse(rewritten.body, {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.apple.mpegurl',
        // Episode playlists are VOD manifests. Share the rewritten manifest briefly at the CDN so
        // every viewer does not repeat the upstream fetch and browser-access probes.
        'Cache-Control': 'public, max-age=15, s-maxage=60, stale-while-revalidate=300',
      },
    })
  } catch (error) {
    console.error('[v0] Playlist proxy failed:', dramaId, episode, error)
    return NextResponse.json({ error: 'Episode unavailable.' }, { status: 502 })
  }
}
