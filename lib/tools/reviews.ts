// Google Reviews: scrape Maps reviews for a keyword + location, then extract themes and pitch angles.
// Ported from google-reviews (Review Scraper).
import { z } from 'zod'
import { runActor, ScrapeError } from '../apify'
import { askJson, clean, contextBlock, FAST_MODEL } from '../claude'
import { NotApplicableError, registerJob } from '../runner'
import { isMock, mockReviewsResult } from '../mock'
import type { Review, ReviewsResult } from '../types'

interface Input extends Record<string, unknown> {
  query: string
  location: string
  context: string
  places: number
  /** Brand report: reviews OF this business, not reviews that mention a keyword */
  brandMode: boolean
  /** Brand mode: the brand's website, to help decide which Maps places are really theirs */
  website: string
}

interface RawReview { author: string; rating: number; date: string; text: string; place?: string; url?: string; category?: string; address?: string }

const Insights = z.object({
  executiveSummary: z.string().describe('2-3 sentences on what customers say overall'),
  sentiment: z.object({ positive: z.number(), neutral: z.number(), negative: z.number() }).describe('Percentages that sum to 100'),
  topPros: z.array(z.string()).describe('6 most praised aspects, short phrases'),
  topCons: z.array(z.string()).describe('6 most common complaints or objections, short phrases'),
  keyThemes: z.array(z.object({ theme: z.string(), mentions: z.number(), sentiment: z.enum(['positive', 'neutral', 'negative']) })),
  pitchAngles: z.array(z.object({ angle: z.string(), supporting: z.string(), quote: z.string().optional() })),
  notableQuotes: z.array(z.object({ text: z.string(), rating: z.number(), author: z.string().optional() })),
  reviewTags: z
    .array(z.object({ index: z.number(), sentiment: z.enum(['positive', 'neutral', 'negative']), themes: z.array(z.string()) }))
    .describe('One entry per review, index matches the [n] number'),
})

const pick = (o: Record<string, unknown>, keys: string[]) => {
  for (const k of keys) if (o[k] != null && o[k] !== '') return o[k]
  return undefined
}

function mapReview(item: Record<string, unknown>): RawReview {
  const reviewer = item.reviewer as Record<string, unknown> | undefined
  const rawUrl = String(pick(item, ['place_url', 'placeUrl', 'url', 'reviewUrl', 'google_maps_url', 'googleMapsUrl', 'link']) ?? '')
  return {
    author: String(pick(item, ['reviewer_name', 'reviewerName', 'author', 'authorName', 'name']) ?? reviewer?.name ?? 'Anonymous'),
    rating: Number(pick(item, ['rating', 'stars', 'star_rating', 'reviewRating', 'ratingValue']) ?? 0),
    date: String(pick(item, ['reviewed_at_date', 'date', 'published_at', 'publishedAtDate', 'reviewDate']) ?? '').slice(0, 10),
    text: String(pick(item, ['content', 'text', 'review_text', 'reviewText', 'snippet', 'body']) ?? ''),
    place: (String(pick(item, ['place_name', 'placeName', 'placeTitle', 'title', 'businessName']) ?? '') || undefined),
    url: rawUrl.startsWith('http') ? rawUrl : undefined,
    category: (String(pick(item, ['place_category', 'placeCategory', 'category', 'categoryName', 'type']) ?? '') || undefined),
    address: (String(pick(item, ['place_address', 'placeAddress', 'address', 'location']) ?? '') || undefined),
  }
}

registerJob<Input, ReviewsResult>({
  tool: 'reviews',
  mode: 'scan',
  parse: raw => {
    const query = String(raw.query ?? '').trim()
    if (!query) throw new Error('Enter a business, treatment or category to search for.')
    return {
      query,
      location: String(raw.location ?? '').trim() || 'Singapore',
      context: String(raw.context ?? '').trim(),
      places: Math.min(40, Math.max(3, Number(raw.places) || 20)),
      brandMode: raw.brandMode === true,
      website: String(raw.website ?? '').trim(),
    }
  },
  label: i => i.query,
  sub: i => (i.brandMode ? `${i.location} · brand locations` : `${i.location} · ${i.places} places`),
  cacheKey: i => `${i.query.toLowerCase()}|${i.location.toLowerCase()}|${i.places}|${i.context}|${i.brandMode ? `brand:${i.website}` : 'kw'}`,
  run: async (input, ctx) => {
    if (isMock()) return mockReviewsResult(input, ctx)
    let raw: RawReview[]
    {
      ctx.phase('Scraping Google Maps reviews', 8)
      const { items } = await runActor<Record<string, unknown>>(
        'web_wanderer~google-reviews-scraper',
        {
          search: [input.query],
          search_location: input.location,
          search_limit: input.places,
          // Keyword mode: 10 per place across many places, only reviews mentioning the term.
          // Brand mode: more reviews from the brand's own few locations, no keyword filter.
          limit: input.brandMode ? 25 : 10,
          ...(input.brandMode ? {} : { searchKeyword: input.query }),
          lang: 'en',
          order: 'newest',
          source: 'google',
          include_personal: false,
        },
        { timeoutMs: 180_000, label: 'Google reviews scraper', onTick: f => ctx.phase('Scraping Google Maps reviews', 8 + f * 52) },
      )
      raw = items.map(mapReview)
      if (input.brandMode && raw.length) {
        ctx.phase('Checking which places belong to the brand', 58)
        raw = await keepOwnLocations(input, raw)
      }
      if (!items.length) throw new ScrapeError(`No reviews came back for "${input.query}" in ${input.location}. Try a broader term or a different location.`)
    }

    const valid = raw.filter(r => r.rating > 0 && r.text.trim().length > 20).slice(0, 60)
    if (!valid.length) throw new ScrapeError(`Reviews were found but none had both a rating and written text. Try a broader term.`)

    ctx.phase(`Analysing ${valid.length} reviews with Claude`, 65)
    const reviewsText = valid
      .map((r, i) => `[${i}] ★${r.rating} | ${r.date || 'unknown date'} | ${clean(r.place, 80) || 'unknown place'}\n"${clean(r.text, 600)}"`)
      .join('\n\n')

    const insights = await askJson(
      Insights,
      `You are analysing Google reviews for "${input.query}" in ${input.location}.
These ${valid.length} reviews come from real customers across ${new Set(valid.map(v => v.place)).size} businesses.
${contextBlock(input.context)}
REVIEWS:
${reviewsText}

Extract pitch-ready insights.
- keyThemes: 6-8 themes specific to this category (e.g. results, pain, staff, price, wait time). Use short theme names.
- reviewTags: one entry for EVERY review above, index = its [n]. themes must reuse the exact keyThemes names.
- pitchAngles: 4-5 angles for pitching or positioning in this category, each backed by evidence; include a verbatim quote where one exists.
- notableQuotes: 6-8 verbatim quotes, mixing praise with honest or critical ones. Author = first name or initials only.
- Cite real patterns from the reviews. No generic advice.`,
      { maxTokens: 20000 },
    )

    const tags = new Map(insights.reviewTags.map(t => [t.index, t]))
    const reviews: Review[] = valid.map((r, i) => ({
      ...r,
      author: r.author || 'Anonymous',
      sentiment: tags.get(i)?.sentiment ?? (r.rating >= 4 ? 'positive' : r.rating <= 2 ? 'negative' : 'neutral'),
      themes: tags.get(i)?.themes ?? [],
    }))

    const counts = [1, 2, 3, 4, 5].map(s => reviews.filter(r => Math.round(r.rating) === s).length)
    const avg = reviews.reduce((s, r) => s + r.rating, 0) / reviews.length
    const result: ReviewsResult = {
      query: input.query,
      location: input.location,
      totalReviews: reviews.length,
      placesCount: new Set(reviews.map(r => r.place).filter(Boolean)).size,
      averageRating: Math.round(avg * 10) / 10,
      ratingDistribution: [5, 4, 3, 2, 1].map(stars => ({ stars, count: counts[stars - 1], pct: Math.round((counts[stars - 1] / reviews.length) * 100) })),
      sentiment: insights.sentiment,
      executiveSummary: insights.executiveSummary,
      topPros: insights.topPros,
      topCons: insights.topCons,
      keyThemes: insights.keyThemes,
      pitchAngles: insights.pitchAngles,
      notableQuotes: insights.notableQuotes,
      reviews,
      rawCount: raw.length,
    }
    return { result, headline: `${reviews.length} reviews · ${result.averageRating.toFixed(1)} avg · ${insights.sentiment.positive}% positive` }
  },
})

const PlaceCheck = z.object({
  places: z.array(z.object({
    index: z.number(),
    ownLocation: z.boolean().describe('True only if the brand itself operates this place'),
    reason: z.string().describe('A few words, e.g. "brand\'s own clinic", "playground it sponsors", "unrelated business"'),
  })),
  explanation: z.string().describe('One plain sentence for the user summarising the decision, naming what was found'),
})

/**
 * Google Maps returns the nearest name match even when a brand has no physical locations
 * (e.g. a product brand matching a playground it sponsors). Claude decides which places are really the brand's own.
 */
async function keepOwnLocations(input: Input, raw: RawReview[]): Promise<RawReview[]> {
  const places = [...new Set(raw.map(r => r.place || 'Unknown place'))]
  const list = places.map((name, i) => {
    const rs = raw.filter(r => (r.place || 'Unknown place') === name)
    const meta = [rs[0]?.category, rs[0]?.address].filter(Boolean).join(' | ')
    return `[${i}] ${clean(name, 120)}${meta ? ` (${clean(meta, 160)})` : ''}, ${rs.length} reviews
  e.g. "${clean(rs[0]?.text, 220)}"${rs[1] ? `\n  e.g. "${clean(rs[1].text, 220)}"` : ''}`
  }).join('\n')

  const check = await askJson(
    PlaceCheck,
    `We want Google reviews OF the brand "${input.query}"${input.website ? ` (website: ${input.website})` : ''} in ${input.location}.
${contextBlock(input.context)}
Google Maps returned these places for the brand name:
${list}

Decide for each place whether the brand itself operates it: its own store, clinic, outlet, cafe, studio or showroom.
Mark false for: retailers or cafes that only stock or sell the brand, spaces the brand sponsors or names (e.g. a branded playground or event space), and unrelated businesses with a similar name.
Many brands (e.g. packaged food and drink, online-only, apps) have no physical locations at all; then every place is false.`,
    { model: FAST_MODEL, maxTokens: 2000, effort: 'low' },
  )
  const own = new Set(check.places.filter(p => p.ownLocation).map(p => places[p.index]).filter(Boolean))
  if (!own.size) throw new NotApplicableError(check.explanation)
  return raw.filter(r => own.has(r.place || 'Unknown place'))
}
