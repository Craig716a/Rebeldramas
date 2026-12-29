import { NextResponse } from 'next/server'
import { verifyAdTarget } from '@/lib/ad-links'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const target = verifyAdTarget(new URL(request.url).searchParams.get('t'))
  if (!target) {
    return NextResponse.json({ error: 'Invalid ad link.' }, { status: 400 })
  }
  return NextResponse.redirect(target, 302)
}
