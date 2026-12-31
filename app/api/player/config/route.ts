import { NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

const DEFAULT_TAG_URL =
  'https://nautical-hand.com/d/mfF/z.dXGGNhvMZqGfUp/xeEmb9NuiZpU/lOk/P/T_co4oMGDjEWz/NfjAElt/N/zUg/wOM/TAMT2BNVQL'

// Neutral first-party path: ad blockers match URLs containing "ads", which
// would otherwise prevent the browser from learning the VAST tag URL.
export async function GET() {
  return NextResponse.json(
    { tagUrl: process.env.HILLTOP_ADS_VAST_URL || DEFAULT_TAG_URL },
    { headers: { 'Cache-Control': 'public, max-age=3600' } },
  )
}
