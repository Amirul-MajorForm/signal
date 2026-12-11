// TikTok + Instagram "Profile deep-dive": one account's content strategy in depth.
// Ported from tiktok-analysis and instagram-analysis (same report shape on both platforms).
import { z } from 'zod'
import { runActor, ScrapeError } from '../apify'
import { askJson, clean, contextBlock, FAST_MODEL } from '../claude'
import { registerJob } from '../runner'
import { handleFrom } from '../social'
import { compact } from '../format'
import { isMock, mockProfileResult } from '../mock'
import type { ProfilePost, ProfileResult } from '../types'

type Platform = 'tiktok' | 'instagram'

interface Input extends Record<string, unknown> {
  handle: string
  context: string
}

const Report = z.object({
  profileSnapshot: z.object({
    handle: z.string(),
    niche: z.string().describe('One line'),
    overallTone: z.string().describe('2-4 words'),
    aestheticSummary: z.string().describe('2 sentences on visual style and consistency'),
  }),
  contentPillars: z
    .array(z.object({
      name: z.string(),
      description: z.string(),
      frequency: z.string().describe('e.g. "12 of 50 posts" or "2x a week"'),
      count: z.number().describe('Estimated number of analysed posts in this pillar'),
      topPost: z.string().describe('Short description of the best post in this pillar'),
      strategicPurpose: z.string(),
    }))
    .describe('Exactly 5 pillars; counts roughly sum to the number of posts'),
  hookAnalysis: z.object({
    dominantHookTypes: z.array(z.string()),
    hookStrength: z.enum(['strong', 'moderate', 'weak']),
    bestHookExample: z.string(),
    weaknesses: z.array(z.string()),
    recommendation: z.string(),
  }),
  copyStrategy: z.object({
    avgCaptionLength: z.string(),
    writingStyle: z.string(),
    ctaUsage: z.string(),
    emojiUsage: z.string(),
    hashtagStrategy: z.string(),
    copyStrengths: z.array(z.string()),
    copyGaps: z.array(z.string()),
  }),
  engagementPatterns: z.object({
    bestPerformingFormat: z.string(),
    bestPerformingPillar: z.string(),
    engagementInsight: z.string().describe('2-3 sentences on what the audience responds to'),
  }),
  creativeOpportunities: z.array(z.object({ opportunity: z.string(), rationale: z.string(), howTo: z.string() })).describe('3-5 items'),
  paidAdPotential: z.object({
    topOrganicToTest: z.string(),
    suggestedAdFormats: z.array(z.string()),
    audienceSignals: z.string(),
    creativeAngle: z.string(),
  }),
  strategistVerdict: z.string().describe('3-4 direct sentences: strengths, and the single most important thing to fix'),
})

// Follow-up passes, kept separate from Report: one combined schema is too large for structured outputs.
const Assignments = z.object({
  postPillars: z
    .array(z.object({ post: z.number().describe('Post number N from "Post N"'), pillar: z.number().describe('0-based index into contentPillars') }))
    .describe('Assign EVERY post to exactly one content pillar. One entry per post.'),
})

const Positioning = z.object({
  positioning: z.object({
    xAxis: z.object({ low: z.string().describe('Left pole, 1-3 words'), high: z.string().describe('Right pole, 1-3 words') })
      .describe('The most meaningful strategic axis for this niche, e.g. Educational vs Entertaining'),
    yAxis: z.object({ low: z.string().describe('Bottom pole, 1-3 words'), high: z.string().describe('Top pole, 1-3 words') })
      .describe('A second, independent axis, e.g. Product-led vs Lifestyle-led'),
    quadrants: z.object({
      topLeft: z.string(), topRight: z.string(), bottomLeft: z.string(), bottomRight: z.string(),
    }).describe('A 1-3 word name for each quadrant'),
    pillars: z.array(z.object({ pillar: z.number(), x: z.number().describe('-1 to 1'), y: z.number().describe('-1 to 1') }))
      .describe('Where each content pillar sits. One entry per pillar.'),
    landscape: z.array(z.object({ label: z.string().describe('A type of player, 2-4 words, e.g. "Big F&B chains"'), x: z.number(), y: z.number() }))
      .describe('3-5 typical kinds of accounts competing in this niche, for context. Types, not named brands.'),
    whitespace: z.object({ quadrant: z.enum(['topLeft', 'topRight', 'bottomLeft', 'bottomRight']), why: z.string().describe('1 sentence') })
      .describe('The emptiest quadrant worth moving into'),
    summary: z.string().describe('1-2 sentences on where the account plays and where the space is crowded'),
  }),
  contentGaps: z
    .array(z.object({
      gap: z.string().describe('Short headline of what is missing'),
      evidence: z.string().describe('What in the posts shows the gap, with numbers'),
      idea: z.string().describe('One concrete content idea that fills it'),
      impact: z.enum(['high', 'medium', 'low']),
    }))
    .describe('3-5 gaps: topics, formats or audiences this account under-serves, highest impact first'),
})

const Annotations = z.object({
  posts: z.array(z.object({
    id: z.string(),
    captionTranslated: z.string().describe('English translation; unchanged if already English'),
    summary: z.string().describe('1-2 sentences on what this post is likely about'),
  })),
})

const score = (p: Pick<ProfilePost, 'likes' | 'comments' | 'shares'>) => p.likes + p.comments * 3 + p.shares * 2

async function scrapeTikTok(handle: string, onTick: (f: number) => void): Promise<Scraped> {
  const { items } = await runActor<Record<string, unknown>>(
    'clockworks~tiktok-scraper',
    { profiles: [handle], resultsPerPage: 50, shouldDownloadVideos: false, shouldDownloadCovers: false, shouldDownloadSubtitles: false },
    { timeoutMs: 240_000, limit: 60, label: 'TikTok profile scraper', onTick },
  )
  let posts = items.map((r, i): ProfilePost => {
    const vm = (r.videoMeta as Record<string, unknown>) || {}
    const p = {
      id: String(r.id ?? i),
      url: String(r.webVideoUrl ?? `https://www.tiktok.com/@${handle}`),
      caption: String(r.text ?? ''),
      format: (r.isSlideshow ? 'slideshow' : 'video'),
      date: r.createTimeISO ? String(r.createTimeISO).slice(0, 10) : r.createTime ? new Date(Number(r.createTime) * 1000).toISOString().slice(0, 10) : '',
      views: Number(r.playCount ?? 0),
      likes: Number(r.diggCount ?? 0),
      comments: Number(r.commentCount ?? 0),
      shares: Number(r.shareCount ?? 0),
      hashtags: ((r.hashtags as { name?: string }[]) || []).map(h => String(h?.name ?? '')).filter(Boolean),
      thumbnail: String(vm.coverUrl ?? vm.originalCoverUrl ?? '') || undefined,
      engagementScore: 0,
    }
    return { ...p, engagementScore: score(p) }
  })
  const author = (items[0]?.authorMeta as Record<string, unknown>) || {}
  let note: string | undefined

  // Regional accounts sometimes come back thin from Apify. Same RapidAPI fallback as tiktok-analysis.
  if (posts.length < 5 && process.env.RAPIDAPI_KEY) {
    const fb = await rapidApiTikTok(handle).catch(() => [])
    if (fb.length > posts.length) {
      posts = fb
      note = 'Posts came from the RapidAPI fallback because the main scraper returned too few.'
    }
  }
  return { posts, name: author.nickName ? String(author.nickName) : undefined, followers: author.fans ? Number(author.fans) : undefined, note }
}

async function rapidApiTikTok(handle: string): Promise<ProfilePost[]> {
  const headers = { 'x-rapidapi-host': 'tiktok-api23.p.rapidapi.com', 'x-rapidapi-key': process.env.RAPIDAPI_KEY! }
  const info = await (await fetch(`https://tiktok-api23.p.rapidapi.com/api/user/info?uniqueId=${encodeURIComponent(handle)}`, { headers })).json()
  const secUid = info?.data?.user?.secUid ?? info?.userInfo?.user?.secUid
  if (!secUid) return []
  const out: ProfilePost[] = []
  let cursor = '0'
  for (let page = 0; page < 3; page++) {
    const data = await (await fetch(`https://tiktok-api23.p.rapidapi.com/api/user/posts?secUid=${encodeURIComponent(secUid)}&count=20&cursor=${cursor}`, { headers })).json()
    const list = data?.data?.itemList ?? data?.itemList ?? []
    for (const it of list) {
      const p = {
        id: String(it.id),
        url: `https://www.tiktok.com/@${handle}/video/${it.id}`,
        caption: String(it.desc ?? ''),
        format: 'video',
        date: it.createTime ? new Date(it.createTime * 1000).toISOString().slice(0, 10) : '',
        views: Number(it.stats?.playCount ?? 0),
        likes: Number(it.stats?.diggCount ?? 0),
        comments: Number(it.stats?.commentCount ?? 0),
        shares: Number(it.stats?.shareCount ?? 0),
        hashtags: (it.textExtra ?? []).map((t: { hashtagName?: string }) => t.hashtagName ?? '').filter(Boolean),
        thumbnail: it.video?.cover,
        engagementScore: 0,
      }
      out.push({ ...p, engagementScore: score(p) })
    }
    cursor = String(data?.data?.cursor ?? data?.cursor ?? '0')
    if (!list.length || !(data?.data?.hasMore ?? data?.hasMore)) break
  }
  return out
}

interface Scraped { posts: ProfilePost[]; name?: string; followers?: number; note?: string }

async function scrapeInstagram(handle: string, onTick: (f: number) => void): Promise<Scraped> {
  const { items } = await runActor<Record<string, unknown>>(
    'apify~instagram-scraper',
    { directUrls: [`https://www.instagram.com/${handle}/`], resultsType: 'posts', resultsLimit: 50, addParentData: false },
    { timeoutMs: 240_000, limit: 60, label: 'Instagram profile scraper', onTick },
  )
  const posts = items.filter(i => !i.error).map((r, i): ProfilePost => {
    const t = String(r.productType ?? r.type ?? '').toLowerCase()
    const format = t.includes('clip') || t.includes('reel') ? 'reel' : t.includes('sidecar') || t.includes('carousel') ? 'carousel' : t.includes('video') ? 'video' : 'image'
    const p = {
      id: String(r.id ?? r.shortCode ?? i),
      url: String(r.url ?? (r.shortCode ? `https://www.instagram.com/p/${r.shortCode}/` : '')),
      caption: String(r.caption ?? ''),
      format,
      date: r.timestamp ? String(r.timestamp).slice(0, 10) : '',
      views: Number(r.videoViewCount ?? r.videoPlayCount ?? 0),
      likes: Math.max(0, Number(r.likesCount ?? 0)),
      comments: Number(r.commentsCount ?? 0),
      shares: 0,
      hashtags: ((r.hashtags as string[]) || []).filter(Boolean),
      thumbnail: String(r.displayUrl ?? r.thumbnailUrl ?? '') || undefined,
      videoUrl: r.videoUrl ? String(r.videoUrl) : undefined,
      engagementScore: 0,
    }
    return { ...p, engagementScore: p.likes + p.comments * 3 }
  })
  return { posts, name: items[0]?.ownerFullName ? String(items[0].ownerFullName) : undefined }
}

function postSummary(posts: ProfilePost[]) {
  return posts
    .map((p, i) => `Post ${i + 1} [${p.format.toUpperCase()}] ${p.date || 'unknown date'}
Caption: ${clean(p.caption, 350) || '(no caption)'}
Hashtags: ${p.hashtags.map(h => '#' + clean(h, 40)).join(' ') || 'none'}
Views: ${p.views || 'n/a'} | Likes: ${p.likes} | Comments: ${p.comments}${p.shares ? ` | Shares: ${p.shares}` : ''}`)
    .join('\n\n---\n\n')
}

for (const platform of ['tiktok', 'instagram'] as const) {
  const name = platform === 'tiktok' ? 'TikTok' : 'Instagram'
  registerJob<Input, ProfileResult>({
    tool: platform,
    mode: 'profile',
    parse: raw => {
      const handle = handleFrom(String(raw.handle ?? raw.query ?? ''))
      if (!handle || !/^[A-Za-z0-9._]{1,40}$/.test(handle)) throw new Error(`Enter ${platform === 'instagram' ? 'an' : 'a'} ${name} @username or profile URL.`)
      return { handle, context: String(raw.context ?? '').trim() }
    },
    label: i => `@${i.handle}`,
    sub: () => '',
    cacheKey: i => `${i.handle.toLowerCase()}|${i.context}`,
    run: async (input, ctx) => {
      if (isMock()) return mockProfileResult(platform, input.handle, ctx)
      ctx.phase(`Scraping @${input.handle}`, 8)
      const tick = (f: number) => ctx.phase(`Scraping @${input.handle}`, 8 + f * 47)
      const scraped: Scraped = platform === 'tiktok' ? await scrapeTikTok(input.handle, tick) : await scrapeInstagram(input.handle, tick)
      const posts = scraped.posts
      if (!posts.length) throw new ScrapeError(`No posts came back for @${input.handle}. The account may be private, new, or temporarily blocked. Check the handle and try again later.`)

      ctx.phase(`Analysing ${posts.length} posts with Claude`, 60)
      const thin = posts.length < 5 ? `\n\nWARNING: only ${posts.length} post(s) were scraped. Say so in strategistVerdict and keep recommendations proportionate.` : ''
      const report = await askJson(
        Report,
        `Analyse this ${name} profile (@${input.handle}${scraped.name ? `, ${clean(scraped.name, 80)}` : ''}) from its last ${posts.length} posts.
Return a structured, honest, commercially minded report. Reference actual captions, formats and numbers. contentPillars must have exactly 5 items.${thin}
${contextBlock(input.context)}
POSTS:
${postSummary(posts)}`,
        {
          system: `You are a senior creative strategist for short-form social content and paid social. You analyse ${name} accounts with the precision of a performance marketer and the eye of a creative director. Be specific and avoid platitudes.`,
          maxTokens: 12000,
        },
      )
      report.profileSnapshot.handle = `@${input.handle}`

      // Two follow-ups in parallel, built on the pillars above: which post belongs to which pillar,
      // and the positioning map + content gaps. If either fails, the report still loads without it.
      ctx.phase('Mapping pillars, positioning and gaps', 75)
      const pillarList = report.contentPillars.map((p, i) => `${i}. ${clean(p.name, 80)}: ${clean(p.description, 200)}`).join('\n')
      const system = `You are a senior creative strategist for short-form social content. Be specific and avoid platitudes.`
      const [assignRes, posRes] = await Promise.allSettled([
        askJson(
          Assignments,
          `These are the 5 content pillars of the ${name} account @${input.handle}:\n${pillarList}\n\nAssign EVERY post below to exactly one pillar (0-based index). One entry per post.\n\nPOSTS:\n${postSummary(posts)}`,
          { system, maxTokens: 4000, effort: 'low' },
        ),
        askJson(
          Positioning,
          `The ${name} account @${input.handle} (${clean(report.profileSnapshot.niche, 160)}) has these content pillars:\n${pillarList}\n
Strategist verdict: ${clean(report.strategistVerdict, 600)}
${contextBlock(input.context)}
1. Build a positioning map: pick two independent axes that matter most in this niche, name the four quadrants, place each pillar (by index), add 3-5 typical kinds of competing accounts for context (types, not named brands), and name the emptiest quadrant worth moving into.
2. List 3-5 content gaps this account under-serves, with evidence from the posts and one concrete idea each.

POSTS:
${postSummary(posts)}`,
          { system, maxTokens: 6000 },
        ),
      ])

      const nPillars = report.contentPillars.length
      const missing: string[] = []
      if (assignRes.status === 'fulfilled') {
        // Pillar per post, so shares are counted from real posts rather than estimated.
        for (const a of assignRes.value.postPillars) {
          const post = posts[a.post - 1]
          if (post && a.pillar >= 0 && a.pillar < nPillars) post.pillar = a.pillar
        }
      } else {
        console.warn('[profile] pillar assignment failed', assignRes.reason)
        missing.push('post-by-post pillar assignment')
      }
      let reportOut: ProfileResult['report'] = report
      if (posRes.status === 'fulfilled') {
        const clamp = (v: number) => Math.max(-1, Math.min(1, Number.isFinite(v) ? v : 0))
        const pos = posRes.value.positioning
        pos.pillars = pos.pillars.filter(p => p.pillar >= 0 && p.pillar < nPillars).map(p => ({ ...p, x: clamp(p.x), y: clamp(p.y) }))
        pos.landscape = pos.landscape.map(p => ({ ...p, x: clamp(p.x), y: clamp(p.y) }))
        reportOut = { ...report, positioning: pos, contentGaps: posRes.value.contentGaps }
      } else {
        console.warn('[profile] positioning failed', posRes.reason)
        missing.push('positioning map and content gaps')
      }
      const extrasNote = missing.length ? `Not generated this time: ${missing.join(' and ')}. Use Run fresh to try again.` : undefined

      const sorted = [...posts].sort((a, b) => b.engagementScore - a.engagementScore)
      const top = sorted.slice(0, 3)
      const worst = sorted.length > 3 ? sorted.slice(-3).reverse() : []

      // Translate and summarise the best and worst posts with the fast model (as tiktok-analysis did).
      ctx.phase('Summarising top and bottom posts', 88)
      try {
        const ann = await askJson(
          Annotations,
          `For each ${name} post, give an English translation of the caption and a 1-2 sentence summary of what it is likely about.\n\n` +
            [...top, ...worst].map(p => `id:${p.id} | caption: ${clean(p.caption, 220)} | hashtags: ${p.hashtags.slice(0, 5).join(' ')}`).join('\n'),
          { model: FAST_MODEL, maxTokens: 3000, effort: 'low' },
        )
        const byId = new Map(ann.posts.map(a => [a.id, a]))
        for (const p of posts) {
          const a = byId.get(p.id)
          if (a) Object.assign(p, { captionTranslated: a.captionTranslated, summary: a.summary })
        }
      } catch (e) {
        console.warn('[profile] annotation step failed, continuing', e)
      }

      const n = posts.length
      const avg = (k: 'views' | 'likes' | 'comments' | 'shares') => Math.round(posts.reduce((s, p) => s + p[k], 0) / n)
      const formats = [...posts.reduce((m, p) => m.set(p.format, (m.get(p.format) || 0) + 1), new Map<string, number>())]
        .map(([format, count]) => ({ format, count }))
        .sort((a, b) => b.count - a.count)

      const result: ProfileResult = {
        platform,
        handle: input.handle,
        displayName: scraped.name,
        followers: scraped.followers,
        posts,
        stats: { postsAnalysed: n, avgViews: avg('views'), avgLikes: avg('likes'), avgComments: avg('comments'), avgShares: avg('shares'), formats },
        topIds: top.map(p => p.id),
        worstIds: worst.map(p => p.id),
        report: reportOut,
        dataNote: [scraped.note, extrasNote].filter(Boolean).join(' ') || undefined,
      }
      const reach = platform === 'tiktok' ? `${compact(result.stats.avgViews)} avg views` : `${compact(result.stats.avgLikes)} avg likes`
      return { result, headline: `${n} posts · ${reach} · hooks ${report.hookAnalysis.hookStrength}` }
    },
  })
}
