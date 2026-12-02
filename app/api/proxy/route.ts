import { NextRequest, NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

// Image/video proxy for scraped thumbnails (TikTok, Instagram and ad CDNs block hot-linking).
// Only these CDN hosts are allowed, so this cannot be used as an open proxy.
const ALLOWED = [/\.tiktokcdn(-[a-z]+)?\.com$/, /\.tiktokcdn\.com$/, /\.ttwstatic\.com$/, /\.cdninstagram\.com$/, /\.fbcdn\.net$/, /^scontent[\w.-]*\.(fbcdn\.net|cdninstagram\.com)$/, /\.googleusercontent\.com$/, /\.gstatic\.com$/, /^tpc\.googlesyndication\.com$/, /\.ytimg\.com$/, /\.ggpht\.com$/, /^displayads-formats\.googleusercontent\.com$/]

function referer(host: string) {
  if (host.includes('tiktok')) return 'https://www.tiktok.com/'
  if (host.includes('instagram') || host.includes('fbcdn')) return 'https://www.instagram.com/'
  return 'https://adstransparency.google.com/'
}

export async function GET(req: NextRequest) {
  const raw = req.nextUrl.searchParams.get('url')
  const download = req.nextUrl.searchParams.get('download')
  if (!raw) return new NextResponse('Missing url', { status: 400 })
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    return new NextResponse('Bad url', { status: 400 })
  }
  if (url.protocol !== 'https:' || !ALLOWED.some(r => r.test(url.hostname))) return new NextResponse('Host not allowed', { status: 403 })

  try {
    const upstream = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124 Safari/537.36', Referer: referer(url.hostname) },
      signal: AbortSignal.timeout(20_000),
    })
    if (!upstream.ok || !upstream.body) return new NextResponse(`Upstream ${upstream.status}`, { status: 502 })
    const type = upstream.headers.get('content-type') || 'application/octet-stream'
    const headers: Record<string, string> = { 'Content-Type': type, 'Cache-Control': 'public, max-age=86400' }
    if (download) headers['Content-Disposition'] = `attachment; filename="${download.replace(/[^\w.-]/g, '_')}"`
    return new NextResponse(upstream.body, { status: 200, headers })
  } catch {
    return new NextResponse('Proxy error', { status: 502 })
  }
}
