// Google Trends: search interest over time for up to 5 terms across up to 6 markets,
// plus regions and related searches, then a Claude read of what it means for content and ads.
// Actor: apify/google-trends-scraper (about USD 0.006 per result item).
import { z } from 'zod'
import { runActor, ScrapeError } from '../apify'
import { askJson, clean, contextBlock } from '../claude'
import { registerJob } from '../runner'
import { isMock, mockTrendsResult } from '../mock'
import { categoryLabel, geoLabel, MAX_MARKETS, parseTerms, timeRangeLabel, TREND_GEOS, trendsUrl } from '../trends-options'
import type { RelatedItem, TermRelated, TermStats, TrendPoint, TrendsInsights, TrendsMarket, TrendsResult } from '../types'

interface Input extends Record<string, unknown> {
  terms: string[]
  markets: string[]
  timeRange: string
  category: string
  context: string
}

type Raw = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any

const Insights = z.object({
  summary: z.string().describe('2-3 sentences: what the search data says, comparing terms and markets where there are several'),
  momentum: z.string().describe('1-2 sentences on direction lately: growing, flat or fading, with numbers'),
  seasonality: z.string().describe('1-2 sentences on repeating patterns (months, festive periods, paydays). Say so plainly if there is none.'),
  marketNotes: z.array(z.object({ market: z.string(), note: z.string().describe('1 sentence') })).describe('One line per market when more than one market; empty otherwise'),
  peaks: z.array(z.object({ when: z.string(), likelyCause: z.string().describe('Short, and say "unclear" if you cannot tell') })).describe('1-4 notable spikes'),
  opportunities: z.array(z.object({ idea: z.string(), rationale: z.string().describe('Cite the data') })).describe('3-5 timing, targeting or positioning opportunities'),
  contentIdeas: z.array(z.string()).describe('4-6 content ideas drawn from rising searches and topics'),
  keywordIdeas: z.array(z.string()).describe('5-10 keywords worth targeting in search ads or SEO, from the related searches'),
  watchouts: z.array(z.string()).describe('1-3 caveats, e.g. low volume, ambiguous term, markets scaled separately'),
})

function toPoints(raw: Raw[] | undefined, n: number): TrendPoint[] {
  return (raw || []).map(p => ({
    date: new Date(Number(p.time) * 1000).toISOString().slice(0, 10),
    label: String(p.formattedAxisTime || p.formattedTime || ''),
    values: Array.from({ length: n }, (_, i) => (p.hasData?.[i] === false ? null : Number.isFinite(Number(p.value?.[i])) ? Number(p.value[i]) : null)),
    partial: p.isPartial ? true : undefined,
  }))
}

function toGeo(raw: Raw[] | undefined, n: number) {
  return (raw || [])
    .map(g => ({ name: String(g.geoName || ''), values: Array.from({ length: n }, (_, i) => (g.hasData?.[i] === false ? null : Number(g.value?.[i] ?? 0))) }))
    .filter(g => g.name && g.values.some(v => v))
}

function toRelated(raw: Raw[] | undefined, topic = false): RelatedItem[] {
  return (raw || []).slice(0, 25).map(r => ({
    label: String(topic ? r.topic?.title ?? '' : r.query ?? ''),
    value: Number(r.value ?? 0),
    formatted: String(r.formattedValue ?? r.value ?? ''),
    kind: topic ? String(r.topic?.type ?? '') || undefined : undefined,
  })).filter(r => r.label)
}

function statsFor(term: string, i: number, timeline: TrendPoint[]): TermStats {
  const pts = timeline.filter(p => !p.partial && p.values[i] != null)
  const vals = pts.map(p => p.values[i] as number)
  if (!vals.length || vals.every(v => v === 0)) return { term, average: null, latest: null, momentum: null, direction: 'no data', peak: null }
  const avg = vals.reduce((s, v) => s + v, 0) / vals.length
  // Recent quarter of the window vs the quarter before it
  const q = Math.max(1, Math.floor(vals.length / 4))
  const recent = vals.slice(-q), before = vals.slice(-2 * q, -q)
  const mean = (a: number[]) => a.reduce((s, v) => s + v, 0) / Math.max(1, a.length)
  const momentum = before.length && mean(before) > 0 ? ((mean(recent) - mean(before)) / mean(before)) * 100 : null
  const peakIdx = vals.indexOf(Math.max(...vals))
  return {
    term,
    average: Math.round(avg),
    latest: vals[vals.length - 1],
    momentum: momentum == null ? null : Math.round(momentum),
    direction: momentum == null ? 'steady' : momentum > 10 ? 'rising' : momentum < -10 ? 'falling' : 'steady',
    peak: { label: pts[peakIdx].label, value: vals[peakIdx] },
  }
}

/** Which market and terms an item answers, from its input URL (or plain term). */
function keyOf(item: Raw): { geo: string | null; q: string } {
  const src = String(item.inputUrlOrTerm ?? '')
  if (src.includes('trends/explore')) {
    try {
      const u = new URL(src, 'https://trends.google.com')
      return { geo: (u.searchParams.get('geo') || '').toUpperCase(), q: (u.searchParams.get('q') || '').toLowerCase() }
    } catch { /* fall through */ }
  }
  return { geo: null, q: String(item.searchTerm ?? src).toLowerCase() }
}

function buildMarket(geo: string, terms: string[], items: Raw[]): TrendsMarket {
  const n = terms.length
  const joined = terms.join(',').toLowerCase()
  const find = (q: string) => items.find(it => keyOf(it).q === q)
  const combined = n > 1 ? find(joined) : find(terms[0].toLowerCase())
  const perTerm = (t: string) => find(t.toLowerCase())

  let timeline = toPoints(combined?.interestOverTime_timelineData, n)
  if (!timeline.length && n > 1) {
    // Fall back to stitching single-term timelines (each then on its own 0-100 scale).
    const singles = terms.map(t => toPoints(perTerm(t)?.interestOverTime_timelineData, 1))
    const base = singles.find(s => s.length) || []
    timeline = base.map((p, k) => ({ ...p, values: singles.map(s => s[k]?.values[0] ?? null) }))
  }
  const empty = !timeline.length || timeline.every(p => p.values.every(v => !v))
  return {
    geo,
    name: geoLabel(geo),
    timeline: empty ? [] : timeline,
    stats: terms.map((t, i) => statsFor(t, i, empty ? [] : timeline)),
    regions: toGeo(combined?.interestBySubregion, n),
    cities: toGeo(combined?.interestByCity, n),
    related: terms.map(t => {
      const it = n > 1 ? perTerm(t) : combined
      return {
        term: t,
        queriesTop: toRelated(it?.relatedQueries_top),
        queriesRising: toRelated(it?.relatedQueries_rising),
        topicsTop: toRelated(it?.relatedTopics_top, true),
        topicsRising: toRelated(it?.relatedTopics_rising, true),
      }
    }),
    error: empty ? `Not enough search volume in ${geoLabel(geo)}.` : undefined,
  }
}

registerJob<Input, TrendsResult>({
  tool: 'trends',
  mode: 'explore',
  parse: raw => {
    const terms = Array.isArray(raw.terms) ? parseTerms((raw.terms as string[]).join(',')) : parseTerms(String(raw.terms ?? raw.query ?? ''))
    if (!terms.length) throw new Error('Enter at least one search term.')
    const known = new Set(TREND_GEOS.map(g => g.id))
    const list = Array.isArray(raw.markets) ? (raw.markets as string[]) : [String(raw.geo ?? 'SG')]
    const markets = [...new Set(list.map(m => String(m).toUpperCase()).filter(m => known.has(m)))].slice(0, MAX_MARKETS)
    if (!markets.length) throw new Error('Pick at least one market.')
    return { terms, markets, timeRange: String(raw.timeRange ?? ''), category: String(raw.category ?? ''), context: String(raw.context ?? '').trim() }
  },
  label: i => i.terms.join(' vs '),
  sub: i => [i.markets.map(geoLabel).join(', '), timeRangeLabel(i.timeRange), i.category ? categoryLabel(i.category) : ''].filter(Boolean).join(' · '),
  cacheKey: i => `${i.terms.map(t => t.toLowerCase()).join('|')}|${i.markets.join(',')}|${i.timeRange}|${i.category}|${i.context}`,
  run: async (input, ctx) => {
    if (isMock()) return mockTrendsResult(input, ctx)
    const n = input.terms.length

    // One run: per market, a combined URL (terms on a shared scale) plus one URL per term for related searches.
    const urls = input.markets.flatMap(geo => [
      trendsUrl(input.terms, geo, input.timeRange, input.category),
      ...(n > 1 ? input.terms.map(t => trendsUrl([t], geo, input.timeRange, input.category)) : []),
    ])
    ctx.phase(`Pulling Google Trends for ${input.markets.length} market${input.markets.length > 1 ? 's' : ''}`, 8)
    const { items } = await runActor<Raw>(
      'apify~google-trends-scraper',
      { startUrls: urls.map(url => ({ url })), maxItems: urls.length },
      { timeoutMs: 300_000, limit: urls.length + 5, label: 'Google Trends scraper', onTick: f => ctx.phase('Pulling Google Trends data', 8 + f * 45) },
    )

    const byGeo = new Map<string, Raw[]>()
    for (const it of items) {
      const k = keyOf(it).geo
      if (k == null) continue
      byGeo.set(k, [...(byGeo.get(k) || []), it])
    }
    let markets = input.markets.map(geo => buildMarket(geo, input.terms, byGeo.get(geo) || []))

    // Any market the URL run did not cover: retry with plain search terms, which the actor scopes by geo.
    const missing = markets.filter(m => m.error && m.geo !== 'KR').map(m => m.geo)
    if (missing.length) {
      ctx.phase('Retrying markets with no data', 55)
      const retried = await Promise.all(missing.map(async geo => {
        try {
          const { items: its } = await runActor<Raw>(
            'apify~google-trends-scraper',
            { searchTerms: n > 1 ? [input.terms.join(','), ...input.terms] : input.terms, isMultiple: n > 1, geo, viewedFrom: geo.toLowerCase(), timeRange: input.timeRange, category: input.category, maxItems: n + 1 },
            { timeoutMs: 180_000, limit: n + 2, label: 'Google Trends scraper' },
          )
          return buildMarket(geo, input.terms, its)
        } catch {
          return null
        }
      }))
      markets = markets.map(m => retried.find(r => r && r.geo === m.geo && !r.error) ?? m)
    }

    const usable = markets.filter(m => !m.error)
    if (!usable.length) {
      throw new ScrapeError(`Not enough search volume for ${input.terms.map(t => `"${t}"`).join(', ')} in ${input.markets.map(geoLabel).join(', ')}. Try a broader term, a longer time range or Worldwide.`)
    }

    ctx.phase('Reading the trends with Claude', 70)
    const step = (len: number) => Math.max(1, Math.ceil(len / 40)) // keep the prompt compact on long ranges
    const marketBlock = (m: TrendsMarket) => `=== ${m.name.toUpperCase()} ===
${m.stats.map(s => `${s.term}: average ${s.average ?? 'n/a'}, latest ${s.latest ?? 'n/a'}, recent momentum ${s.momentum ?? 'n/a'}%, peak ${s.peak ? `${s.peak.value} (${s.peak.label})` : 'n/a'}`).join('\n')}
Interest over time (${input.terms.join(' / ')}):
${m.timeline.filter((_, k) => k % step(m.timeline.length) === 0 || k === m.timeline.length - 1).map(p => `${p.date}${p.partial ? '*' : ''}: ${p.values.map(v => v ?? '-').join(' / ')}`).join('\n')}
Top regions: ${m.regions.slice(0, 6).map(r => `${clean(r.name, 40)} ${r.values.join('/')}`).join('; ') || 'n/a'}
${m.related.map(r => `Rising searches for "${r.term}": ${r.queriesRising.slice(0, 10).map(q => `${clean(q.label, 60)} (${q.formatted})`).join('; ') || 'none'}
Top searches for "${r.term}": ${r.queriesTop.slice(0, 8).map(q => clean(q.label, 60)).join('; ') || 'none'}`).join('\n')}`

    const insights: TrendsInsights = await askJson(
      Insights,
      `Google Trends data for ${input.terms.map(t => `"${t}"`).join(', ')}, ${timeRangeLabel(input.timeRange).toLowerCase()}${input.category ? `, category ${categoryLabel(input.category)}` : ''}, in ${usable.map(m => m.name).join(', ')}.
Values are relative search interest, 0-100. Within one market the terms share a scale. Each market is scaled on its own, so compare markets by shape and timing, not by level. * = period still in progress.
${markets.filter(m => m.error).map(m => `${m.name}: no usable data.`).join(' ')}
${contextBlock(input.context)}
${usable.map(marketBlock).join('\n\n')}

Write for a digital agency planning content, SEO and paid search. Be specific: cite dates, numbers and actual related searches. Do not invent search terms that are not in the data for keywordIdeas.`,
      { maxTokens: 8000 },
    )

    const result: TrendsResult = {
      terms: input.terms,
      markets,
      timeRange: input.timeRange,
      timeRangeLabel: timeRangeLabel(input.timeRange),
      category: input.category ? categoryLabel(input.category) : undefined,
      insights,
    }
    const first = usable[0]
    const lead = [...first.stats].sort((a, b) => (b.average ?? -1) - (a.average ?? -1))[0]
    const rising = usable.reduce((s, m) => s + m.related.reduce((t, r) => t + r.queriesRising.length, 0), 0)
    const where = usable.length > 1 ? `${usable.length} markets` : first.name
    return {
      result,
      headline: n > 1
        ? `${lead.term} leads in ${first.name} · ${where} · ${rising} rising searches`
        : `${where} · ${lead.direction}${lead.momentum != null ? ` ${lead.momentum > 0 ? '+' : ''}${lead.momentum}%` : ''} in ${first.name} · ${rising} rising searches`,
    }
  },
})
