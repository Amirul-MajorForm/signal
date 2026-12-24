// Shared types for every tool. Server handlers produce these; pages render them.

export type ToolId = 'reviews' | 'search' | 'tiktok' | 'instagram' | 'ads' | 'brand' | 'trends'

export type RunStatus = 'running' | 'complete' | 'error'

export interface RunMeta {
  id: string
  tool: ToolId
  mode: string
  /** What was searched, e.g. "ultherapy" or "@brand" */
  label: string
  /** Muted context line, e.g. "Singapore · hashtag" */
  sub?: string
  input: Record<string, unknown>
  status: RunStatus
  phase: string
  progress: number
  error?: string
  /** One-line result summary for lists, e.g. "58 reviews · 4.6 avg" */
  headline?: string
  cacheKey: string
  createdAt: string
  finishedAt?: string
  /** Lookups (pick a page/advertiser) are not saved to history */
  ephemeral?: boolean
  /** Run this one was re-analysed from, if any */
  sourceRunId?: string
}

export interface Run<R = unknown> extends RunMeta {
  result?: R
}

export type Sentiment = 'positive' | 'neutral' | 'negative'

// ── Google Reviews ───────────────────────────────────────────
export interface Review {
  author: string
  rating: number
  date: string
  text: string
  place?: string
  url?: string
  sentiment: Sentiment
  themes: string[]
}

export interface ReviewsResult {
  query: string
  location: string
  totalReviews: number
  placesCount: number
  averageRating: number
  ratingDistribution: { stars: number; count: number; pct: number }[]
  sentiment: { positive: number; neutral: number; negative: number }
  executiveSummary: string
  topPros: string[]
  topCons: string[]
  keyThemes: { theme: string; mentions: number; sentiment: Sentiment }[]
  pitchAngles: { angle: string; supporting: string; quote?: string }[]
  notableQuotes: { text: string; rating: number; author?: string }[]
  reviews: Review[]
  rawCount: number
}

// ── Google Search ────────────────────────────────────────────
export interface SerpResult {
  title: string
  url: string
  description: string
  position: number
  type: 'organic' | 'paid'
  domain: string
  page: number
  /** Brand searches: whether Claude judged this result to be about the brand (unset for keyword searches) */
  aboutBrand?: boolean
}

export interface SearchResult {
  query: string
  location: string
  /** A brand-name search (reputation) rather than a category keyword (landscape) */
  brandMode?: boolean
  website?: string
  totalResults: number
  organicResults: number
  paidResults: number
  insights: {
    executiveSummary: string
    searchIntent: string
    dominantThemes: { theme: string; count: number; sentiment: Sentiment }[]
    topDomains: { domain: string; count: number; type: string }[]
    contentGaps: string[]
    positioningAngles: { angle: string; supporting: string; evidence?: string }[]
    keyTakeaways: string[]
    competitorInsights: string[]
  }
  results: SerpResult[]
}

// ── Social landscape (TikTok + Instagram) ────────────────────
export interface SocialItem {
  id: string
  url: string
  caption: string
  author: string
  authorName: string
  authorFollowers: number
  /** TikTok: video. Instagram: image | video | carousel */
  format: string
  duration?: number
  views: number
  likes: number
  comments: number
  shares: number
  hashtags: string[]
  music?: string
  location?: string
  createdAt: string
  thumbnail?: string
  /** Caption, hashtags or location name the selected country */
  local: boolean
  /** Caption names another market and not this one */
  otherMarket: boolean
  /** Caption is mostly non-Latin script */
  nonLatin: boolean
  /** For keyword queries: query appears in caption or hashtags */
  relevant: boolean
}

export interface SocialInsight {
  summary: string
  topContentThemes: string[]
  hookPatterns: string[]
  bestPostingPractices: string[]
  contentGaps: string[]
  creatorLandscape: string
  engagementObservations: string[]
  recommendedAngles: { angle: string; rationale: string }[]
}

export interface LandscapeResult {
  platform: 'tiktok' | 'instagram'
  query: string
  queryType: 'hashtag' | 'profile' | 'keyword'
  country: string
  /** Every item the scraper returned, with filter flags. Filters apply in the UI. */
  items: SocialItem[]
  /** Items the AI analysis was based on */
  analysedIds: string[]
  filtersUsed: SocialFilters
  insights: SocialInsight
}

export interface SocialFilters {
  hideOtherMarkets: boolean
  latinOnly: boolean
  localOnly: boolean
}

// ── Social profile deep-dive (TikTok + Instagram) ────────────
export interface ProfilePost {
  id: string
  url: string
  caption: string
  format: string
  date: string
  views: number
  likes: number
  comments: number
  shares: number
  hashtags: string[]
  thumbnail?: string
  videoUrl?: string
  engagementScore: number
  captionTranslated?: string
  summary?: string
  /** Index into report.contentPillars, assigned by Claude (runs before Dec 2026 have none) */
  pillar?: number
}

export type QuadrantKey = 'topLeft' | 'topRight' | 'bottomLeft' | 'bottomRight'

/** Where the account plays in its space, on two axes Claude picks for the niche. Coordinates are -1 to 1. */
export interface Positioning {
  xAxis: { low: string; high: string }
  yAxis: { low: string; high: string }
  quadrants: Record<QuadrantKey, string>
  /** One point per content pillar (index into contentPillars) */
  pillars: { pillar: number; x: number; y: number }[]
  /** Typical players in this space, for context. Claude's estimate, not scraped data. */
  landscape: { label: string; x: number; y: number }[]
  whitespace: { quadrant: QuadrantKey; why: string }
  summary: string
}

export interface ContentGap { gap: string; evidence: string; idea: string; impact: 'high' | 'medium' | 'low' }

export interface ProfileReport {
  profileSnapshot: { handle: string; niche: string; overallTone: string; aestheticSummary: string }
  contentPillars: { name: string; description: string; frequency: string; count: number; topPost: string; strategicPurpose: string }[]
  hookAnalysis: { dominantHookTypes: string[]; hookStrength: 'strong' | 'moderate' | 'weak'; bestHookExample: string; weaknesses: string[]; recommendation: string }
  copyStrategy: { avgCaptionLength: string; writingStyle: string; ctaUsage: string; emojiUsage: string; hashtagStrategy: string; copyStrengths: string[]; copyGaps: string[] }
  engagementPatterns: { bestPerformingFormat: string; bestPerformingPillar: string; engagementInsight: string }
  creativeOpportunities: { opportunity: string; rationale: string; howTo: string }[]
  paidAdPotential: { topOrganicToTest: string; suggestedAdFormats: string[]; audienceSignals: string; creativeAngle: string }
  strategistVerdict: string
  positioning?: Positioning
  contentGaps?: ContentGap[]
}

export interface ProfileResult {
  platform: 'tiktok' | 'instagram'
  handle: string
  displayName?: string
  followers?: number
  posts: ProfilePost[]
  stats: { postsAnalysed: number; avgViews: number; avgLikes: number; avgComments: number; avgShares: number; formats: { format: string; count: number }[] }
  topIds: string[]
  worstIds: string[]
  report: ProfileReport
  dataNote?: string
}

// ── Competitor ads ───────────────────────────────────────────
export interface MetaAd {
  id: string
  pageId: string
  pageName: string
  pageLogo?: string
  isActive: boolean
  startDate?: string
  endDate?: string
  daysRunning?: number
  format: 'image' | 'video' | 'carousel'
  platforms: string[]
  headline: string
  body: string
  cta: string
  linkUrl?: string
  imageUrl?: string
  videoUrl?: string
  libraryUrl?: string
  variantCount: number
  dateRange?: string
  roast?: { score: number; blurb: string }
  /** Other pages that ran the identical creative (merged as duplicates) */
  otherPages?: string[]
  /** Category mode: added from the known-competitors list, so never filtered */
  competitor?: boolean
}

export interface StrategySection {
  headline: string
  summary: string
  adRefs?: number[]
}

export interface MetaBrandResult {
  pageId: string
  pageName: string
  country: string
  rawCount: number
  ads: MetaAd[]
  themes: { label: string; hits: number }[]
  summary: StrategySection[]
}

export interface MetaPageSummary {
  pageId: string
  /** From the known-competitors list */
  competitor?: boolean
  pageName: string
  pageLogo?: string
  categories: string[]
  likes: number
  adCount: number
  activeCount: number
  formats: Record<string, number>
  platforms: string[]
}

export type DropKind = 'adjacent' | 'off-topic' | 'out-of-market' | 'excluded'

export interface DroppedAd { ad: MetaAd; kind: DropKind; reason: string }

export interface MetaCategoryResult {
  keyword: string
  country: string
  rawCount: number
  pages: MetaPageSummary[]
  /** Example ads referenced by index from the analysis */
  samples: MetaAd[]
  sections: StrategySection[]
  /** Newer runs only: every ad that went into the analysis (unique, relevant, capped per advertiser) */
  ads?: MetaAd[]
  /** Newer runs only: ads left out, with Claude's reason */
  dropped?: DroppedAd[]
  funnel?: { pulled: number; unique: number; relevant: number; capped: number; analysed: number }
  /** Advertisers whose market Claude could not confirm (kept, but flagged) */
  marketUnclear?: string[]
  excluded?: string[]
  activeOnly?: boolean
  /** Set when the relevance check failed and every ad was kept */
  filterNote?: string
  /** Set on re-analyses: the run this one was filtered from */
  fromRun?: string
}

export interface GoogleAd {
  creativeId: string
  advertiserId: string
  advertiserName: string
  format: string
  headline: string
  description: string
  cta: string
  previewUrl?: string
  libraryUrl?: string
  firstShown?: string
  lastShown?: string
  servedDays: number
  impressions?: { lowerBound?: number; upperBound?: number } | null
  regions: string[]
  surfaces: string[]
  isActive: boolean
}

export interface GoogleAdsResult {
  advertiserId: string
  advertiserName: string
  country: string
  ads: GoogleAd[]
  sections: StrategySection[]
}

export interface PageLookupResult {
  pages: MetaPageSummary[]
}

export interface AdvertiserLookupResult {
  advertisers: { advertiserId: string; advertiserName: string; adCount: number; formats: Record<string, number>; surfaces: string[] }[]
}

// ── Brand report ─────────────────────────────────────────────
export type SourceKey = 'reviews' | 'search' | 'meta' | 'google' | 'instagram' | 'tiktok'

export interface BrandSource {
  key: SourceKey
  name: string
  tool: ToolId
  status: 'waiting' | 'running' | 'complete' | 'error' | 'skipped'
  runId?: string
  /** Key number when done, e.g. "48 reviews · 3 locations" */
  detail?: string
  /** Why it was skipped or failed */
  reason?: string
  phase?: string
  progress?: number
}

export interface ScoreTile {
  key: SourceKey
  label: string
  value: string
  sub: string
  tone?: 'good' | 'warn' | 'bad'
  runId?: string
  tool: ToolId
}

export interface BrandReport {
  headline: string
  headlineContext: string
  findings: { type: 'customers_vs_ads' | 'organic_vs_paid' | 'search_reputation' | 'other'; title: string; body: string; evidence: { label: string; text: string }[] }[]
  strengths: string[]
  weaknesses: string[]
  pitchAngles: { angle: string; body: string; sources: SourceKey[] }[]
  actions: { action: string; channel: SourceKey | 'website'; impact: 'high' | 'medium' | 'low'; effort: 'high' | 'medium' | 'low'; why: string }[]
}

export interface BrandReportResult {
  brand: string
  market: string
  website?: string
  sources: BrandSource[]
  scorecard: ScoreTile[]
  report?: BrandReport
  /** Set when the tools ran but the final write-up failed */
  reportError?: string
}

// ── Google Trends ────────────────────────────────────────────
export interface TrendPoint {
  /** ISO date of the period start */
  date: string
  label: string
  /** One value per term, 0-100 on a shared scale; null where Google has no data */
  values: (number | null)[]
  partial?: boolean
}

export interface RelatedItem { label: string; value: number; formatted: string; kind?: string }

export interface TermStats {
  term: string
  average: number | null
  latest: number | null
  /** Recent periods vs the earlier periods, as a % change */
  momentum: number | null
  direction: 'rising' | 'falling' | 'steady' | 'no data'
  peak: { label: string; value: number } | null
}

export interface TermRelated {
  term: string
  queriesTop: RelatedItem[]
  queriesRising: RelatedItem[]
  topicsTop: RelatedItem[]
  topicsRising: RelatedItem[]
}

export interface TrendsInsights {
  summary: string
  momentum: string
  seasonality: string
  /** One line per market, when several were pulled */
  marketNotes?: { market: string; note: string }[]
  peaks: { when: string; likelyCause: string }[]
  opportunities: { idea: string; rationale: string }[]
  contentIdeas: string[]
  keywordIdeas: string[]
  watchouts: string[]
}

/** One market's data. Terms share a 0-100 scale within a market; each market is scaled on its own. */
export interface TrendsMarket {
  geo: string
  name: string
  timeline: TrendPoint[]
  stats: TermStats[]
  regions: { name: string; values: (number | null)[] }[]
  cities: { name: string; values: (number | null)[] }[]
  related: TermRelated[]
  /** Set when Google returned nothing usable for this market */
  error?: string
}

export interface TrendsResult {
  terms: string[]
  markets: TrendsMarket[]
  timeRange: string
  timeRangeLabel: string
  category?: string
  insights: TrendsInsights
}

/** Runs saved before multi-market support stored one market at the top level. */
export interface LegacyTrendsResult extends Omit<TrendsResult, 'markets'> {
  markets?: TrendsMarket[]
  geo: string
  geoName: string
  timeline: TrendPoint[]
  stats: TermStats[]
  regions: TrendsMarket['regions']
  cities: TrendsMarket['cities']
  related: TermRelated[]
}

export function trendsMarkets(r: TrendsResult | LegacyTrendsResult): TrendsMarket[] {
  if (r.markets?.length) return r.markets
  const l = r as LegacyTrendsResult
  return [{ geo: l.geo, name: l.geoName, timeline: l.timeline, stats: l.stats, regions: l.regions, cities: l.cities, related: l.related }]
}
