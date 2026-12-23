import { cookies } from 'next/headers'
import { NextResponse, type NextRequest } from 'next/server'
import {
  ActionError,
  VIEWER_COOKIE,
  applyViewerAction,
  ensureViewer,
  getViewerState,
  isViewerId,
} from '@/lib/state'

const COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: 'none' as const,
  secure: true,
  path: '/',
  maxAge: 60 * 60 * 24 * 365,
}

async function resolveViewer() {
  const jar = await cookies()
  const existing = jar.get(VIEWER_COOKIE)?.value
  if (isViewerId(existing)) {
    await ensureViewer(existing)
    return { viewerId: existing, created: false }
  }
  const viewerId = crypto.randomUUID()
  await ensureViewer(viewerId)
  return { viewerId, created: true }
}

function isTrustedOrigin(request: NextRequest): boolean {
  const origin = request.headers.get('origin')
  if (!origin) return true

  try {
    const originUrl = new URL(origin)
    const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host')
    if (host && originUrl.host === host) return true

    for (const value of [
      process.env.V0_RUNTIME_URL,
      process.env.V0_DEV_APP_URL,
      process.env.V0_BUILD_URL,
      process.env.V0_SANDBOX_URL,
      process.env.VERCEL_URL,
      process.env.VERCEL_PROJECT_PRODUCTION_URL,
    ]) {
      if (!value) continue
      try {
        const trusted = new URL(value.includes('://') ? value : `https://${value}`)
        if (originUrl.origin === trusted.origin) return true
      } catch {
        // Ignore malformed deployment metadata rather than widening trust.
      }
    }

    if (
      process.env.NODE_ENV === 'development' &&
      (originUrl.hostname === 'localhost' || originUrl.hostname === '127.0.0.1')
    ) {
      return true
    }

    return false
  } catch {
    return false
  }
}

export async function GET() {
  try {
    const { viewerId, created } = await resolveViewer()
    const state = await getViewerState(viewerId)
    if (!state) {
      return NextResponse.json({ error: 'Session unavailable.' }, { status: 500 })
    }
    const response = NextResponse.json({ state })
    if (created) response.cookies.set(VIEWER_COOKIE, viewerId, COOKIE_OPTIONS)
    return response
  } catch (error) {
    console.error('[v0] Failed to load viewer state:', error)
    return NextResponse.json({ error: 'Could not load your session.' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  if (!isTrustedOrigin(request)) {
    return NextResponse.json({ error: 'Request blocked.' }, { status: 403 })
  }

  try {
    const { viewerId, created } = await resolveViewer()
    const body = await request.json().catch(() => null)
    const state = await applyViewerAction(viewerId, body)
    const response = NextResponse.json({ state })
    if (created) response.cookies.set(VIEWER_COOKIE, viewerId, COOKIE_OPTIONS)
    return response
  } catch (error) {
    if (error instanceof ActionError) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }
    console.error('[v0] Failed to apply viewer action:', error)
    return NextResponse.json({ error: 'Something went wrong. Please try again.' }, { status: 500 })
  }
}
