// Accent themes: one per section of the app. The sidebar tint, accent, logo, favicon and the
// main chart series all follow the section you are in. Neutrals and status colours never change.
// Every accent is checked for WCAG AA text contrast (>= 4.5:1) on white, on its own tint,
// and (dark-mode step) on the dark surface; sidebar text >= 4.5:1, sidebar labels >= 3:1.

export type ThemeId = 'clay' | 'amber' | 'blue' | 'green' | 'cyan' | 'plum' | 'rose' | 'indigo' | 'slate'

export interface Theme {
  label: string
  accent: string        // light mode text/buttons
  accentLight: string   // light mode tint
  accentDark: string    // dark mode text/buttons
  accentLightDark: string
  grad: [string, string] // logo + favicon
  sb: { bg: string; text: string; label: string; accent: string }
}

export const THEMES: Record<ThemeId, Theme> = {
  clay:   { label: 'Clay',   accent: '#a84b28', accentLight: '#fbeae2', accentDark: '#e8916f', accentLightDark: '#45291d', grad: ['#e07a52', '#b4442a'], sb: { bg: '#2b1b14', text: '#d8b5a6', label: '#9a7a6c', accent: '#e8916f' } },
  amber:  { label: 'Amber',  accent: '#92650a', accentLight: '#fbf1d4', accentDark: '#e0b04a', accentLightDark: '#3d3014', grad: ['#e0a82e', '#b7791f'], sb: { bg: '#261e0c', text: '#d6c08f', label: '#968356', accent: '#e0b04a' } },
  blue:   { label: 'Blue',   accent: '#2160d8', accentLight: '#dce8fd', accentDark: '#6ea2f7', accentLightDark: '#1c3456', grad: ['#2563eb', '#7c3aed'], sb: { bg: '#0d1f35', text: '#9dbbdc', label: '#6584a6', accent: '#6ea2f7' } },
  green:  { label: 'Green',  accent: '#0b7a4b', accentLight: '#d4f4e3', accentDark: '#45cf8f', accentLightDark: '#173e2c', grad: ['#10b981', '#047857'], sb: { bg: '#0f2618', text: '#9ccbac', label: '#6a9a7a', accent: '#45cf8f' } },
  cyan:   { label: 'Cyan',   accent: '#0b6f86', accentLight: '#d2f3f9', accentDark: '#3fcde3', accentLightDark: '#153f49', grad: ['#22c3dc', '#0b6f86'], sb: { bg: '#0a2229', text: '#94cbd6', label: '#5f95a1', accent: '#3fcde3' } },
  plum:   { label: 'Plum',   accent: '#7a35d6', accentLight: '#efe6fd', accentDark: '#b89bf8', accentLightDark: '#382858', grad: ['#7c3aed', '#c026d3'], sb: { bg: '#23123a', text: '#c3aee0', label: '#8d77b3', accent: '#b89bf8' } },
  rose:   { label: 'Rose',   accent: '#c0215b', accentLight: '#fde6ef', accentDark: '#f27aa6', accentLightDark: '#4a1c30', grad: ['#f43f5e', '#be185d'], sb: { bg: '#2a0f1c', text: '#dbaabf', label: '#a07487', accent: '#f27aa6' } },
  indigo: { label: 'Indigo', accent: '#4b44d6', accentLight: '#e6e6fd', accentDark: '#9a98f7', accentLightDark: '#2c2a5e', grad: ['#6366f1', '#4338ca'], sb: { bg: '#15132e', text: '#b3b1e0', label: '#7d7bb0', accent: '#9a98f7' } },
  slate:  { label: 'Slate',  accent: '#475569', accentLight: '#e8ecf1', accentDark: '#a5b4c8', accentLightDark: '#2a3340', grad: ['#64748b', '#334155'], sb: { bg: '#151b23', text: '#aeb8c6', label: '#7a8596', accent: '#a5b4c8' } },
}

/** Which theme each section uses. Overview (and anything unlisted) is the base, Clay. */
export const ROUTE_THEMES: [string, ThemeId][] = [
  ['/reviews', 'amber'],
  ['/search', 'blue'],
  ['/trends', 'green'],
  ['/tiktok', 'cyan'],
  ['/instagram', 'plum'],
  ['/ads', 'rose'],
  ['/brand', 'indigo'],
  ['/history', 'slate'],
]
export const BASE_THEME: ThemeId = 'clay'

export function themeForPath(path: string): ThemeId {
  return ROUTE_THEMES.find(([p]) => path === p || path.startsWith(p + '/'))?.[1] ?? BASE_THEME
}

/** The square logo mark as an SVG favicon, in a theme's gradient. */
export function faviconSvg(id: ThemeId) {
  const [a, b] = THEMES[id].grad
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="32" height="32" rx="9" fill="url(#g)"/><path d="M5 16h4l4-9 5 18 4-12 3 3h3" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`
}

/** Mix two hex colours (t = 0 gives a, 1 gives b). */
function mix(a: string, b: string, t: number) {
  const p = (h: string) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16))
  const [x, y] = [p(a), p(b)]
  return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('')
}

/** CSS for every theme. A [data-accent] attribute on <html> (or any element) switches its colours. */
export function themesCss() {
  return (Object.entries(THEMES) as [ThemeId, Theme][]).map(([id, t]) => {
    const sel = `[data-accent="${id}"]`
    const sidebar = `--sb-bg:${t.sb.bg};--sb-hover:${mix(t.sb.bg, t.sb.accent, 0.1)};--sb-active:${mix(t.sb.bg, t.sb.accent, 0.2)};--sb-border:${mix(t.sb.bg, t.sb.accent, 0.14)};--sb-text:${t.sb.text};--sb-text-active:#ffffff;--sb-label:${t.sb.label};--sb-accent:${t.sb.accent};`
    return `:root${sel},${sel}{--accent:${t.accent};--accent-light:${t.accentLight};--chart:${t.accent};--accent-grad-from:${t.grad[0]};--accent-grad-to:${t.grad[1]};${sidebar}}` +
      `[data-theme="dark"]${sel},[data-theme="dark"] ${sel}{--accent:${t.accentDark};--accent-light:${t.accentLightDark};--chart:${t.accentDark};}`
  }).join('\n')
}
