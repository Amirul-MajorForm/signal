// Competitor Ads: Meta Ad Library (brand + category) and Google Ads Transparency Center.
// Ported from competitor-analysis (CREEP). AI analysis runs automatically after every pull.
import { z } from 'zod'
import { runActor, ScrapeError } from '../apify'
import { askJson, clean, contextBlock, FAST_MODEL } from '../claude'
import { registerJob } from '../runner'
import { getRun } from '../store'
import { isMock, mockAdsResult } from '../mock'
import type {
  AdvertiserLookupResult, DroppedAd, GoogleAd, GoogleAdsResult, MetaAd, MetaBrandResult, MetaCategoryResult, MetaPageSummary, PageLookupResult,
} from '../types'

const META_ACTOR = 'apify~facebook-ads-scraper'
const GOOGLE_ACTOR = 'silva95gustavo~google-ads-scraper'

// ── Meta helpers ─────────────────────────────────────────────
type Raw = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any

function libraryUrl(params: Record<string, string>) {
  const q = new URLSearchParams({ active_status: 'all', ad_type: 'all', media_type: 'all', ...params })
  return `https://www.facebook.com/ads/library/?${q}`
}

function countryParams(country: string): Record<string, string> {
  return country && country !== 'ALL' ? { country, is_targeted_country: 'false' } : {}
}

async function pullMeta(url: string, limit: number, onTick: (f: number) => void, timeoutMs = 180_000, activeStatus = 'all') {
  const { items } = await runActor<Raw>(
    META_ACTOR,
    { startUrls: [{ url }], count: limit, maxResults: limit, resultsLimit: limit, scrapeAdDetails: true, 'scrapePageAds.activeStatus': activeStatus },
    { timeoutMs, limit, label: 'Meta Ad Library scraper', onTick },
  )
  return items.slice(0, limit)
}

const snap = (ad: Raw): Raw => ad.snapshot || {}

function bodyOf(ad: Raw): string {
  const s = snap(ad)
  return (s.body?.text as string) || ((s.cards || []) as Raw[]).map(c => c.body || '').filter(Boolean).join(' | ')
}

function formatOf(ad: Raw): MetaAd['format'] {
  const s = snap(ad)
  const f = String(s.displayFormat || '').toUpperCase()
  if (f === 'VIDEO' || (s.videos || []).length) return 'video'
  if (f === 'CAROUSEL' || f === 'DCO' || (s.cards || []).length > 1) return 'carousel'
  return 'image'
}

function imageOf(ad: Raw): string | undefined {
  const s = snap(ad)
  const im = s.images?.[0]
  if (im) return im.originalImageUrl || im.resizedImageUrl
  for (const c of (s.cards || []) as Raw[]) {
    const u = c.originalImageUrl || c.resizedImageUrl || c.videoPreviewImageUrl
    if (u) return u
  }
  return s.videos?.[0]?.videoPreviewImageUrl || s.extraImages?.[0]?.originalImageUrl || undefined
}

function videoOf(ad: Raw): string | undefined {
  const s = snap(ad)
  const v = s.videos?.[0]
  if (v) return v.videoSdUrl || v.videoHdUrl
  for (const c of (s.cards || []) as Raw[]) if (c.videoSdUrl || c.videoHdUrl) return c.videoSdUrl || c.videoHdUrl
  return undefined
}

function toIso(v: unknown): string | undefined {
  if (v == null || v === '') return undefined
  const n = Number(v)
  const d = Number.isFinite(n) ? new Date(n < 1e12 ? n * 1000 : n) : new Date(String(v))
  return isNaN(d.getTime()) ? undefined : d.toISOString()
}

function normaliseMeta(ad: Raw): MetaAd {
  const s = snap(ad)
  const id = String(ad.adArchiveID ?? ad.adArchiveId ?? ad.adId ?? ad.id ?? Math.random().toString(36).slice(2))
  const start = toIso(ad.startDate ?? ad.startDateFormatted)
  const end = ad.isActive ? undefined : toIso(ad.endDate ?? ad.endDateFormatted)
  const days = start ? Math.max(0, Math.round(((end ? new Date(end).getTime() : Date.now()) - new Date(start).getTime()) / 86_400_000)) : undefined
  return {
    id,
    pageId: String(s.pageId ?? ad.pageId ?? ad.pageID ?? ''),
    pageName: String(s.pageName ?? ad.pageName ?? 'Unknown'),
    pageLogo: s.pageProfilePictureUrl || undefined,
    isActive: Boolean(ad.isActive),
    startDate: start,
    endDate: end,
    daysRunning: days,
    format: formatOf(ad),
    platforms: (ad.publisherPlatform || []) as string[],
    headline: String(s.title || s.cards?.[0]?.title || ''),
    body: bodyOf(ad),
    cta: String(s.ctaText || ''),
    linkUrl: s.linkUrl || undefined,
    imageUrl: imageOf(ad),
    videoUrl: videoOf(ad),
    libraryUrl: `https://www.facebook.com/ads/library/?id=${id}`,
    variantCount: 1,
  }
}

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim()

/** Collapse variants of the same creative: same collation ID, or same headline + opening copy. */
function dedupe(raw: Raw[]): MetaAd[] {
  const groups: { ad: MetaAd; variants: MetaAd[] }[] = []
  const byKey = new Map<string, number>()
  for (const r of raw) {
    const ad = normaliseMeta(r)
    const coll = r.collationId ?? snap(r).collationId
    const keys = [coll ? `c:${coll}` : null, `f:${norm(ad.headline).slice(0, 60)}|${norm(ad.body).slice(0, 80)}`].filter(Boolean) as string[]
    const hit = keys.map(k => byKey.get(k)).find(i => i !== undefined)
    if (hit === undefined) {
      groups.push({ ad, variants: [ad] })
      keys.forEach(k => byKey.set(k, groups.length - 1))
      continue
    }
    const g = groups[hit]
    g.variants.push(ad)
    keys.forEach(k => byKey.set(k, hit))
    // Prefer the active, most recent variant as the one we show.
    if ((!g.ad.isActive && ad.isActive) || (g.ad.isActive === ad.isActive && (ad.startDate || '') > (g.ad.startDate || ''))) g.ad = ad
  }
  return groups.map(({ ad, variants }) => {
    const dates = variants.map(v => v.startDate).filter(Boolean).sort() as string[]
    const others = [...new Set(variants.map(v => v.pageName))].filter(n => n !== ad.pageName)
    return {
      ...ad,
      ...(others.length ? { otherPages: others } : {}),
      variantCount: variants.length,
      dateRange: dates.length > 1 ? `${dates[0].slice(0, 10)} to ${dates[dates.length - 1].slice(0, 10)}` : undefined,
    }
  })
}

const THEMES = [
  { label: 'Free trial / offer', keywords: ['free trial', 'free pass', 'complimentary', 'try for free', 'free class', 'free consult'] },
  { label: 'Urgency', keywords: ['limited', 'today', 'last chance', "don't miss", 'expires', 'hurry', 'ends'] },
  { label: 'Transformation / results', keywords: ['transform', 'results', 'achieve', 'progress', 'before and after', 'glow', 'better'] },
  { label: 'Community', keywords: ['community', 'together', 'join us', 'family', 'belong'] },
  { label: 'Discount / price', keywords: [' off', 'save', 'discount', 'deal', 'promo', 'price', 'affordable', 'value', '$'] },
  { label: 'Health & wellness', keywords: ['health', 'wellness', 'wellbeing', 'stress', 'balance', 'mindful'] },
  { label: 'Expert / credibility', keywords: ['expert', 'certified', 'doctor', 'trusted', 'proven', 'award', 'clinically'] },
  { label: 'New / launch', keywords: ['new', 'launch', 'introducing', 'now open', 'grand opening'] },
  { label: 'Social proof', keywords: ['reviews', 'rated', 'stars', 'customers', 'testimonial', 'patients love'] },
  { label: 'Convenience', keywords: ['anytime', 'anywhere', 'online', 'easy', 'flexible', 'on demand', 'book now'] },
]

function themesOf(ads: MetaAd[]) {
  const all = ads.map(a => `${a.headline} ${a.body}`.toLowerCase()).join(' ')
  return THEMES.map(t => ({ label: t.label, hits: t.keywords.filter(k => all.includes(k)).length })).filter(t => t.hits > 0).sort((a, b) => b.hits - a.hits)
}

function summarisePages(ads: MetaAd[]): MetaPageSummary[] {
  const pages = new Map<string, MetaPageSummary>()
  for (const ad of ads) {
    if (!ad.pageId) continue
    const p = pages.get(ad.pageId) ?? { pageId: ad.pageId, pageName: ad.pageName, pageLogo: ad.pageLogo, categories: [], likes: 0, adCount: 0, activeCount: 0, formats: {}, platforms: [] }
    p.adCount++
    if (ad.competitor) p.competitor = true
    if (ad.isActive) p.activeCount++
    p.formats[ad.format] = (p.formats[ad.format] || 0) + 1
    for (const pl of ad.platforms) if (!p.platforms.includes(pl)) p.platforms.push(pl)
    pages.set(ad.pageId, p)
  }
  return [...pages.values()].sort((a, b) => b.adCount - a.adCount)
}

const Section = z.object({
  headline: z.string().describe('5-7 word punchy strategic headline'),
  summary: z.string().describe('2-3 sharp, opinionated, specific sentences'),
})
const SectionWithRefs = Section.extend({ adRefs: z.array(z.number()).describe('Up to 3 [Ad #N] numbers that best illustrate this section') })
const Sections = (n: string) => z.object({ sections: z.array(Section).describe(n) })
const SectionsWithRefs = (n: string) => z.object({ sections: z.array(SectionWithRefs).describe(n) })

const STRATEGIST = 'You are a senior paid media creative strategist. Be sharp, opinionated and specific. Never give generic observations.'

// ── Meta: find a page (lookup, not saved) ────────────────────
registerJob<{ term: string; country: string }, PageLookupResult>({
  tool: 'ads',
  mode: 'meta-pages',
  ephemeral: true,
  parse: raw => {
    const term = String(raw.term ?? '').trim()
    if (!term) throw new Error('Enter a brand name or Facebook page URL.')
    return { term, country: String(raw.country ?? 'SG') }
  },
  label: i => i.term,
  run: async (input, ctx) => {
    if (isMock()) return { result: { pages: mockAdsResult('pages') as MetaPageSummary[] } }
    ctx.phase('Searching the Meta Ad Library for pages', 10)
    const raw = await pullMeta(libraryUrl({ ...countryParams(input.country), q: input.term, search_type: 'page' }), 10, f => ctx.phase('Searching the Meta Ad Library for pages', 10 + f * 80))
    const term = input.term.toLowerCase()
    const pages = summarisePages(raw.map(normaliseMeta)).sort((a, b) => Number(b.pageName.toLowerCase().includes(term)) - Number(a.pageName.toLowerCase().includes(term)) || b.adCount - a.adCount)
    return { result: { pages } }
  },
})

// ── Meta: one brand's ads ────────────────────────────────────
registerJob<{ pageId: string; pageName: string; country: string; context: string }, MetaBrandResult>({
  tool: 'ads',
  mode: 'meta-brand',
  parse: raw => {
    const pageId = String(raw.pageId ?? '').trim()
    if (!/^\d+$/.test(pageId)) throw new Error('Pick a page from the search results, or paste a numeric Page ID.')
    return { pageId, pageName: String(raw.pageName ?? '').trim() || `Page ${pageId}`, country: String(raw.country ?? 'SG'), context: String(raw.context ?? '').trim() }
  },
  label: i => i.pageName,
  sub: i => `Meta · ${i.country === 'ALL' ? 'all countries' : i.country}`,
  cacheKey: i => `${i.pageId}|${i.country}|${i.context}`,
  run: async (input, ctx) => {
    if (isMock()) return mockAdsResult('brand', input, ctx) as { result: MetaBrandResult; headline: string }
    ctx.phase(`Pulling ads for ${input.pageName}`, 8)
    const raw = await pullMeta(libraryUrl({ ...countryParams(input.country), view_all_page_id: input.pageId, search_type: 'page' }), 20, f => ctx.phase(`Pulling ads for ${input.pageName}`, 8 + f * 52))
    if (!raw.length) throw new ScrapeError(`No ads found for ${input.pageName}${input.country !== 'ALL' ? ` in ${input.country}` : ''}. Try "All countries", or check the page is running ads.`)
    const ads = dedupe(raw)
    if (!ads[0]?.pageName || ads[0].pageName === 'Unknown') ads.forEach(a => (a.pageName = input.pageName))
    const themes = themesOf(ads)

    ctx.phase(`Scoring ${ads.length} ads and writing the strategy read`, 65)
    const Out = Sections('Exactly 3 sections: 1) core creative strategy (offer, angle, tone), 2) format and hook patterns, 3) the gap a competitor could exploit').extend({
      scores: z.array(z.object({
        index: z.number(),
        score: z.number().describe('1-10. 1-3 weak, 4-6 average, 7-8 strong, 9-10 exceptional'),
        blurb: z.string().describe('2 sentences max: the angle or hook, then one sharp strategic observation'),
      })).describe('ROAST score for every ad, index matches [Ad #N]'),
    })
    const out = await askJson(
      Out,
      `Analyse ${ads.length} unique ads from the Facebook/Instagram account "${input.pageName}".
${contextBlock(input.context)}
Give every ad a ROAST score (creative effectiveness: hook, clarity of offer, distinctiveness, persuasion) and write the 3-section strategy read.
Keyword themes detected: ${themes.map(t => t.label).join(', ') || 'none'}

ADS:
${ads.map((a, i) => `[Ad #${i}] ${a.format}${a.variantCount > 1 ? `, ${a.variantCount} variants` : ''}, ${a.isActive ? 'active' : 'inactive'}${a.daysRunning != null ? `, ${a.daysRunning}d running` : ''} | headline="${clean(a.headline, 150)}" | CTA="${clean(a.cta, 40)}" | copy="${clean(a.body, 400)}"`).join('\n')}`,
      { system: STRATEGIST, maxTokens: 8000 },
    )
    for (const s of out.scores) if (ads[s.index]) ads[s.index].roast = { score: Math.max(1, Math.min(10, Math.round(s.score))), blurb: s.blurb }

    const active = ads.filter(a => a.isActive).length
    const avg = ads.filter(a => a.roast).reduce((s, a) => s + (a.roast?.score || 0), 0) / Math.max(1, ads.filter(a => a.roast).length)
    return {
      result: { pageId: input.pageId, pageName: ads[0]?.pageName || input.pageName, country: input.country, rawCount: raw.length, ads, themes, summary: out.sections },
      headline: `${ads.length} unique ads · ${active} active · ROAST avg ${avg.toFixed(1)}`,
    }
  },
})

// ── Meta: category (keyword) ─────────────────────────────────
const PULL = 200 // ads requested from the Ad Library before filtering
const PER_ADVERTISER = 8 // unique creatives kept per advertiser, so one heavy spender cannot dominate
const COMPETITOR_PULL = 20

/** Facebook page IDs from IDs or Ad Library / page links, one per line or comma-separated. */
function competitorIds(text: string): string[] {
  const ids = text.split(/[\s,]+/).map(t => (t.match(/view_all_page_id=(\d+)/) || t.match(/[?&]id=(\d+)/) || t.match(/^(\d{6,})$/))?.[1]).filter(Boolean) as string[]
  return [...new Set(ids)].slice(0, 10)
}

const domainOf = (u?: string) => { try { return u ? new URL(u).hostname.replace(/^www\./, '') : '' } catch { return '' } }

const AdVerdicts = z.object({
  verdicts: z.array(z.object({
    i: z.number().describe('The [n] of the ad'),
    verdict: z.enum(['relevant', 'adjacent', 'off_topic']),
    reason: z.string().describe('At most 8 plain words, e.g. "Sells whitening strips" or "SEO agency, unrelated"'),
  })).describe('One entry for EVERY ad listed'),
})
const MarketVerdicts = z.object({
  advertisers: z.array(z.object({
    i: z.number().describe('The [n] of the advertiser'),
    market: z.enum(['yes', 'no', 'unclear']),
    reason: z.string().describe('At most 8 plain words, e.g. "US prices and US shipping"'),
  })).describe('One entry for EVERY advertiser listed'),
})

async function relevanceCheck(keyword: string, context: string, ads: MetaAd[]) {
  const out = new Map<string, { verdict: 'relevant' | 'adjacent' | 'off_topic'; reason: string }>()
  const chunks: MetaAd[][] = []
  for (let i = 0; i < ads.length; i += 60) chunks.push(ads.slice(i, i + 60))
  await Promise.all(chunks.map(async chunk => {
    const res = await askJson(
      AdVerdicts,
      `We are mapping the Facebook/Instagram ad landscape for the category "${keyword}". The Ad Library keyword search is loose, so some of these ads are not about the category at all.
${contextBlock(context)}
Classify every ad:
- relevant: the advertiser sells or promotes "${keyword}" itself (a product, treatment, service or class in this category).
- adjacent: a neighbouring category a buyer might weigh up instead (e.g. veneers for teeth whitening), or a general business that offers it as one of many things.
- off_topic: unrelated (agencies, courses, news, grants or loans, giveaways, or the words appear only in passing).

ADS:
${chunk.map((a, i) => `[${i}] ${clean(a.pageName, 60)}${domainOf(a.linkUrl) ? ` (${domainOf(a.linkUrl)})` : ''} | "${clean(a.headline, 100)}" | "${clean(a.body, 280)}"`).join('\n')}`,
      { model: FAST_MODEL, maxTokens: 8000 },
    )
    for (const v of res.verdicts) if (chunk[v.i]) out.set(chunk[v.i].id, { verdict: v.verdict, reason: v.reason })
  }))
  return out
}

async function marketCheck(country: string, ads: MetaAd[]) {
  const pages = [...new Map(ads.map(a => [a.pageId, a.pageName])).entries()]
  const list = pages.map(([id, name], i) => {
    const mine = ads.filter(a => a.pageId === id)
    const domains = [...new Set(mine.map(a => domainOf(a.linkUrl)).filter(Boolean))].slice(0, 3)
    return `[${i}] ${clean(name, 60)}${domains.length ? ` | links: ${domains.join(', ')}` : ''}\n  e.g. "${clean(mine[0].headline, 80)} ${clean(mine[0].body, 220)}"${mine[1] ? `\n  e.g. "${clean(mine[1].body, 160)}"` : ''}`
  }).join('\n')
  const res = await askJson(
    MarketVerdicts,
    `These advertisers showed up in the Meta Ad Library for ads seen in ${country}. Meta also returns brands from other countries whose ads merely reached ${country}.
For each advertiser, does it actually sell to customers in ${country}?
- yes: clear signs it serves ${country} (local domain, local currency, local addresses, areas or phone numbers, local delivery, local language, a known local brand).
- no: clear signs it serves a different market (other currency, other country's addresses, "US only" shipping, a foreign clinic, a foreign domain such as .com.au).
- unclear: no strong signal either way, which is common for global e-commerce brands.

ADVERTISERS:
${list}`,
    { model: FAST_MODEL, maxTokens: 4000 },
  )
  const out = new Map<string, { market: 'yes' | 'no' | 'unclear'; reason: string }>()
  for (const v of res.advertisers) if (pages[v.i]) out.set(pages[v.i][0], { market: v.market, reason: v.reason })
  return out
}

/** Keep the strongest creatives per advertiser: active first, then longest running. */
function capPerAdvertiser(ads: MetaAd[]) {
  const by = new Map<string, MetaAd[]>()
  for (const a of ads) by.set(a.pageId, [...(by.get(a.pageId) || []), a])
  const kept: MetaAd[] = []
  let capped = 0
  for (const list of by.values()) {
    list.sort((a, b) => Number(b.isActive) - Number(a.isActive) || (b.daysRunning ?? 0) - (a.daysRunning ?? 0))
    kept.push(...list.slice(0, PER_ADVERTISER))
    capped += Math.max(0, list.length - PER_ADVERTISER)
  }
  return { kept, capped }
}

type CategoryInput = { keyword: string; country: string; language: string; context: string; activeOnly: boolean; competitors: string; fromRun: string; exclude: string[] }

async function analyseCategory(input: CategoryInput, ads: MetaAd[], ctx: { phase: (p: string, pct: number) => void }) {
  const pages = summarisePages(ads)
  // Up to 3 example ads per page are sent to Claude and kept for the example grid and ZIP.
  const samples: MetaAd[] = []
  for (const p of pages) samples.push(...ads.filter(a => a.pageId === p.pageId).slice(0, 3))
  ctx.phase(`Analysing ${pages.length} advertisers with Claude`, 75)
  const out = await askJson(
    SectionsWithRefs('4-5 sections: dominant messaging themes; creative patterns overused vs underused; positioning clusters; gaps and whitespace; 2-3 tactical creative directions to test first'),
    `Analyse the competitive ad landscape for the category "${input.keyword}" on Facebook/Instagram${input.country !== 'ALL' ? ` in ${input.country}` : ''}.
These ads were already filtered to advertisers in the category. Pages marked [named competitor] were added by the user as known competitors.
${contextBlock(input.context)}
${pages.length} advertisers. Example ads are numbered [Ad #N]; use those numbers in adRefs.

${pages.map(p => `Page: ${clean(p.pageName, 80)}${p.competitor ? ' [named competitor]' : ''} (${p.adCount} ads, ${p.activeCount} active, ${p.platforms.join(', ') || 'unknown platforms'})
${samples.map((s, i) => ({ s, i })).filter(({ s }) => s.pageId === p.pageId).map(({ s, i }) => `  - [Ad #${i}] "${clean(s.headline, 120)}" | "${clean(s.body, 180)}" | CTA: ${clean(s.cta, 30) || 'none'} | ${s.format} | ${s.isActive ? 'active' : 'inactive'}`).join('\n')}`).join('\n\n')}`,
    { system: STRATEGIST, maxTokens: 6000 },
  )
  for (const sec of out.sections) sec.adRefs = (sec.adRefs || []).filter(i => i >= 0 && i < samples.length).slice(0, 3)
  return { pages, samples, sections: out.sections }
}

registerJob<CategoryInput, MetaCategoryResult>({
  tool: 'ads',
  mode: 'meta-category',
  parse: raw => {
    const keyword = String(raw.keyword ?? '').trim()
    if (!keyword) throw new Error('Enter a category keyword, e.g. "ultherapy" or "teeth whitening".')
    const competitors = String(raw.competitors ?? '').trim()
    if (competitors && !competitorIds(competitors).length) throw new Error('Known competitors need Facebook page IDs or Ad Library links (with view_all_page_id=...), one per line.')
    return {
      keyword, country: String(raw.country ?? 'SG'), language: String(raw.language ?? 'ALL'), context: String(raw.context ?? '').trim(),
      activeOnly: raw.activeOnly !== false && raw.activeOnly !== 'false', competitors,
      fromRun: String(raw.fromRun ?? ''), exclude: Array.isArray(raw.exclude) ? raw.exclude.map(String) : [],
    }
  },
  label: i => i.keyword,
  sub: i => `Meta category · ${i.country === 'ALL' ? 'all countries' : i.country}${i.fromRun ? ` · ${i.exclude.length} excluded` : ''}`,
  cacheKey: i => i.fromRun ? `re|${i.fromRun}|${[...i.exclude].sort().join(',')}` : `${i.keyword.toLowerCase()}|${i.country}|${i.language}|${i.context}|${i.activeOnly}|${competitorIds(i.competitors).join(',')}`,
  run: async (input, ctx) => {
    // Re-analysis: reuse the parent run's filtered ads, drop the excluded advertisers, analyse again. No new scrape.
    if (input.fromRun) {
      const parent = await getRun(input.fromRun)
      const pr = parent?.result as MetaCategoryResult | undefined
      if (!pr?.ads) throw new Error('The original run could not be found, or it was made before filtering existed. Run the category again.')
      const exclude = new Set([...(pr.excluded || []), ...input.exclude])
      const ads = pr.ads.filter(a => !exclude.has(a.pageId))
      if (!ads.length) throw new Error('Every advertiser was excluded, so there is nothing left to analyse.')
      const dropped: DroppedAd[] = [...(pr.dropped || []), ...pr.ads.filter(a => exclude.has(a.pageId) && !(pr.excluded || []).includes(a.pageId)).map(ad => ({ ad, kind: 'excluded' as const, reason: 'Excluded by you' }))]
      const mock = isMock()
      const analysis = mock
        ? (await mockAdsResult('category', input, ctx) as { result: MetaCategoryResult }).result
        : await analyseCategory(input, ads, ctx)
      const pages = summarisePages(ads)
      const samples = mock ? ads.slice(0, 9) : analysis.samples
      const result: MetaCategoryResult = {
        ...pr, pages, samples, sections: analysis.sections, ads, dropped, excluded: [...exclude], fromRun: input.fromRun,
        funnel: pr.funnel ? { ...pr.funnel, analysed: ads.length } : undefined,
      }
      return { result, headline: `${ads.length} ads · ${pages.length} advertisers · ${exclude.size} excluded` }
    }
    if (isMock()) return mockAdsResult('category', input, ctx) as { result: MetaCategoryResult; headline: string }

    const lang: Record<string, string> = input.language !== 'ALL' ? { 'content_languages[0]': input.language } : {}
    const status = input.activeOnly ? 'active' : 'all'
    const ids = competitorIds(input.competitors)
    ctx.phase(`Pulling up to ${PULL} ads for "${input.keyword}"`, 6)
    const [raw, ...compRaw] = await Promise.all([
      pullMeta(
        libraryUrl({ ...countryParams(input.country), ...lang, q: input.keyword, search_type: 'keyword_unordered', active_status: status }),
        PULL, f => ctx.phase(`Pulling up to ${PULL} ads for "${input.keyword}"`, 6 + f * 40), 300_000, status,
      ),
      ...ids.map(id => pullMeta(libraryUrl({ ...countryParams(input.country), view_all_page_id: id, search_type: 'page', active_status: status }), COMPETITOR_PULL, () => {}, 240_000, status).catch(() => [] as Raw[])),
    ])
    if (!raw.length && !compRaw.flat().length) throw new ScrapeError(`No ${input.activeOnly ? 'active ' : ''}ads matched "${input.keyword}". Try a broader keyword, "All countries"${input.activeOnly ? ', or include inactive ads' : ''}.`)

    const compIds = new Set(compRaw.flat().map(r => String(snap(r).pageId ?? r.pageId ?? '')))
    const unique = dedupe([...raw, ...compRaw.flat()]).map(a => (compIds.has(a.pageId) ? { ...a, competitor: true } : a))
    const toCheck = unique.filter(a => !a.competitor)

    ctx.phase(`Checking ${toCheck.length} ads for relevance`, 50)
    const dropped: DroppedAd[] = []
    let relevant = unique
    let filterNote: string | undefined
    let marketUnclear: string[] = []
    const [rel, mkt] = await Promise.allSettled([
      relevanceCheck(input.keyword, input.context, toCheck),
      input.country !== 'ALL' && toCheck.length ? marketCheck(input.country, toCheck) : Promise.resolve(new Map<string, { market: 'yes' | 'no' | 'unclear'; reason: string }>()),
    ])
    if (rel.status === 'fulfilled') {
      relevant = unique.filter(a => {
        if (a.competitor) return true
        const v = rel.value.get(a.id)
        if (!v || v.verdict === 'relevant') return true
        dropped.push({ ad: a, kind: v.verdict === 'adjacent' ? 'adjacent' : 'off-topic', reason: v.reason })
        return false
      })
    } else filterNote = 'The relevance check failed this time, so every ad was kept.'
    if (mkt.status === 'fulfilled') {
      relevant = relevant.filter(a => {
        const m = a.competitor ? undefined : mkt.value.get(a.pageId)
        if (m?.market === 'no') { dropped.push({ ad: a, kind: 'out-of-market', reason: m.reason }); return false }
        return true
      })
      marketUnclear = [...new Set(relevant.filter(a => mkt.value.get(a.pageId)?.market === 'unclear').map(a => a.pageId))]
    } else filterNote = (filterNote ? filterNote + ' ' : '') + 'The market check failed this time, so no advertiser was removed for being in another market.'
    if (!relevant.length) throw new ScrapeError(`None of the ${unique.length} ads for "${input.keyword}" looked like the category. Try a more specific keyword, or add known competitors.`)

    const { kept, capped } = capPerAdvertiser(relevant)
    const analysis = await analyseCategory(input, kept, ctx)
    const result: MetaCategoryResult = {
      keyword: input.keyword, country: input.country, rawCount: raw.length + compRaw.flat().length, ...analysis,
      ads: kept, dropped, marketUnclear, excluded: [], activeOnly: input.activeOnly, filterNote,
      funnel: { pulled: raw.length + compRaw.flat().length, unique: unique.length, relevant: relevant.length, capped, analysed: kept.length },
    }
    return { result, headline: `${kept.length} relevant ads · ${analysis.pages.length} advertisers · ${dropped.length} filtered out` }
  },
})

// ── Google: find an advertiser (lookup, not saved) ───────────
registerJob<{ term: string; domain: string; country: string }, AdvertiserLookupResult>({
  tool: 'ads',
  mode: 'google-advertisers',
  ephemeral: true,
  parse: raw => {
    const term = String(raw.term ?? '').trim()
    const domain = String(raw.domain ?? '').trim().replace(/^https?:\/\//, '').replace(/\/.*$/, '')
    if (!term && !domain) throw new Error('Enter an advertiser name or a website domain.')
    return { term, domain, country: String(raw.country ?? 'SG') }
  },
  label: i => i.term || i.domain,
  run: async (input, ctx) => {
    if (isMock()) return { result: mockAdsResult('advertisers') as AdvertiserLookupResult }
    ctx.phase('Searching Google Ads Transparency Center', 10)
    const actorInput: Record<string, unknown> = { resultsLimit: 5, region: input.country === 'ALL' ? 'ANYWHERE' : input.country, skipDetails: true }
    if (input.term) actorInput.queries = [input.term]
    if (input.domain) actorInput.domains = [input.domain]
    const { items } = await runActor<Raw>(GOOGLE_ACTOR, actorInput, { timeoutMs: 150_000, limit: 50, label: 'Google Ads scraper', onTick: f => ctx.phase('Searching Google Ads Transparency Center', 10 + f * 80) })
    const map = new Map<string, AdvertiserLookupResult['advertisers'][number]>()
    for (const ad of items) {
      if (!ad.advertiserId) continue
      const a: AdvertiserLookupResult['advertisers'][number] = map.get(ad.advertiserId) ?? { advertiserId: ad.advertiserId, advertiserName: ad.advertiserName || 'Unknown', adCount: 0, formats: {}, surfaces: [] }
      a.adCount++
      const f = String(ad.format || 'TEXT').toUpperCase()
      a.formats[f] = (a.formats[f] || 0) + 1
      for (const s of ad.surfaceServingStats || []) if (s.surfaceCode && !a.surfaces.includes(s.surfaceCode)) a.surfaces.push(s.surfaceCode)
      map.set(ad.advertiserId, a)
    }
    return { result: { advertisers: [...map.values()].sort((a, b) => b.adCount - a.adCount) } }
  },
})

// ── Google: one advertiser's ads ─────────────────────────────
registerJob<{ advertiserId: string; advertiserName: string; country: string; context: string }, GoogleAdsResult>({
  tool: 'ads',
  mode: 'google-ads',
  parse: raw => {
    const advertiserId = String(raw.advertiserId ?? '').trim()
    if (!advertiserId) throw new Error('Pick an advertiser from the search results.')
    return { advertiserId, advertiserName: String(raw.advertiserName ?? '').trim() || advertiserId, country: String(raw.country ?? 'SG'), context: String(raw.context ?? '').trim() }
  },
  label: i => i.advertiserName,
  sub: i => `Google · ${i.country === 'ALL' ? 'anywhere' : i.country}`,
  cacheKey: i => `${i.advertiserId}|${i.country}|${i.context}`,
  run: async (input, ctx) => {
    if (isMock()) return mockAdsResult('google', input, ctx) as { result: GoogleAdsResult; headline: string }
    ctx.phase(`Pulling Google ads for ${input.advertiserName}`, 8)
    const { items } = await runActor<Raw>(
      GOOGLE_ACTOR,
      { advertiserIds: [input.advertiserId], resultsLimit: 50, region: input.country === 'ALL' ? 'ANYWHERE' : input.country, skipDetails: false },
      { timeoutMs: 180_000, limit: 50, label: 'Google Ads scraper', onTick: f => ctx.phase(`Pulling Google ads for ${input.advertiserName}`, 8 + f * 52) },
    )
    if (!items.length) throw new ScrapeError(`No Google ads found for ${input.advertiserName} in this region. Try "Anywhere".`)
    const ads: GoogleAd[] = items.map(ad => ({
      creativeId: String(ad.creativeId ?? ''),
      advertiserId: String(ad.advertiserId ?? input.advertiserId),
      advertiserName: String(ad.advertiserName || input.advertiserName),
      format: String(ad.format || 'TEXT').toUpperCase(),
      headline: String(ad.headline || ''),
      description: String(ad.description || ''),
      cta: String(ad.callToAction || ''),
      previewUrl: ad.previewUrl || ad.imageUrl || undefined,
      libraryUrl: ad.adLibraryUrl || undefined,
      firstShown: ad.firstShown || undefined,
      lastShown: ad.lastShown || undefined,
      servedDays: Number(ad.numServedDays || 0),
      impressions: ad.impressions || null,
      regions: ((ad.regionStats || []) as Raw[]).map(r => r.regionCode || r.regionName).filter(Boolean),
      surfaces: ((ad.surfaceServingStats || []) as Raw[]).map(s => s.surfaceCode).filter(Boolean),
      isActive: ad.lastShown ? Date.now() - new Date(ad.lastShown).getTime() <= 30 * 86_400_000 : false,
    }))

    ctx.phase(`Analysing ${ads.length} Google ads with Claude`, 65)
    const out = await askJson(
      Sections('Exactly 3 sections: 1) strategy read (which surfaces they prioritise and what impressions suggest), 2) creative and messaging patterns incl. visible A/B tests, 3) opportunities a competitor could exploit'),
      `Analyse ${ads.length} Google ads from "${input.advertiserName}". Reference specific ads or patterns.
${contextBlock(input.context)}
${ads.map((a, i) => `[Ad #${i}] ${a.format} | headline "${clean(a.headline, 120)}" | desc "${clean(a.description, 200)}" | CTA ${clean(a.cta, 30) || 'none'} | served ${a.servedDays} days | impressions ${a.impressions ? `${a.impressions.lowerBound ?? '?'}-${a.impressions.upperBound ?? '?'}` : 'n/a'} | surfaces ${a.surfaces.join(', ') || 'n/a'} | regions ${a.regions.slice(0, 5).join(', ')} | ${a.isActive ? 'ACTIVE' : 'inactive'}`).join('\n')}`,
      { system: 'You are a senior paid media strategist specialising in Google Ads. Be sharp, opinionated and specific.', maxTokens: 4000 },
    )
    return {
      result: { advertiserId: input.advertiserId, advertiserName: ads[0].advertiserName, country: input.country, ads, sections: out.sections },
      headline: `${ads.length} ads · ${ads.filter(a => a.isActive).length} active in last 30d · ${new Set(ads.flatMap(a => a.surfaces)).size} surfaces`,
    }
  },
})
