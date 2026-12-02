// Google Search: scrape the SERP for a keyword, map who ranks and where the openings are.
// Ported from google-reviews (Search Scraper).
import { z } from 'zod'
import { runActor, ScrapeError } from '../apify'
import { askJson, clean, contextBlock } from '../claude'
import { registerJob } from '../runner'
import { domainOf } from '../format'
import { isMock, mockSearchResult } from '../mock'
import type { SearchResult, SerpResult } from '../types'

interface Input extends Record<string, unknown> {
  query: string
  location: string
  context: string
  pages: number
}

const COUNTRY_CODES: Record<string, string> = {
  singapore: 'sg', malaysia: 'my', australia: 'au', sydney: 'au', melbourne: 'au', 'united states': 'us', usa: 'us',
  'united kingdom': 'gb', uk: 'gb', london: 'gb', canada: 'ca', 'new zealand': 'nz', indonesia: 'id', thailand: 'th',
  india: 'in', philippines: 'ph', 'hong kong': 'hk',
}

const Insights = z.object({
  executiveSummary: z.string().describe('2-3 sentences on the search landscape and what dominates it'),
  searchIntent: z.string().describe('1 sentence on the main intent behind this query'),
  dominantThemes: z.array(z.object({ theme: z.string(), count: z.number(), sentiment: z.enum(['positive', 'neutral', 'negative']) })),
  topDomains: z.array(z.object({ domain: z.string(), count: z.number(), type: z.string().describe('news, clinic, brand, ecommerce, directory, social, forum or other') })),
  contentGaps: z.array(z.string()),
  positioningAngles: z.array(z.object({ angle: z.string(), supporting: z.string(), evidence: z.string().optional() })),
  keyTakeaways: z.array(z.string()),
  competitorInsights: z.array(z.string()),
})

registerJob<Input, SearchResult>({
  tool: 'search',
  mode: 'serp',
  parse: raw => {
    const query = String(raw.query ?? '').trim()
    if (!query) throw new Error('Enter a keyword or treatment to search for.')
    return {
      query,
      location: String(raw.location ?? '').trim() || 'Singapore',
      context: String(raw.context ?? '').trim(),
      pages: Math.min(5, Math.max(1, Number(raw.pages) || 3)),
    }
  },
  label: i => i.query,
  sub: i => `${i.location} · ${i.pages} pages`,
  run: async (input, ctx) => {
    if (isMock()) return mockSearchResult(input, ctx)
    let results: SerpResult[]
    {
      ctx.phase('Scraping Google results', 8)
      const geoQuery = input.query.toLowerCase().includes(input.location.toLowerCase()) ? input.query : `${input.query} ${input.location}`
      const { items: pages } = await runActor<Record<string, unknown>>(
        'apify~google-search-scraper',
        {
          queries: geoQuery,
          maxPagesPerQuery: input.pages,
          resultsPerPage: 10,
          countryCode: COUNTRY_CODES[input.location.toLowerCase()] || 'sg',
          languageCode: 'en',
          mobileResults: false,
          includeUnfilteredResults: false,
          saveHtml: false,
          saveHtmlToKeyValueStore: false,
        },
        { timeoutMs: 150_000, label: 'Google search scraper', onTick: f => ctx.phase('Scraping Google results', 8 + f * 52) },
      )
      // Each item is a SERP page with nested organic and paid results.
      results = []
      for (const page of pages) {
        const p = Number((page.searchQuery as Record<string, unknown>)?.page ?? 1)
        for (const r of (page.organicResults as Record<string, unknown>[]) || []) results.push(toSerp(r, 'organic', p))
        for (const r of (page.paidResults as Record<string, unknown>[]) || []) results.push(toSerp(r, 'paid', p))
      }
      if (!results.length) {
        throw new ScrapeError(
          pages.length
            ? `Google returned ${pages.length} pages but no readable results. Try a more specific query.`
            : `No search results came back for "${input.query}". Try a more specific query.`,
        )
      }
    }

    const organic = results.filter(r => r.type === 'organic')
    ctx.phase(`Mapping ${results.length} results with Claude`, 65)
    const list = results
      .slice(0, 60)
      .map((r, i) => `[${i + 1}] ${r.type}${r.type === 'organic' ? ` #${r.position}` : ''} | ${r.domain}\nTitle: ${clean(r.title, 200)}\nSnippet: ${clean(r.description, 400)}`)
      .join('\n\n')

    const insights = await askJson(
      Insights,
      `You are mapping the Google search landscape for "${input.query}" in ${input.location}.
${contextBlock(input.context)}
SEARCH RESULTS (${results.length}):
${list}

- dominantThemes: 5-7 themes across titles and snippets (e.g. price, before/after, pain, safety, results, comparisons).
- topDomains: the 5-8 most frequent domains and what type of site each is.
- contentGaps: 4-6 genuine gaps: angles, formats or questions nobody in these results answers.
- positioningAngles: 4-5 angles a client could own, based on what competitors are not saying. Cite a result where you can.
- keyTakeaways: 6-8 specific, actionable observations. competitorInsights: 4-6 notes on who dominates and why.
- If the results look generic (the query is vague), say so plainly in the executiveSummary.
Reference actual titles and domains. No generic SEO advice.`,
    )

    const result: SearchResult = {
      query: input.query,
      location: input.location,
      totalResults: results.length,
      organicResults: organic.length,
      paidResults: results.length - organic.length,
      insights,
      results,
    }
    return { result, headline: `${organic.length} organic · ${result.paidResults} paid · ${new Set(results.map(r => r.domain)).size} domains` }
  },
})

function toSerp(r: Record<string, unknown>, type: 'organic' | 'paid', page: number): SerpResult {
  const url = String(r.url ?? r.link ?? '')
  return {
    title: String(r.title ?? ''),
    url,
    description: String(r.description ?? r.snippet ?? ''),
    position: Number(r.position ?? r.rank ?? 0),
    type,
    domain: domainOf(url) || String(r.displayedUrl ?? ''),
    page,
  }
}
