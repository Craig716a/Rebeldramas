import { NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

const DEFAULT_TAG_URL =
  'https://s.magsrv.com/v1/vast.php?idzone=6156332'

// Neutral first-party path: ad blockers match URLs containing "ads", which
// would otherwise prevent the browser from learning the VAST tag URL.
export async function GET() {
  return NextResponse.json(
    { tagUrl: DEFAULT_TAG_URL },
    { headers: { 'Cache-Control': 'no-store' } },
  )
}
