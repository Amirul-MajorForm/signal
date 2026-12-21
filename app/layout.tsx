import type { Metadata } from 'next'
import { Shell } from '@/components/Shell'
import { BASE_THEME, faviconSvg, ROUTE_THEMES, themesCss } from '@/lib/themes'
import './globals.css'

export const metadata: Metadata = {
  title: 'Signal',
  description: 'MajorForm intelligence: reviews, search, TikTok, Instagram and competitor ads in one place.',
}

// Set light/dark and the section's accent before first paint so there is no flash.
const themeScript = `try{var t=localStorage.getItem('signal-theme');if(t==='dark'||(!t&&matchMedia('(prefers-color-scheme: dark)').matches))document.documentElement.dataset.theme='dark'}catch(e){}` +
  `;(function(){var r=${JSON.stringify(ROUTE_THEMES)},p=location.pathname,a='${BASE_THEME}';for(var i=0;i<r.length;i++){if(p===r[i][0]||p.indexOf(r[i][0]+'/')===0){a=r[i][1];break}}document.documentElement.dataset.accent=a})()`

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-accent={BASE_THEME} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <style dangerouslySetInnerHTML={{ __html: themesCss() }} />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          href="https://fonts.googleapis.com/css2?family=DM+Sans:ital,opsz,wght@0,9..40,300;0,9..40,400;0,9..40,500;0,9..40,600;0,9..40,700;1,9..40,400&family=Space+Grotesk:wght@400;500;600;700&display=swap"
          rel="stylesheet"
        />
        <link rel="icon" id="favicon" href={`data:image/svg+xml,${encodeURIComponent(faviconSvg(BASE_THEME))}`} type="image/svg+xml" />
      </head>
      <body>
        <Shell>{children}</Shell>
      </body>
    </html>
  )
}
