import { Analytics } from '@vercel/analytics/next'
import type { Metadata, Viewport } from 'next'
import { Anton, Inter } from 'next/font/google'
import { SITE_LOCALE, SITE_NAME, SITE_URL } from '@/lib/site'
import './globals.css'

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
})

const anton = Anton({
  weight: '400',
  subsets: ['latin'],
  variable: '--font-anton',
  display: 'swap',
})

const DEFAULT_TITLE = 'Rebel Dramas – Watch Free Micro Dramas & Short Drama Series'
const DEFAULT_DESCRIPTION =
  'Watch free micro dramas and short drama series online on Rebel Dramas. Stream vertical short dramas, romance, billionaire, revenge and family stories in full episodes.'

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: DEFAULT_TITLE,
    template: `%s | ${SITE_NAME}`,
  },
  description: DEFAULT_DESCRIPTION,
  applicationName: SITE_NAME,
  generator: 'v0.app',
  openGraph: {
    type: 'website',
    siteName: SITE_NAME,
    locale: SITE_LOCALE,
    url: `${SITE_URL}/`,
    title: DEFAULT_TITLE,
    description: DEFAULT_DESCRIPTION,
  },
  twitter: {
    card: 'summary_large_image',
    title: DEFAULT_TITLE,
    description: DEFAULT_DESCRIPTION,
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'Rebel Dramas',
  },
  // HilltopAds, Kadam, and ExoClick website ownership verification.
  other: {
    e1af3c3baa194114a5997fb18d78d1b1f7089be1: 'e1af3c3baa194114a5997fb18d78d1b1f7089be1',
    '6a97888e-site-verification': '476850d1ccda947e2463a5a4a6da9269',
    '639235aaa7acc8accc672a924f917ff88e60cbe4': '639235aaa7acc8accc672a924f917ff88e60cbe4',
    'kadam-verification': 'kadamc1243d2fc5b7697f05d1ef7bfdaed9bb',
  },
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  colorScheme: 'dark',
  themeColor: '#070709',
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en" className="dark bg-background">
      <body
        className={`${inter.variable} ${anton.variable} bg-background font-sans text-foreground antialiased`}
      >
        {children}
        {/* Vercel Analytics only resolves on Vercel. On Cloudflare its script
            and beacon hit the Worker and 404, spending a request per page view. */}
        {process.env.VERCEL ? <Analytics /> : null}
      </body>
    </html>
  )
}
