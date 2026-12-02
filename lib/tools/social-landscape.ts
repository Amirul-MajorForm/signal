// TikTok + Instagram "Landscape": what is working for a hashtag, keyword or account in one market.
// Ported from google-reviews (TikTok Analyser, Instagram Analyser).
// Every scraped item is saved with filter flags, so changing filters later is free, and
// "Re-analyse" re-runs only the Claude step on the filtered set (no new scrape).
import { z } from 'zod'
import { runActor, ScrapeError } from '../apify'
import { askJson, clean, contextBlock } from '../claude'
import { registerJob } from '../runner'
import { applyFilters, countryName, DEFAULT_FILTERS, detectQueryType, engagementRate, flagItem, handleFrom } from '../social'
import { compact } from '../format'
import { isMock, mockLandscapeItems } from '../mock'
import type { LandscapeResult, SocialFilters, SocialItem } from '../types'

type Platform = 'tiktok' | 'instagram'

interface Input extends Record<string, unknown> {
  query: string
  country: string
  context: string
  filters: SocialFilters
}

const Insight = z.object({
  summary: z.string().describe('2-3 sentences on what is working for this query'),
  topContentThemes: z.array(z.string()).describe('6-8 recurring themes or formats'),
  hookPatterns: z.array(z.string()).describe('5-7 opening hooks or caption styles used by high performers'),
  bestPostingPractices: z.array(z.string()).describe('4-6 notes on length, format, hashtags, sound, posting style'),
  contentGaps: z.array(z.string()).describe('4-6 angles or formats that are underused but could perform'),
  creatorLandscape: z.string().describe('1-2 sentences on who is posting: brands, creators, clinics'),
  engagementObservations: z.array(z.string()).describe('4-6 notes on what drives likes, comments and shares'),
  recommendedAngles: z.array(z.object({ angle: z.string(), rationale: z.string() })).describe('4-6 specific content angles'),
})

function parseInput(raw: Record<string, unknown>): Input {
  const query = String(raw.query ?? '').trim()
  if (!query) throw new Error('Enter a #hashtag, keyword or @account.')
  const f = (raw.filters as Partial<SocialFilters>) || {}
  return {
    query,
    country: String(raw.country ?? 'SG').toUpperCase(),
    context: String(raw.context ?? '').trim(),
    filters: { ...DEFAULT_FILTERS, ...f },
  }
}

function mapTikTok(item: Record<string, unknown>): Omit<SocialItem, 'local' | 'otherMarket' | 'nonLatin' | 'relevant'> {
  const author = (item.authorMeta as Record<string, unknown>) || {}
  const music = (item.musicMeta as Record<string, unknown>) || {}
  const video = (item.videoMeta as Record<string, unknown>) || {}
  const tags = ((item.hashtags as { name?: string; title?: string }[]) || []).map(h => String(h?.name ?? h?.title ?? '')).filter(Boolean)
  return {
    id: String(item.id ?? item.videoId ?? ''),
    url: String(item.webVideoUrl ?? item.videoUrl ?? item.url ?? ''),
    caption: String(item.text ?? item.description ?? ''),
    author: String(author.name ?? item.authorUsername ?? ''),
    authorName: String(author.nickName ?? author.name ?? ''),
    authorFollowers: Number(author.fans ?? author.followers ?? 0),
    format: 'video',
    duration: Number(video.duration ?? item.duration ?? 0),
    views: Number(item.playCount ?? item.views ?? 0),
    likes: Number(item.diggCount ?? item.likes ?? 0),
    comments: Number(item.commentCount ?? item.comments ?? 0),
    shares: Number(item.shareCount ?? item.shares ?? 0),
    hashtags: tags,
    music: String(music.musicName ?? music.title ?? ''),
    createdAt: String(item.createTimeISO ?? '').slice(0, 10),
    thumbnail: String(video.coverUrl ?? (item.covers as Record<string, unknown>)?.default ?? '') || undefined,
  }
}

function mapInstagram(item: Record<string, unknown>): Omit<SocialItem, 'local' | 'otherMarket' | 'nonLatin' | 'relevant'> {
  const owner = (item.owner as Record<string, unknown>) || {}
  const t = String(item.productType ?? item.type ?? '').toLowerCase()
  const format = t.includes('clip') || t.includes('reel') || t.includes('video') ? 'video' : t.includes('sidecar') || t.includes('carousel') || t.includes('album') ? 'carousel' : 'image'
  const shortCode = String(item.shortCode ?? item.shortcode ?? '')
  const tags = ((item.hashtags as (string | { name?: string })[]) || []).map(h => (typeof h === 'string' ? h : String(h?.name ?? ''))).filter(Boolean)
  return {
    id: String(item.id ?? shortCode),
    url: String(item.url ?? (shortCode ? `https://www.instagram.com/p/${shortCode}/` : '')),
    caption: String(item.caption ?? ''),
    author: String(item.ownerUsername ?? owner.username ?? ''),
    authorName: String(item.ownerFullName ?? owner.fullName ?? ''),
    authorFollowers: Number(owner.followersCount ?? 0),
    format,
    views: Number(item.videoViewCount ?? item.videoPlayCount ?? 0),
    likes: Math.max(0, Number(item.likesCount ?? 0)), // -1 when likes are hidden
    comments: Number(item.commentsCount ?? 0),
    shares: 0,
    hashtags: tags,
    location: item.locationName ? String(item.locationName) : undefined,
    createdAt: String(item.timestamp ?? '').slice(0, 10),
    thumbnail: String(item.displayUrl ?? item.thumbnailUrl ?? '') || undefined,
  }
}

async function scrape(platform: Platform, input: Input, onTick: (f: number) => void): Promise<SocialItem[]> {
  const type = detectQueryType(input.query)
  const term = handleFrom(input.query)
  const keyword = type === 'keyword' ? input.query : undefined
  if (isMock()) return mockLandscapeItems(platform, input.query).map(i => flagItem(i, input.country, keyword))

  if (platform === 'tiktok') {
    const actorInput: Record<string, unknown> = { resultsPerPage: 100, proxyCountryCode: input.country, shouldDownloadVideos: false, shouldDownloadCovers: false }
    if (type === 'profile') actorInput.profiles = [term]
    else if (type === 'hashtag') actorInput.hashtags = [term]
    else actorInput.searchQueries = [input.query]
    const { items } = await runActor<Record<string, unknown>>('clockworks~tiktok-scraper', actorInput, {
      timeoutMs: 300_000, limit: 150, label: 'TikTok scraper', onTick,
    })
    if (!items.length) throw new ScrapeError(`TikTok returned no videos for "${input.query}". Check the spelling, or try a hashtag instead of a keyword.`)
    return items.map(mapTikTok).filter(i => i.id).map(i => flagItem(i, input.country, keyword))
  }

  const url = type === 'profile' ? `https://www.instagram.com/${term}/` : `https://www.instagram.com/explore/tags/${encodeURIComponent(term.replace(/\s+/g, '').toLowerCase())}/`
  const { items } = await runActor<Record<string, unknown>>(
    'apify~instagram-scraper',
    { directUrls: [url], resultsType: 'posts', resultsLimit: 50, proxy: { useApifyProxy: true, apifyProxyGroups: ['RESIDENTIAL'], apifyProxyCountry: input.country } },
    { timeoutMs: 300_000, limit: 80, label: 'Instagram scraper', onTick },
  )
  const posts = items.filter(i => !i.error)
  if (!posts.length) {
    const msg = items[0]?.errorDescription || items[0]?.error
    throw new ScrapeError(`Instagram returned no posts for "${input.query}".${msg ? ` Apify says: "${String(msg).slice(0, 140)}".` : ''} Private accounts and very new hashtags return nothing.`)
  }
  return posts.map(mapInstagram).filter(i => i.id).map(i => flagItem(i, input.country, keyword))
}

async function analyse(platform: Platform, input: Input, items: SocialItem[]) {
  const sorted = [...items].sort((a, b) => (platform === 'tiktok' ? b.views - a.views : b.likes - a.likes)).slice(0, 25)
  const lines = sorted
    .map((v, i) => {
      const er = engagementRate(v)
      const stats = platform === 'tiktok'
        ? `${compact(v.views)} views | ${compact(v.likes)} likes | ${compact(v.comments)} comments | ${compact(v.shares)} shares | ER ${er ? er.toFixed(1) : 'n/a'}% | ${v.duration || '?'}s`
        : `${v.format} | ${compact(v.likes)} likes | ${compact(v.comments)} comments${v.views ? ` | ${compact(v.views)} views` : ''}`
      return `[${i + 1}] @${v.author} | ${stats}${v.local ? ' | LOCAL' : ''}
Caption: "${clean(v.caption, 300)}"
Hashtags: ${v.hashtags.slice(0, 8).map(h => '#' + h).join(' ')}${v.music ? `\nSound: ${clean(v.music, 80)}` : ''}${v.location ? `\nLocation: ${v.location}` : ''}`
    })
    .join('\n\n')
  const name = platform === 'tiktok' ? 'TikTok' : 'Instagram'
  return askJson(
    Insight,
    `You are a ${name} content strategist. Analyse ${items.length} ${name} ${platform === 'tiktok' ? 'videos' : 'posts'} for "${input.query}" (${detectQueryType(input.query)}), market: ${countryName(input.country)}.
${contextBlock(input.context)}
TOP ${sorted.length} BY ${platform === 'tiktok' ? 'VIEWS' : 'LIKES'}:
${lines}

Be specific: cite patterns you can see in these ${platform === 'tiktok' ? 'videos' : 'posts'}, not generic ${name} advice.
Focus on what separates the high performers from the rest.${platform === 'instagram' ? '\nhookPatterns here means caption openings and storytelling styles.' : ''}`,
  )
}

for (const platform of ['tiktok', 'instagram'] as const) {
  registerJob<Input, LandscapeResult>({
    tool: platform,
    mode: 'landscape',
    parse: parseInput,
    label: i => i.query,
    sub: i => `${countryName(i.country)} · ${detectQueryType(i.query)}`,
    cacheKey: i => `${i.query.toLowerCase()}|${i.country}|${i.context}`,
    run: async (input, ctx) => {
      const src = await ctx.source<LandscapeResult>()
      let items: SocialItem[]
      if (src) {
        ctx.phase('Re-using saved posts (no new scrape)', 30)
        items = src.items
      } else {
        ctx.phase(`Scraping ${platform === 'tiktok' ? 'TikTok' : 'Instagram'}`, 8)
        items = await scrape(platform, input, f => ctx.phase(`Scraping ${platform === 'tiktok' ? 'TikTok' : 'Instagram'}`, 8 + f * 50))
      }

      const usable = applyFilters(items, input.filters)
      if (!usable.length) {
        throw new ScrapeError(
          `${items.length} ${platform === 'tiktok' ? 'videos' : 'posts'} were scraped but none passed the filters` +
            (input.filters.localOnly ? ' (local only is on, try turning it off)' : '') + '.',
        )
      }
      ctx.phase(`Analysing ${usable.length} ${platform === 'tiktok' ? 'videos' : 'posts'} with Claude`, 65)
      const insights = isMock() ? (await import('../mock')).mockSocialInsight(input.query) : await analyse(platform, input, usable)

      const result: LandscapeResult = {
        platform,
        query: input.query,
        queryType: detectQueryType(input.query),
        country: input.country,
        items,
        analysedIds: usable.map(i => i.id),
        filtersUsed: input.filters,
        insights,
      }
      const local = usable.filter(i => i.local).length
      const reach = platform === 'tiktok' ? `${compact(usable.reduce((s, i) => s + i.views, 0))} views` : `${compact(usable.reduce((s, i) => s + i.likes, 0))} likes`
      return { result, headline: `${usable.length} of ${items.length} usable · ${local} local · ${reach}` }
    },
  })
}
