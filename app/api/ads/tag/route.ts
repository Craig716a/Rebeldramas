import { NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

const DEFAULT_TAG_URL =
  'https://nautical-hand.com/dqmKF.zSdxGsNkv/Z-G/Uq/ieAm/9UuzZQUalskgP_TIc/3uNtzbg/5COJTkc/tINrz_cK3/OFTnAUwiMeQu'

export async function GET() {
  return NextResponse.json(
    { tagUrl: process.env.HILLTOP_ADS_VAST_URL || DEFAULT_TAG_URL },
    { headers: { 'Cache-Control': 'no-store' } },
  )
}
