import { NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

const DEFAULT_TAG_URL = 'https://hdacode.com/get_data?blockID=458867&format=vast&page=https%3A%2F%2Fwww.rebeldramas.com&keywords=Mainstream%2C%20lifestyle'

// Neutral first-party path: ad blockers match URLs containing "ads", which
// would otherwise prevent the browser from learning the VAST tag URL.
export async function GET() {
  return NextResponse.json(
    { tagUrl: DEFAULT_TAG_URL },
    { headers: { 'Cache-Control': 'no-store' } },
  )
}
