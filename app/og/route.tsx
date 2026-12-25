import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { ImageResponse } from 'next/og'
import type { NextRequest } from 'next/server'

const BACKGROUND = '#070709'
const FOREGROUND = '#f7f4ef'
const MUTED = '#9898a3'
const PRIMARY = '#ff2a55'
const GOLD = '#ffb02e'

function clamp(value: string | null, fallback: string, max: number): string {
  const text = (value ?? '').replace(/\s+/g, ' ').trim()
  if (!text) return fallback
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text
}

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams
  const title = clamp(params.get('title'), 'Watch Free Micro Dramas', 70)
  const subtitle = clamp(
    params.get('subtitle'),
    'Short drama series & vertical microdramas',
    96,
  )
  const logo = await readFile(path.join(process.cwd(), 'public', 'logo.png'))
  const logoSrc = `data:image/png;base64,${logo.toString('base64')}`

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: '68px 72px',
          background: BACKGROUND,
          color: FOREGROUND,
          fontFamily: 'sans-serif',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
          <img
            src={logoSrc}
            width={64}
            height={64}
            alt=""
            style={{ width: 64, height: 64, borderRadius: 16, objectFit: 'cover' }}
          />
          <div
            style={{
              fontSize: 32,
              fontWeight: 700,
              letterSpacing: 1,
              color: FOREGROUND,
            }}
          >
            Rebel Dramas
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', maxWidth: 1010 }}>
          <div
            style={{
              fontSize: title.length > 44 ? 66 : 84,
              fontWeight: 800,
              lineHeight: 1.04,
              letterSpacing: 1,
              textTransform: 'uppercase',
              color: FOREGROUND,
            }}
          >
            {title}
          </div>
          <div
            style={{
              display: 'flex',
              width: 96,
              height: 8,
              borderRadius: 4,
              background: PRIMARY,
              marginTop: 28,
            }}
          />
          <div
            style={{
              marginTop: 26,
              fontSize: 34,
              lineHeight: 1.3,
              color: MUTED,
            }}
          >
            {subtitle}
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              padding: '10px 22px',
              borderRadius: 999,
              background: GOLD,
              color: '#1c1200',
              fontSize: 24,
              fontWeight: 700,
              letterSpacing: 1,
            }}
          >
            REBELDRAMAS.COM
          </div>
          <div style={{ fontSize: 24, color: MUTED }}>
            Free short dramas · Full episodes · Vertical series
          </div>
        </div>
      </div>
    ),
    {
      width: 1200,
      height: 630,
      headers: {
        'Cache-Control': 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400',
      },
    },
  )
}
