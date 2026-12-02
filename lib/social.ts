// Market and language signals for TikTok and Instagram posts.
// Used on the server when a run is saved, and in the browser to re-filter saved runs for free.
import type { SocialFilters, SocialItem } from './types'

export const COUNTRIES: { code: string; name: string }[] = [
  { code: 'SG', name: 'Singapore' },
  { code: 'MY', name: 'Malaysia' },
  { code: 'AU', name: 'Australia' },
  { code: 'US', name: 'United States' },
  { code: 'GB', name: 'United Kingdom' },
  { code: 'ID', name: 'Indonesia' },
  { code: 'PH', name: 'Philippines' },
  { code: 'TH', name: 'Thailand' },
  { code: 'HK', name: 'Hong Kong' },
]

export const countryName = (code: string) => COUNTRIES.find(c => c.code === code)?.name ?? code

// Full names and explicit hashtags only. Bare two-letter codes match too many English words.
const GEO: Record<string, string[]> = {
  SG: ['singapore', '#sg', '#singapore', 'singapura', '#sgfood', '#sgbeauty', '#sglife', '#exploresingapore'],
  MY: ['malaysia', '#malaysia', '#kl', '#kualalumpur', 'kuala lumpur', '#msia', '#malaysian', 'johor', 'penang'],
  AU: ['australia', '#australia', '#sydney', '#melbourne', '#brisbane', '#perth', 'aussie'],
  US: ['united states', '#usa', '#unitedstates', '#nyc', '#losangeles', '#newyork', 'los angeles', 'new york'],
  GB: ['britain', 'england', '#uk', '#london', '#british', 'united kingdom', 'london'],
  ID: ['indonesia', '#indonesia', 'jakarta', '#jakarta', 'bali', '#bali'],
  PH: ['philippines', 'pilipinas', '#pinoy', 'manila', '#manila', 'cebu', '#ph'],
  TH: ['thailand', '#thailand', 'bangkok', '#bangkok'],
  HK: ['hong kong', '#hongkong', '#hk'],
}

// Thai, Myanmar, Arabic, CJK, Kana, Hangul, Devanagari, Vietnamese-only marks are Latin so they pass.
const NON_LATIN = /[฀-๿က-႟؀-ۿ一-鿿぀-ヿ가-힯ऀ-ॿ]/g

/**
 * Mixed-language captions are common in SG and MY, so only flag a caption when
 * most of its letters are non-Latin (the old TikTok filter dropped any single character).
 */
export function isMostlyNonLatin(caption: string): boolean {
  const text = caption.replace(/#[^\s#]+/g, '').replace(/\s/g, '')
  if (text.length < 12) return false
  const nonLatin = (text.match(NON_LATIN) || []).length
  const latin = text.replace(/[^a-zA-Z]/g, '').length
  return nonLatin / text.length > 0.4 && latin / text.length < 0.35
}

export function marketSignals(text: string, country: string) {
  const t = ` ${text.toLowerCase()} `
  const mine = GEO[country] || []
  const local = mine.some(term => t.includes(term))
  const otherMarket = !local && Object.entries(GEO).some(([code, terms]) => code !== country && terms.some(term => t.includes(term)))
  return { local, otherMarket }
}

export function flagItem(
  item: Omit<SocialItem, 'local' | 'otherMarket' | 'nonLatin' | 'relevant'>,
  country: string,
  keyword?: string,
): SocialItem {
  const all = `${item.caption} ${item.hashtags.map(h => `#${h}`).join(' ')} ${item.location ?? ''}`
  const { local, otherMarket } = marketSignals(all, country)
  const kw = keyword?.toLowerCase().replace(/\s+/g, '')
  const relevant = !kw || all.toLowerCase().replace(/\s+/g, '').includes(kw)
  return { ...item, local, otherMarket, nonLatin: isMostlyNonLatin(item.caption), relevant }
}

export const DEFAULT_FILTERS: SocialFilters = { hideOtherMarkets: true, latinOnly: true, localOnly: false }

export function applyFilters(items: SocialItem[], f: SocialFilters): SocialItem[] {
  return items.filter(i => {
    if (!i.relevant) return false
    if (i.views === 0 && i.likes === 0 && i.comments === 0) return false
    if (f.latinOnly && i.nonLatin) return false
    if (f.hideOtherMarkets && i.otherMarket) return false
    if (f.localOnly && !i.local) return false
    return true
  })
}

/** Engagement rate. TikTok: by views. Instagram has no follower counts in this actor, so: by views for videos, else n/a. */
export function engagementRate(i: SocialItem): number | null {
  if (i.views > 0) return ((i.likes + i.comments + i.shares) / i.views) * 100
  if (i.authorFollowers > 0) return ((i.likes + i.comments) / i.authorFollowers) * 100
  return null
}

export function topHashtags(items: SocialItem[], n = 15) {
  const counts = new Map<string, number>()
  for (const i of items) for (const h of i.hashtags) counts.set(h.toLowerCase(), (counts.get(h.toLowerCase()) || 0) + 1)
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([tag, count]) => ({ tag, count }))
}

export function detectQueryType(q: string): 'hashtag' | 'profile' | 'keyword' {
  const t = q.trim()
  if (t.startsWith('#')) return 'hashtag'
  if (t.startsWith('@') || /(tiktok|instagram)\.com\//.test(t)) return 'profile'
  return 'keyword'
}

export function handleFrom(input: string): string {
  const t = input.trim()
  const m = t.match(/(?:tiktok\.com\/@|instagram\.com\/)([A-Za-z0-9._]+)/)
  if (m) return m[1]
  return t.replace(/^[@#]/, '').replace(/\/$/, '')
}
