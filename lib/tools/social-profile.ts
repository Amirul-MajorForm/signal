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
    sub: () => 'Profile deep-dive',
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
        report,
        dataNote: scraped.note,
      }
      const reach = platform === 'tiktok' ? `${compact(result.stats.avgViews)} avg views` : `${compact(result.stats.avgLikes)} avg likes`
      return { result, headline: `${n} posts · ${reach} · hooks ${report.hookAnalysis.hookStrength}` }
    },
  })
}
