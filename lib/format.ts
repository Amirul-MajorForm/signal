// Number and date formats from DESIGN.md. Unknown values show as a long dash, never 0.
export const DASH = '—'

const isNum = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n)

export function compact(n: number | null | undefined): string {
  if (!isNum(n)) return DASH
  const abs = Math.abs(n)
  if (abs >= 1e9) return `${(n / 1e9).toFixed(1)}B`
  if (abs >= 1e6) return `${(n / 1e6).toFixed(1)}M`
  if (abs >= 1e3) return `${(n / 1e3).toFixed(1)}K`
  return String(Math.round(n))
}

export function int(n: number | null | undefined): string {
  return isNum(n) ? Math.round(n).toLocaleString('en-US') : DASH
}

export function pct(n: number | null | undefined, digits = 0): string {
  return isNum(n) ? `${n.toFixed(digits)}%` : DASH
}

export function rate(n: number | null | undefined): string {
  return isNum(n) ? `${n.toFixed(2)}%` : DASH
}

export function stars(n: number | null | undefined): string {
  return isNum(n) && n > 0 ? n.toFixed(1) : DASH
}

export function shortDate(iso: string | undefined | null): string {
  if (!iso) return DASH
  const d = new Date(iso)
  if (isNaN(d.getTime())) return iso.slice(0, 10) || DASH
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}

export function ago(iso: string | undefined | null): string {
  if (!iso) return DASH
  const s = (Date.now() - new Date(iso).getTime()) / 1000
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)}m ago`
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`
  if (s < 86400 * 7) return `${Math.floor(s / 86400)}d ago`
  return shortDate(iso)
}

export function duration(sec: number | undefined): string {
  if (!isNum(sec) || sec <= 0) return DASH
  if (sec < 60) return `${Math.round(sec)}s`
  return `${Math.floor(sec / 60)}m ${Math.round(sec % 60)}s`
}

export function domainOf(url: string | undefined): string {
  if (!url) return ''
  try {
    return new URL(url.startsWith('http') ? url : `https://${url}`).hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}

/** Route a remote image through our proxy so hot-link protection does not block it */
export function proxied(url: string | undefined | null): string | undefined {
  if (!url) return undefined
  if (url.startsWith('/') || url.startsWith('data:')) return url
  return `/api/proxy?url=${encodeURIComponent(url)}`
}
