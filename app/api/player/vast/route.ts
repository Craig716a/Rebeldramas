import { NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const TAG_URL = 'https://hdacode.com/get_data?blockID=458867&format=vast&page=https%3A%2F%2Fwww.rebeldramas.com&keywords=Mainstream%2C%20lifestyle'
const TIMEOUT_MS = 7000
const MAX_WRAPPERS = 6

function extractTag(xml: string, tag: string): string[] {
  const escaped = tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const pattern = new RegExp('<' + escaped + '(?:\\s[^>]*)?>[\\s\\S]*?</' + escaped + '>', 'gi')
  return [...xml.matchAll(pattern)].map((match) => match[0])
}

function wrapperUrl(xml: string): string | null {
  const pattern = new RegExp('<(?:VASTAdTagURI|VASTAdTagURL)(?:\\s[^>]*)?>([\\s\\S]*?)</(?:VASTAdTagURI|VASTAdTagURL)>', 'i')
  const match = xml.match(pattern)
  if (!match) return null
  return match[1].replaceAll('<![CDATA[', '').replaceAll(']]>', '').trim()
}

async function fetchXml(url: string): Promise<string> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  try {
    const response = await fetch(url, {
      cache: 'no-store',
      headers: { Accept: 'application/xml, text/xml, */*' },
      signal: controller.signal,
    })
    if (!response.ok) throw new Error('VAST request returned ' + response.status)
    return await response.text()
  } finally {
    clearTimeout(timer)
  }
}

export async function GET() {
  try {
    let url = TAG_URL
    const visited = new Set<string>()
    const inherited: string[] = []
    for (let depth = 0; depth < MAX_WRAPPERS; depth += 1) {
      if (visited.has(url)) throw new Error('VAST wrapper loop detected')
      visited.add(url)
      const xml = await fetchXml(url)
      if (!xml.toUpperCase().includes('<VAST')) throw new Error('Ad provider returned no VAST document')
      const target = wrapperUrl(xml)
      if (target) {
        for (const tag of ['Impression', 'Error', 'ClickTracking', 'Tracking']) inherited.push(...extractTag(xml, tag))
        url = new URL(target, url).toString()
        continue
      }
      if (inherited.length) {
        const inlineClose = xml.search(new RegExp('</InLine\\s*>', 'i'))
        if (inlineClose >= 0) {
          const merged = xml.slice(0, inlineClose) + inherited.join('') + xml.slice(inlineClose)
          return new NextResponse(merged, { headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'no-store' } })
        }
      }
      return new NextResponse(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'no-store' } })
    }
    throw new Error('VAST wrapper limit exceeded')
  } catch (error) {
    const message = error instanceof Error ? error.message : 'VAST request failed'
    return NextResponse.json({ error: message }, { status: 502, headers: { 'Cache-Control': 'no-store' } })
  }
}
