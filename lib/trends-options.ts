// Google Trends input options, shared by the job and the form (values are the actor's own).
export const TREND_TIME_RANGES: { id: string; label: string }[] = [
  { id: 'now 7-d', label: 'Past 7 days' },
  { id: 'today 1-m', label: 'Past 30 days' },
  { id: 'today 3-m', label: 'Past 90 days' },
  { id: '', label: 'Past 12 months' },
  { id: 'today 5-y', label: 'Past 5 years' },
  { id: 'all', label: '2004 to now' },
]

// The actor's top-level categories most useful for our clients. '' = all.
export const TREND_CATEGORIES: { id: string; label: string }[] = [
  { id: '', label: 'All categories' },
  { id: '44', label: 'Beauty & Fitness' },
  { id: '45', label: 'Health' },
  { id: '71', label: 'Food & Drink' },
  { id: '18', label: 'Shopping' },
  { id: '66', label: 'Pets & Animals' },
  { id: '11', label: 'Home & Garden' },
  { id: '958', label: 'Jobs & Education' },
  { id: '67', label: 'Travel' },
  { id: '7', label: 'Finance' },
  { id: '3', label: 'Arts & Entertainment' },
]

/** Markets: Worldwide first, then alphabetical. Asia Pacific plus the UK and US. */
const MARKETS: { id: string; label: string }[] = [
  { id: 'AU', label: 'Australia' }, { id: 'BD', label: 'Bangladesh' }, { id: 'BN', label: 'Brunei' }, { id: 'KH', label: 'Cambodia' },
  { id: 'CN', label: 'China' }, { id: 'FJ', label: 'Fiji' }, { id: 'HK', label: 'Hong Kong' }, { id: 'IN', label: 'India' },
  { id: 'ID', label: 'Indonesia' }, { id: 'JP', label: 'Japan' }, { id: 'LA', label: 'Laos' }, { id: 'MO', label: 'Macau' },
  { id: 'MY', label: 'Malaysia' }, { id: 'MV', label: 'Maldives' }, { id: 'MN', label: 'Mongolia' }, { id: 'MM', label: 'Myanmar' },
  { id: 'NP', label: 'Nepal' }, { id: 'NZ', label: 'New Zealand' }, { id: 'PK', label: 'Pakistan' }, { id: 'PG', label: 'Papua New Guinea' },
  { id: 'PH', label: 'Philippines' }, { id: 'SG', label: 'Singapore' }, { id: 'KR', label: 'South Korea' }, { id: 'LK', label: 'Sri Lanka' },
  { id: 'TW', label: 'Taiwan' }, { id: 'TH', label: 'Thailand' }, { id: 'TL', label: 'Timor-Leste' }, { id: 'GB', label: 'United Kingdom' },
  { id: 'US', label: 'United States' }, { id: 'VN', label: 'Vietnam' },
]
export const TREND_GEOS: { id: string; label: string }[] = [
  { id: '', label: 'Worldwide' },
  ...MARKETS.sort((a, b) => a.label.localeCompare(b.label)),
]

/** Per run. Each market is a separate Google request, and more than 6 lines on one chart stops being readable. */
export const MAX_MARKETS = 6

/** Google Trends Explore URL for one market. The actor accepts these, one market each, in a single run. */
export function trendsUrl(terms: string[], geo: string, timeRange: string, category: string) {
  const q = new URLSearchParams({ q: terms.join(','), date: timeRange || 'today 12-m', hl: 'en' })
  if (geo) q.set('geo', geo)
  if (category) q.set('cat', category)
  return `https://trends.google.com/trends/explore?${q}`
}

export const timeRangeLabel = (id: string) => TREND_TIME_RANGES.find(t => t.id === id)?.label ?? 'Past 12 months'
export const geoLabel = (id: string) => TREND_GEOS.find(g => g.id === id)?.label ?? (id || 'Worldwide')
export const categoryLabel = (id: string) => TREND_CATEGORIES.find(c => c.id === id)?.label

/** Split "a, b\nc" into up to 5 distinct terms */
export function parseTerms(raw: string): string[] {
  const seen = new Set<string>()
  return raw
    .split(/[,\n]/)
    .map(t => t.trim().replace(/\s+/g, ' '))
    .filter(t => t && !seen.has(t.toLowerCase()) && seen.add(t.toLowerCase()))
    .slice(0, 5)
}
