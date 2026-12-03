// Brand report: run every tool we have inputs for, then have Claude write one consolidated report.
// Each tool run is a normal saved run (so the 24h cache applies and "Open run" works).
import { z } from 'zod'
import { askJson, clean, contextBlock } from '../claude'
import { getJob, NOT_APPLICABLE, registerJob, startRun, waitForRun } from '../runner'
import { compact, domainOf } from '../format'
import { countryName, handleFrom } from '../social'
import { isMock, mockBrandReport } from '../mock'
import type {
  AdvertiserLookupResult, BrandReport, BrandReportResult, BrandSource, GoogleAdsResult, MetaBrandResult, ProfileResult,
  ReviewsResult, Run, ScoreTile, SearchResult, SourceKey, ToolId,
} from '../types'

interface Input extends Record<string, unknown> {
  brand: string
  market: string
  pageId: string
  website: string
  instagram: string
  tiktok: string
  context: string
}

const SOURCE_NAMES: Record<SourceKey, string> = {
  reviews: 'Google Reviews', search: 'Google Search', meta: 'Meta ads', google: 'Google ads', instagram: 'Instagram', tiktok: 'TikTok',
}

/** Which tool run each source uses, given the inputs. null = skipped, with the reason. */
function plan(i: Input): { key: SourceKey; tool: ToolId; mode: string; input?: Record<string, unknown>; skip?: string }[] {
  const market = countryName(i.market)
  return [
    { key: 'reviews', tool: 'reviews', mode: 'scan', input: { query: i.brand, location: market, places: 5, brandMode: true, website: i.website, context: i.context } },
    { key: 'search', tool: 'search', mode: 'serp', input: { query: i.brand, location: market, pages: 1, brandMode: true, website: i.website, context: i.context } },
    i.pageId
      ? { key: 'meta', tool: 'ads', mode: 'meta-brand', input: { pageId: i.pageId, pageName: i.brand, country: i.market, context: i.context } }
      : { key: 'meta', tool: 'ads', mode: 'meta-brand', skip: 'no Facebook Page ID given' },
    i.website
      ? { key: 'google', tool: 'ads', mode: 'google-ads' } // advertiser is looked up first, see below
      : { key: 'google', tool: 'ads', mode: 'google-ads', skip: 'no website given' },
    i.instagram
      ? { key: 'instagram', tool: 'instagram', mode: 'profile', input: { handle: i.instagram, context: i.context } }
      : { key: 'instagram', tool: 'instagram', mode: 'profile', skip: 'no handle given' },
    i.tiktok
      ? { key: 'tiktok', tool: 'tiktok', mode: 'profile', input: { handle: i.tiktok, context: i.context } }
      : { key: 'tiktok', tool: 'tiktok', mode: 'profile', skip: 'no handle given' },
  ]
}

// ── Scorecard + digests from each tool's saved result ───────
function tile(key: SourceKey, run: Run, website?: string): { tile: ScoreTile; detail: string } | null {
  const base = { key, label: SOURCE_NAMES[key], runId: run.id, tool: run.tool }
  if (key === 'reviews') {
    const r = run.result as ReviewsResult
    const neg = r.keyThemes.filter(t => t.sentiment === 'negative').slice(0, 2).map(t => t.theme.toLowerCase())
    return {
      tile: { ...base, value: `${r.averageRating.toFixed(1)} ★`, sub: `${r.sentiment.negative}% negative${neg.length ? ` · mostly ${neg.join(', ')}` : ''}`, tone: r.averageRating >= 4.3 ? 'good' : r.averageRating < 3.8 ? 'bad' : 'warn' },
      detail: `${r.totalReviews} reviews · ${r.placesCount} location${r.placesCount === 1 ? '' : 's'}`,
    }
  }
  if (key === 'search') {
    const r = run.result as SearchResult
    const page1 = r.results.filter(x => x.type === 'organic' && x.page === 1).slice(0, 10)
    const dom = website ? domainOf(website).replace(/^www\./, '') : ''
    const owned = dom ? page1.filter(x => x.domain.endsWith(dom)).length : null
    return {
      tile: owned != null
        ? { ...base, label: 'Brand search', value: `${owned} of ${page1.length}`, sub: 'page-one results on their site', tone: owned >= 3 ? 'good' : owned === 0 ? 'bad' : 'warn' }
        : { ...base, label: 'Brand search', value: `${page1.length}`, sub: `page-one results · top: ${page1[0]?.domain ?? 'n/a'}` },
      detail: `${r.organicResults} results · ${r.paidResults} ads`,
    }
  }
  if (key === 'meta') {
    const r = run.result as MetaBrandResult
    const active = r.ads.filter(a => a.isActive).length
    const scored = r.ads.filter(a => a.roast)
    const avg = scored.length ? scored.reduce((s, a) => s + a.roast!.score, 0) / scored.length : null
    return {
      tile: { ...base, value: `${active} active`, sub: avg != null ? `ROAST avg ${avg.toFixed(1)}/10` : `${r.ads.length} unique ads`, tone: avg == null ? undefined : avg >= 7 ? 'good' : avg < 5 ? 'bad' : 'warn' },
      detail: `${r.ads.length} unique ads`,
    }
  }
  if (key === 'google') {
    const r = run.result as GoogleAdsResult
    const surfaces = [...new Set(r.ads.flatMap(a => a.surfaces))].map(s => s.toLowerCase())
    return {
      tile: { ...base, value: `${r.ads.length} ads`, sub: `${surfaces.slice(0, 2).join(' + ') || 'no surface data'} · ${r.ads.filter(a => a.isActive).length} active` },
      detail: `${r.advertiserName} · ${r.ads.length} ads`,
    }
  }
  const r = run.result as ProfileResult
  const strength = r.report.hookAnalysis.hookStrength
  const tone = strength === 'strong' ? 'good' : strength === 'weak' ? 'bad' : 'warn'
  return key === 'tiktok'
    ? { tile: { ...base, value: compact(r.stats.avgViews), sub: `avg views · hooks ${strength}`, tone }, detail: `@${r.handle} · ${r.posts.length} posts` }
    : { tile: { ...base, value: compact(r.stats.avgLikes), sub: `avg likes · hooks ${strength}`, tone }, detail: `@${r.handle} · ${r.posts.length} posts` }
}

/** Short text version of each tool's result for the synthesis prompt. Summaries, not raw data. */
function digest(key: SourceKey, run: Run, website?: string): string {
  if (key === 'reviews') {
    const r = run.result as ReviewsResult
    return `Average ${r.averageRating}★ across ${r.totalReviews} reviews from ${r.placesCount} location(s). Sentiment ${r.sentiment.positive}% positive / ${r.sentiment.negative}% negative.
Summary: ${r.executiveSummary}
Themes: ${r.keyThemes.map(t => `${t.theme} (${t.mentions}, ${t.sentiment})`).join('; ')}
Praise: ${r.topPros.join('; ')}
Complaints: ${r.topCons.join('; ')}
Quotes: ${r.notableQuotes.slice(0, 6).map(q => `"${clean(q.text, 200)}" (${q.rating}★)`).join(' | ')}`
  }
  if (key === 'search') {
    const r = run.result as SearchResult
    return `Brand-name Google search.${website ? ` Their website: ${domainOf(website)}.` : ''}
Summary: ${r.insights.executiveSummary}
Page one: ${r.results.filter(x => x.page === 1).map(x => `${x.type === 'paid' ? 'AD' : `#${x.position}`} ${x.domain}${x.aboutBrand === false ? ' [NOT about this brand]' : ''}: "${clean(x.title, 90)}"`).join(' | ')}
Results about the brand: ${r.results.filter(x => x.aboutBrand !== false).length} of ${r.results.length}. Ignore results marked NOT about this brand except as noise competing for the name.
Notes: ${r.insights.competitorInsights.join('; ')}`
  }
  if (key === 'meta') {
    const r = run.result as MetaBrandResult
    return `${r.ads.length} unique Meta ads, ${r.ads.filter(a => a.isActive).length} active. Keyword themes: ${r.themes.map(t => t.label).join(', ') || 'none'}.
Strategy read: ${r.summary.map(s => `${s.headline}: ${s.summary}`).join(' ')}
Ads: ${r.ads.slice(0, 20).map((a, i) => `[${i + 1}] ${a.format}, ${a.isActive ? 'active' : 'ended'}${a.daysRunning != null ? `, ${a.daysRunning}d` : ''}${a.roast ? `, ROAST ${a.roast.score}/10` : ''}: "${clean(a.headline, 80)}" ${clean(a.body, 140)} [CTA ${a.cta || 'none'}]`).join('\n')}`
  }
  if (key === 'google') {
    const r = run.result as GoogleAdsResult
    return `Advertiser ${r.advertiserName}: ${r.ads.length} Google ads, ${r.ads.filter(a => a.isActive).length} active in the last 30 days.
Strategy read: ${r.sections.map(s => `${s.headline}: ${s.summary}`).join(' ')}
Ads: ${r.ads.slice(0, 15).map(a => `${a.format} on ${a.surfaces.join('/') || '?'}: "${clean(a.headline, 80)}" ${clean(a.description, 120)}`).join(' | ')}`
  }
  const r = run.result as ProfileResult
  const rep = r.report
  const byId = new Map(r.posts.map(p => [p.id, p]))
  const top = r.topIds.map(id => byId.get(id)).filter(Boolean)
  return `@${r.handle}: ${r.posts.length} posts. Avg ${key === 'tiktok' ? `${r.stats.avgViews} views, ` : ''}${r.stats.avgLikes} likes, ${r.stats.avgComments} comments. Formats: ${r.stats.formats.map(f => `${f.format} ${f.count}`).join(', ')}.
Verdict: ${rep.strategistVerdict}
Pillars: ${rep.contentPillars.map(p => `${p.name} (${p.count})`).join(', ')}. Best format: ${rep.engagementPatterns.bestPerformingFormat}. ${rep.engagementPatterns.engagementInsight}
Hooks: ${rep.hookAnalysis.hookStrength}; ${rep.hookAnalysis.recommendation}
Top posts: ${top.map(p => `${p!.format}, ${p!.likes} likes${p!.views ? `, ${p!.views} views` : ''}: "${clean(p!.summary || p!.caption, 140)}"`).join(' | ')}`
}

const Report = z.object({
  headline: z.string().describe('The one thing that matters most about this brand, as a punchy sentence of at most 12 words'),
  headlineContext: z.string().describe('2-3 sentences with the specific evidence behind the headline, citing numbers'),
  findings: z
    .array(z.object({
      type: z.enum(['customers_vs_ads', 'organic_vs_paid', 'search_reputation', 'other']),
      title: z.string().describe('One-line finding'),
      body: z.string().describe('1-2 sentences with numbers'),
      evidence: z.array(z.object({ label: z.string().describe('e.g. "Reviews say", "Ads say", "Instagram top post"'), text: z.string() })).describe('0-2 short side-by-side pieces of evidence, quoting the data'),
    }))
    .describe('2-4 findings where one channel contradicts or under-uses another. Only use channels that have data.'),
  strengths: z.array(z.string()).describe('3-4 items'),
  weaknesses: z.array(z.string()).describe('3-4 items'),
  pitchAngles: z
    .array(z.object({ angle: z.string(), body: z.string().describe('2 sentences'), sources: z.array(z.enum(['reviews', 'search', 'meta', 'google', 'instagram', 'tiktok'])) }))
    .describe('3-4 angles where an agency doing paid media, content and creative could help, each backed by the listed sources'),
  actions: z
    .array(z.object({
      action: z.string().describe('Imperative, specific'),
      channel: z.enum(['reviews', 'search', 'meta', 'google', 'instagram', 'tiktok', 'website']),
      impact: z.enum(['high', 'medium', 'low']),
      effort: z.enum(['high', 'medium', 'low']),
      why: z.string().describe('Short evidence, under 12 words'),
    }))
    .describe('Exactly 5 actions, highest impact first'),
})

async function synthesise(input: Input, parts: { key: SourceKey; text: string }[], skipped: string[]): Promise<BrandReport> {
  return askJson(
    Report,
    `Write a consolidated brand report on "${input.brand}" (${countryName(input.market)}) for an agency's internal pitch prep.
${contextBlock(input.context)}
You have research from ${parts.length} tools.${skipped.length ? ` Not available: ${skipped.join('; ')}. Do not speculate about those channels.` : ''}

${parts.map(p => `=== ${SOURCE_NAMES[p.key].toUpperCase()} ===\n${p.text}`).join('\n\n')}

The value of this report is connecting channels: what customers value vs what the ads say, the best organic content vs what is promoted, what people see when they search the brand.
Cite concrete numbers and quotes from the research. Be direct and commercially minded. Do not invent data that is not above.`,
    {
      system: 'You are a senior strategist at a digital marketing agency (paid media, content, creative). You write sharp, evidence-led briefs that a team can pitch from.',
      maxTokens: 10000,
    },
  )
}

registerJob<Input, BrandReportResult>({
  tool: 'brand',
  mode: 'report',
  parse: raw => {
    const brand = String(raw.brand ?? '').trim()
    if (!brand) throw new Error('Enter the brand name.')
    const pageId = String(raw.pageId ?? '').replace(/\D/g, '')
    if (raw.pageId && String(raw.pageId).trim() && !pageId) throw new Error('The Facebook Page ID should be a number.')
    const handle = (v: unknown) => (String(v ?? '').trim() ? handleFrom(String(v)) : '')
    return {
      brand,
      market: String(raw.market ?? 'SG').toUpperCase(),
      pageId,
      website: domainOf(String(raw.website ?? '').trim()),
      instagram: handle(raw.instagram),
      tiktok: handle(raw.tiktok),
      context: String(raw.context ?? '').trim(),
    }
  },
  label: i => i.brand,
  sub: i => countryName(i.market),
  run: async (input, ctx) => {
    const steps = plan(input)
    const sources: BrandSource[] = steps.map(s => ({ key: s.key, name: SOURCE_NAMES[s.key], tool: s.tool, status: s.skip ? 'skipped' : 'waiting', reason: s.skip }))
    const result: BrandReportResult = { brand: input.brand, market: input.market, website: input.website || undefined, sources, scorecard: [] }
    const src = (k: SourceKey) => sources.find(s => s.key === k)!
    ctx.partial(result)

    // Start every tool at once. Each runs as its own saved run.
    const runIds = new Map<SourceKey, string>()
    const startOne = async (s: (typeof steps)[number]) => {
      const out = src(s.key)
      try {
        let toolInput = s.input
        if (s.key === 'google') {
          out.status = 'running'
          out.phase = `Finding ${input.website} on Google Ads Transparency Center`
          const look = await startRun('ads', 'google-advertisers', { domain: input.website, country: input.market })
          const done = await waitForRun(look.id)
          if (done.status === 'error') throw new Error(done.error)
          const top = (done.result as AdvertiserLookupResult).advertisers[0]
          if (!top) {
            out.status = 'skipped'
            out.reason = `no Google advertiser found for ${input.website}`
            return
          }
          toolInput = { advertiserId: top.advertiserId, advertiserName: top.advertiserName, country: input.market, context: input.context }
        }
        if (!getJob(s.tool, s.mode)) throw new Error('Tool not available')
        const { id } = await startRun(s.tool, s.mode, toolInput!)
        runIds.set(s.key, id)
        out.runId = id
        out.status = 'running'
      } catch (e) {
        out.status = 'error'
        out.reason = e instanceof Error ? e.message : String(e)
      }
    }
    await Promise.all(steps.filter(s => !s.skip).map(startOne))

    // Wait for them, updating the source tiles as each finishes.
    const active = sources.filter(s => s.status !== 'skipped')
    const runs = new Map<SourceKey, Run>()
    const report = () => {
      const done = active.filter(s => s.status === 'complete' || s.status === 'error' || s.status === 'skipped').length
      ctx.phase(`Running ${active.length} tools (${done} done)`, 5 + (done / Math.max(1, active.length)) * 75)
    }
    report()
    await Promise.all(
      active.map(async s => {
        const id = runIds.get(s.key)
        if (!id) return
        const poll = setInterval(async () => {
          const { getRun } = await import('../store')
          const live = await getRun(id)
          if (live?.status === 'running') {
            s.phase = live.phase
            s.progress = live.progress
          }
        }, 3000)
        try {
          const r = await waitForRun(id)
          if (r.status === 'complete' && r.result) {
            runs.set(s.key, r)
            const t = tile(s.key, r, input.website)
            s.status = 'complete'
            s.detail = t?.detail
            if (t) result.scorecard = [...result.scorecard.filter(x => x.key !== s.key), t.tile]
          } else if (r.error?.startsWith(NOT_APPLICABLE)) {
            s.status = 'skipped'
            s.reason = r.error.slice(NOT_APPLICABLE.length)
          } else {
            s.status = 'error'
            s.reason = r.error || 'failed'
          }
        } catch (e) {
          s.status = 'error'
          s.reason = e instanceof Error ? e.message : String(e)
        } finally {
          clearInterval(poll)
          s.phase = undefined
          report()
        }
      }),
    )

    const order: SourceKey[] = ['reviews', 'search', 'meta', 'google', 'instagram', 'tiktok']
    result.scorecard.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key))
    if (!runs.size) throw new Error('None of the tools returned data, so there is nothing to report on. Check the errors on each tool and try again.')

    // Write the report from the tool summaries.
    ctx.phase(`Writing the report from ${runs.size} tools`, 85)
    const skipped = sources.filter(s => s.status !== 'complete').map(s => `${s.name} (${s.reason || 'not run'})`)
    try {
      result.report = isMock()
        ? await mockBrandReport(input.brand)
        : await synthesise(input, [...runs.entries()].map(([key, r]) => ({ key, text: digest(key, r, input.website) })), skipped)
    } catch (e) {
      result.reportError = e instanceof Error ? e.message : String(e)
    }
    const included = sources.filter(s => s.status === 'complete').length
    return { result, headline: result.report ? `${result.report.headline} · ${included} of ${sources.length} tools` : `${included} tools ran · write-up failed` }
  },
})
