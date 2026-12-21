// Google Trends: search interest over time for up to 5 terms on one shared scale,
// plus regions and related searches, then a Claude read of what it means for content and ads.
// Actor: apify/google-trends-scraper (about USD 0.006 per result item).
import { z } from 'zod'
import { runActor, ScrapeError } from '../apify'
import { askJson, clean, contextBlock } from '../claude'
import { registerJob } from '../runner'
import { isMock, mockTrendsResult } from '../mock'
import { categoryLabel, geoLabel, parseTerms, timeRangeLabel } from '../trends-options'
import type { RelatedItem, TermRelated, TermStats, TrendPoint, TrendsInsights, TrendsResult } from '../types'

interface Input extends Record<string, unknown> {
  terms: string[]
  geo: string
  timeRange: string
  category: string
  context: string
}

type Raw = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any

const Insights = z.object({
  summary: z.string().describe('2-3 sentences: what the search data says, comparing the terms if more than one'),
  momentum: z.string().describe('1-2 sentences on direction lately: growing, flat or fading, with numbers'),
  seasonality: z.string().describe('1-2 sentences on repeating patterns (months, festive periods, paydays). Say so plainly if there is none.'),
  peaks: z.array(z.object({ when: z.string(), likelyCause: z.string().describe('Short, and say "unclear" if you cannot tell') })).describe('1-4 notable spikes'),
  opportunities: z.array(z.object({ idea: z.string(), rationale: z.string().describe('Cite the data') })).describe('3-5 timing, targeting or positioning opportunities'),
  contentIdeas: z.array(z.string()).describe('4-6 content ideas drawn from rising searches and topics'),
  keywordIdeas: z.array(z.string()).describe('5-10 keywords worth targeting in search ads or SEO, from the related searches'),
  watchouts: z.array(z.string()).describe('1-3 caveats, e.g. low volume, ambiguous term, noisy data'),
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

registerJob<Input, TrendsResult>({
  tool: 'trends',
  mode: 'explore',
  parse: raw => {
    const terms = Array.isArray(raw.terms) ? parseTerms((raw.terms as string[]).join(',')) : parseTerms(String(raw.terms ?? raw.query ?? ''))
    if (!terms.length) throw new Error('Enter at least one search term.')
    return {
      terms,
      geo: String(raw.geo ?? 'SG').toUpperCase(),
      timeRange: String(raw.timeRange ?? ''),
      category: String(raw.category ?? ''),
      context: String(raw.context ?? '').trim(),
    }
  },
  label: i => i.terms.join(' vs '),
  sub: i => [geoLabel(i.geo), timeRangeLabel(i.timeRange), categoryLabel(i.category) && i.category ? categoryLabel(i.category) : ''].filter(Boolean).join(' · '),
  cacheKey: i => `${i.terms.map(t => t.toLowerCase()).join('|')}|${i.geo}|${i.timeRange}|${i.category}|${i.context}`,
  run: async (input, ctx) => {
    if (isMock()) return mockTrendsResult(input, ctx)
    const n = input.terms.length
    const joined = input.terms.join(',')

    ctx.phase('Pulling Google Trends data', 8)
    // Several terms: one combined item puts them on a shared scale (like Trends' Compare),
    // plus one item per term for its related searches and topics.
    const searchTerms = n > 1 ? [joined, ...input.terms] : input.terms
    const { items } = await runActor<Raw>(
      'apify~google-trends-scraper',
      {
        searchTerms,
        isMultiple: n > 1,
        timeRange: input.timeRange,
        geo: input.geo,
        viewedFrom: input.geo.toLowerCase(),
        category: input.category,
        maxItems: searchTerms.length,
      },
      { timeoutMs: 240_000, limit: 20, label: 'Google Trends scraper', onTick: f => ctx.phase('Pulling Google Trends data', 8 + f * 52) },
    )
    if (!items.length) throw new ScrapeError('Google Trends returned nothing. Try a broader term, a longer time range or Worldwide.')

    const norm = (s: unknown) => String(s ?? '').trim().toLowerCase()
    const combined = n > 1 ? items.find(it => norm(it.inputUrlOrTerm) === joined.toLowerCase() || norm(it.searchTerm) === joined.toLowerCase()) : items[0]
    const perTerm = (t: string) => items.find(it => norm(it.inputUrlOrTerm) === t.toLowerCase() || norm(it.searchTerm) === t.toLowerCase())

    let timeline = toPoints(combined?.interestOverTime_timelineData, n)
    let regions = toGeo(combined?.interestBySubregion, n)
    let cities = toGeo(combined?.interestByCity, n)
    if (!timeline.length && n > 1) {
      // Fall back to stitching single-term timelines (each on its own 0-100 scale).
      const singles = input.terms.map(t => toPoints(perTerm(t)?.interestOverTime_timelineData, 1))
      const base = singles.find(s => s.length) || []
      timeline = base.map((p, k) => ({ ...p, values: singles.map(s => s[k]?.values[0] ?? null) }))
    }
    if (!timeline.length || timeline.every(p => p.values.every(v => !v))) {
      throw new ScrapeError(`Not enough search volume for ${input.terms.map(t => `"${t}"`).join(', ')} in ${geoLabel(input.geo)}. Try a broader term, a longer time range or Worldwide.`)
    }
    if (!regions.length && n === 1) regions = toGeo(items[0].interestBySubregion, 1)
    if (!cities.length && n === 1) cities = toGeo(items[0].interestByCity, 1)

    const related: TermRelated[] = input.terms.map(t => {
      const it = n > 1 ? perTerm(t) : items[0]
      return {
        term: t,
        queriesTop: toRelated(it?.relatedQueries_top),
        queriesRising: toRelated(it?.relatedQueries_rising),
        topicsTop: toRelated(it?.relatedTopics_top, true),
        topicsRising: toRelated(it?.relatedTopics_rising, true),
      }
    })
    const stats = input.terms.map((t, i) => statsFor(t, i, timeline))

    ctx.phase('Reading the trends with Claude', 70)
    const series = timeline.map(p => `${p.date}${p.partial ? '*' : ''}: ${p.values.map(v => v ?? '-').join(' / ')}`).join('\n')
    const insights: TrendsInsights = await askJson(
      Insights,
      `Google Trends data for ${input.terms.map(t => `"${t}"`).join(', ')} in ${geoLabel(input.geo)}, ${timeRangeLabel(input.timeRange).toLowerCase()}${input.category ? `, category ${categoryLabel(input.category)}` : ''}.
Values are relative search interest, 0-100${n > 1 ? ', on one shared scale across the terms' : ''}. * = period still in progress.
${contextBlock(input.context)}
STATS:
${stats.map(s => `${s.term}: average ${s.average ?? 'n/a'}, latest ${s.latest ?? 'n/a'}, recent momentum ${s.momentum ?? 'n/a'}%, peak ${s.peak ? `${s.peak.value} (${s.peak.label})` : 'n/a'}`).join('\n')}

INTEREST OVER TIME (${input.terms.join(' / ')}):
${series}

TOP REGIONS: ${regions.slice(0, 8).map(r => `${clean(r.name, 40)} ${r.values.join('/')}`).join('; ') || 'n/a'}

${related.map(r => `RELATED TO "${r.term}"
Rising searches: ${r.queriesRising.slice(0, 12).map(q => `${clean(q.label, 60)} (${q.formatted})`).join('; ') || 'none'}
Top searches: ${r.queriesTop.slice(0, 12).map(q => clean(q.label, 60)).join('; ') || 'none'}
Rising topics: ${r.topicsRising.slice(0, 8).map(q => `${clean(q.label, 60)} (${q.formatted})`).join('; ') || 'none'}`).join('\n\n')}

Write for a digital agency planning content, SEO and paid search. Be specific: cite dates, numbers and actual related searches. Do not invent search terms that are not in the data for keywordIdeas.`,
      { maxTokens: 6000 },
    )

    const result: TrendsResult = {
      terms: input.terms,
      geo: input.geo,
      geoName: geoLabel(input.geo),
      timeRange: input.timeRange,
      timeRangeLabel: timeRangeLabel(input.timeRange),
      category: input.category ? categoryLabel(input.category) : undefined,
      timeline,
      stats,
      regions,
      cities,
      related,
      insights,
    }
    const lead = [...stats].sort((a, b) => (b.average ?? -1) - (a.average ?? -1))[0]
    const rising = related.reduce((s, r) => s + r.queriesRising.length, 0)
    return {
      result,
      headline: n > 1
        ? `${lead.term} leads (avg ${lead.average ?? '—'}) · ${rising} rising searches`
        : `avg ${lead.average ?? '—'} · ${lead.direction}${lead.momentum != null ? ` ${lead.momentum > 0 ? '+' : ''}${lead.momentum}%` : ''} · ${rising} rising searches`,
    }
  },
})
