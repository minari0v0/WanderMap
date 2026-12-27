import { Analytics } from '@vercel/analytics/next'
import type { Metadata, Viewport } from 'next'
import { SystemAlertProvider } from '@/components/ui/system-alert'
import { WorkspaceAppShell } from '@/components/layout/workspace-app-shell'
import './globals.css'

export const metadata: Metadata = {
  metadataBase: new URL(
    process.env.NEXT_PUBLIC_SITE_URL || 'https://wandermap-amber.vercel.app'
  ),
  title: 'WanderMap — 여행 동선 플래너 & 여행 다이어리',
  description: '지도 위에서 함께 여행 동선을 계획하고, 추억을 기록하는 플래너',
  openGraph: {
    title: 'WanderMap',
    description: '함께 그리는 여행 동선 플래너 & 다이어리',
    siteName: 'WanderMap',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'WanderMap',
    description: '함께 그리는 여행 동선 플래너 & 다이어리',
  },
  icons: {
    icon: [
      {
        url: '/icon.svg',
        type: 'image/svg+xml',
      },
    ],
    apple: '/icon.svg',
  },
}

export const viewport: Viewport = {
  colorScheme: 'light',
  themeColor: '#f8f8f6',
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="ko" className="bg-background">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Gowun+Batang:wght@400;700&family=Gowun+Dodum&display=swap"
        />
      </head>
      <body className="font-sans antialiased">
        <SystemAlertProvider>
          <WorkspaceAppShell>
            {children}
          </WorkspaceAppShell>
        </SystemAlertProvider>
        {process.env.NODE_ENV === 'production' && <Analytics />}
      </body>
    </html>
  )
}
