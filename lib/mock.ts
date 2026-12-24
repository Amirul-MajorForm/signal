// Demo data for USE_MOCK=true: lets the UI be tested end to end without Apify or Claude credit.
import type { JobContext } from './runner'
import type {
  AdvertiserLookupResult, GoogleAdsResult, MetaAd, MetaBrandResult, MetaCategoryResult, MetaPageSummary,
  ProfileResult, ReviewsResult, SearchResult, SerpResult, SocialInsight, SocialItem, TrendsResult,
} from './types'

export const isMock = () => process.env.USE_MOCK === 'true'

// Demo thumbnails: soft gradient cards with a hook line, so screenshots look like real content.
const PALETTES = [['#f6d5c8', '#e8a598'], ['#d9e4f5', '#9db4e0'], ['#f3e6d0', '#d9b88a'], ['#dcefe4', '#93c9aa'], ['#ecdcf3', '#bf9ad6'], ['#f9e3e3', '#e9a1a8'], ['#e2e8f0', '#94a3b8'], ['#fdf0d5', '#f2c46d']]
const HOOKS = ['Day 1 vs Day 14', 'Is it painful?', 'What I paid', '3 things nobody tells you', 'GRWM: appointment day', 'Doctor explains', 'Myth vs fact', 'Before / after', 'My honest review']
function esc(t: string) { return t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;') }
export function demoThumb(i: number, text: string, shape: 'tall' | 'square' | 'wide' = 'tall'): string {
  const [w, h] = shape === 'tall' ? [400, 500] : shape === 'square' ? [400, 400] : [480, 300]
  const [a, b] = PALETTES[i % PALETTES.length]
  const words = text.split(' ')
  const lines: string[] = []
  for (const wd of words) {
    const last = lines[lines.length - 1]
    if (last && (last + ' ' + wd).length <= 16) lines[lines.length - 1] = last + ' ' + wd
    else lines.push(wd)
  }
  const fs = shape === 'wide' ? 30 : 38
  const y0 = h / 2 - ((lines.length - 1) * fs * 1.15) / 2
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs>
<rect width="${w}" height="${h}" fill="url(#g)"/>
<circle cx="${w * 0.82}" cy="${h * 0.2}" r="${w * 0.28}" fill="#fff" opacity="0.22"/>
<circle cx="${w * 0.12}" cy="${h * 0.9}" r="${w * 0.22}" fill="#fff" opacity="0.18"/>
${lines.map((l, k) => `<text x="${w / 2}" y="${y0 + k * fs * 1.15}" text-anchor="middle" dominant-baseline="middle" font-family="Helvetica, Arial, sans-serif" font-weight="700" font-size="${fs}" fill="#1f2937">${esc(l)}</text>`).join('')}
</svg>`
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`
}

export function demoSearchAd(i: number, title: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="300" viewBox="0 0 480 300">
<rect width="480" height="300" fill="#ffffff"/><rect x="0.5" y="0.5" width="479" height="299" fill="none" stroke="#e2e8f0"/>
<text x="28" y="70" font-family="Arial" font-size="15" fill="#202124" font-weight="700">Sponsored</text>
<text x="28" y="98" font-family="Arial" font-size="15" fill="#4d5156">lumiere.sg/treatments</text>
<text x="28" y="140" font-family="Arial" font-size="24" fill="#1a0dab">${esc(title)}</text>
<text x="28" y="180" font-family="Arial" font-size="15" fill="#4d5156">MOH-licensed doctors. Natural results with</text>
<text x="28" y="204" font-family="Arial" font-size="15" fill="#4d5156">no downtime. Book online in 60 seconds.</text>
<rect x="28" y="232" width="${90 + (i % 3) * 10}" height="30" rx="15" fill="#e8f0fe"/><text x="${28 + (90 + (i % 3) * 10) / 2}" y="252" text-anchor="middle" font-family="Arial" font-size="13" fill="#1a73e8">Book now</text>
</svg>`
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`
}

let seed = 7
const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)]
const between = (lo: number, hi: number) => Math.round(lo + rnd() * (hi - lo))
const wait = (ms: number) => new Promise(r => setTimeout(r, ms))

async function fakeProgress(ctx: JobContext | undefined, scrape: string, analyse: string) {
  if (!ctx) return
  ctx.phase(scrape, 15); await wait(900)
  ctx.phase(scrape, 45); await wait(900)
  ctx.phase(analyse, 70); await wait(1200)
  ctx.phase(analyse, 92); await wait(500)
}

// ── Reviews ──────────────────────────────────────────────────
const PLACES = ['Lumière Aesthetics', 'The Skin Studio', 'Orchard Laser Clinic', 'Radiance Medical', 'Glow Atelier', 'Novena Skin Centre']
const REVIEW_TEXTS: [number, string, string[]][] = [
  [5, 'Dr Tan explained every step and the results after two weeks were noticeable. Pain was manageable with the numbing cream.', ['Results', 'Doctor expertise', 'Pain']],
  [5, 'Very clean clinic, staff were warm and never pushy about packages. Booking was easy on WhatsApp.', ['Staff', 'No hard selling', 'Booking']],
  [4, 'Good results but the price is on the higher side compared to other clinics in town. Worth it for the doctor though.', ['Price', 'Results', 'Doctor expertise']],
  [2, 'Waited 45 minutes past my appointment time and the consult felt rushed. Results were okay.', ['Wait time', 'Consult quality']],
  [5, 'I was nervous about the pain but it was much better than expected. Skin looks tighter and my friends noticed.', ['Pain', 'Results']],
  [3, 'Treatment was fine but they kept recommending add-ons. Felt a bit like a sales pitch.', ['No hard selling', 'Price']],
  [5, 'Honest doctor who told me I did not need the more expensive option. Will be back.', ['Doctor expertise', 'No hard selling']],
  [1, 'Bruising lasted a week and follow-up care was poor. Nobody called to check on me.', ['Aftercare', 'Pain']],
  [4, 'Results are subtle but natural. I appreciated the before and after photos they took.', ['Results', 'Consult quality']],
  [5, 'Transparent pricing, no hidden charges, and the aftercare instructions were very clear.', ['Price', 'Aftercare']],
]

export async function mockReviewsResult(input: { query: string; location: string }, ctx?: JobContext) {
  await fakeProgress(ctx, 'Scraping Google Maps reviews', 'Analysing reviews with Claude')
  seed = 11
  const reviews = Array.from({ length: 48 }, (_, i) => {
    const [rating, text, themes] = REVIEW_TEXTS[i % REVIEW_TEXTS.length]
    return {
      author: pick(['Rachel L.', 'Wei Ming', 'Priya S.', 'Jason T.', 'Hui Min', 'Sarah K.', 'Daniel O.', 'Mei Ling']),
      rating, text, themes,
      date: `2026-${String(between(1, 11)).padStart(2, '0')}-${String(between(1, 28)).padStart(2, '0')}`,
      place: PLACES[i % PLACES.length],
      url: 'https://maps.google.com',
      sentiment: (rating >= 4 ? 'positive' : rating <= 2 ? 'negative' : 'neutral') as 'positive' | 'neutral' | 'negative',
    }
  })
  const counts = [1, 2, 3, 4, 5].map(s => reviews.filter(r => r.rating === s).length)
  const result: ReviewsResult = {
    query: input.query, location: input.location, totalReviews: reviews.length, placesCount: PLACES.length,
    averageRating: Math.round((reviews.reduce((s, r) => s + r.rating, 0) / reviews.length) * 10) / 10,
    ratingDistribution: [5, 4, 3, 2, 1].map(stars => ({ stars, count: counts[stars - 1], pct: Math.round((counts[stars - 1] / reviews.length) * 100) })),
    sentiment: { positive: 68, neutral: 14, negative: 18 },
    executiveSummary: `Patients searching for ${input.query} in ${input.location} reward clinics where the doctor explains the process honestly and results look natural. The biggest drivers of negative reviews are long waits, add-on upselling and weak aftercare, not the treatment outcome itself.`,
    topPros: ['Doctor explains every step', 'Natural-looking results', 'Pain better than expected', 'Clean, calm clinic', 'Transparent pricing', 'Easy WhatsApp booking'],
    topCons: ['Long waits past appointment time', 'Pushy add-on recommendations', 'Rushed consultations', 'Poor follow-up after bruising', 'Higher price than competitors', 'Results slower than expected'],
    keyThemes: [
      { theme: 'Results', mentions: 19, sentiment: 'positive' }, { theme: 'Doctor expertise', mentions: 14, sentiment: 'positive' },
      { theme: 'Pain', mentions: 11, sentiment: 'neutral' }, { theme: 'No hard selling', mentions: 10, sentiment: 'neutral' },
      { theme: 'Price', mentions: 9, sentiment: 'neutral' }, { theme: 'Wait time', mentions: 5, sentiment: 'negative' },
      { theme: 'Aftercare', mentions: 8, sentiment: 'negative' }, { theme: 'Staff', mentions: 5, sentiment: 'positive' },
    ],
    pitchAngles: [
      { angle: 'Lead with an honest doctor, not a package', supporting: 'The most enthusiastic reviews mention a doctor who talked them out of the expensive option.', quote: 'Honest doctor who told me I did not need the more expensive option.' },
      { angle: 'Name the pain objection and answer it', supporting: 'Pain is the most common fear in reviews, and most patients say it was better than expected.', quote: 'It was much better than expected.' },
      { angle: 'Own aftercare as a differentiator', supporting: 'Every 1-star review is about what happened after the treatment. A follow-up call is cheap proof.' },
      { angle: 'Show natural results with real photos', supporting: 'Reviewers value subtle, natural results and before/after documentation.' },
    ],
    notableQuotes: [
      { text: 'Honest doctor who told me I did not need the more expensive option. Will be back.', rating: 5, author: 'Priya S.' },
      { text: 'I was nervous about the pain but it was much better than expected.', rating: 5, author: 'Hui Min' },
      { text: 'Bruising lasted a week and follow-up care was poor. Nobody called to check on me.', rating: 1, author: 'Jason T.' },
      { text: 'Treatment was fine but they kept recommending add-ons.', rating: 3, author: 'Sarah K.' },
      { text: 'Transparent pricing, no hidden charges, and the aftercare instructions were very clear.', rating: 5, author: 'Mei Ling' },
      { text: 'Waited 45 minutes past my appointment time and the consult felt rushed.', rating: 2, author: 'Daniel O.' },
    ],
    reviews, rawCount: 63,
  }
  return { result, headline: `${reviews.length} reviews · ${result.averageRating.toFixed(1)} avg · 68% positive` }
}

// ── Search ───────────────────────────────────────────────────
export async function mockSearchResult(input: { query: string; location: string; brandMode?: boolean; website?: string }, ctx?: JobContext) {
  await fakeProgress(ctx, 'Scraping Google results', 'Mapping results with Claude')
  const domains = ['healthline.com', 'lumiere-aesthetics.sg', 'reddit.com', 'skinstudio.sg', 'straitstimes.com', 'radiance.com.sg', 'youtube.com', 'dermnetnz.org']
  const results: SerpResult[] = Array.from({ length: 30 }, (_, i) => {
    const domain = domains[i % domains.length]
    return {
      title: [`${input.query}: cost, results and recovery`, `Is ${input.query} worth it? Honest review`, `${input.query} ${input.location} | Book a consult`, `What to expect from ${input.query}`][i % 4],
      url: `https://${domain}/${input.query.replace(/\s+/g, '-')}-${i}`,
      description: 'Learn about price ranges, how many sessions you need, side effects and how long results last. Doctor-reviewed guide.',
      position: (i % 10) + 1, type: i % 11 === 3 ? 'paid' : 'organic', domain, page: Math.floor(i / 10) + 1,
    }
  })
  if (input.brandMode) results.forEach(r => (r.aboutBrand = !['healthline.com', 'dermnetnz.org', 'youtube.com'].includes(r.domain)))
  const result: SearchResult = {
    query: input.query, location: input.location, brandMode: input.brandMode || undefined, website: input.website || undefined, totalResults: results.length,
    organicResults: results.filter(r => r.type === 'organic').length, paidResults: results.filter(r => r.type === 'paid').length,
    insights: {
      executiveSummary: `Page one for "${input.query}" is split between clinic service pages and health publishers. Clinics compete on price-led titles, while publishers win the informational queries about pain, sessions and longevity.`,
      searchIntent: 'Mostly research intent: people comparing cost and whether results justify it before booking.',
      dominantThemes: [
        { theme: 'Price', count: 11, sentiment: 'neutral' }, { theme: 'Results and longevity', count: 9, sentiment: 'positive' },
        { theme: 'Pain and downtime', count: 6, sentiment: 'negative' }, { theme: 'Doctor credentials', count: 4, sentiment: 'positive' },
      ],
      topDomains: [
        { domain: 'healthline.com', count: 4, type: 'publisher' }, { domain: 'lumiere-aesthetics.sg', count: 4, type: 'clinic' },
        { domain: 'reddit.com', count: 4, type: 'forum' }, { domain: 'skinstudio.sg', count: 4, type: 'clinic' },
      ],
      contentGaps: ['No clinic shows a transparent per-session price table', 'No local patient video testimonials rank', 'Nobody compares this treatment with its main alternative', 'Recovery timelines are vague everywhere'],
      positioningAngles: [
        { angle: 'The transparent-price clinic', supporting: 'Every clinic title says "affordable" but none show prices. A price table would stand out.', evidence: 'lumiere-aesthetics.sg, skinstudio.sg' },
        { angle: 'Answer the Reddit questions on your own site', supporting: 'Reddit threads rank because people want unfiltered answers about pain and longevity.' },
        { angle: 'Day-by-day recovery guide', supporting: 'Downtime questions are answered by overseas publishers, not local clinics.' },
      ],
      keyTakeaways: ['Clinic pages win commercial queries, publishers win informational ones', 'Two Reddit threads rank on page one', 'Only one advertiser bids on the exact term', 'Titles lean heavily on "affordable"', 'No video results on page one', 'Local news coverage is outdated'],
      competitorInsights: ['Lumière ranks with a long FAQ page', 'Skin Studio wins with location-specific titles', 'Healthline dominates "what to expect" content', 'Reddit outranks most clinics for "worth it" queries'],
    },
    results,
  }
  return { result, headline: `${result.organicResults} organic · ${result.paidResults} paid · ${domains.length} domains` }
}

// ── Social ───────────────────────────────────────────────────
const CAPTIONS = [
  'POV: you finally tried {q} and the results are unreal #singapore #sgbeauty #{t}',
  '3 things nobody tells you before {q} ✨ #{t} #skincare #sg',
  'Day 1 vs Day 14 of {q}. Swipe for the before and after #{t} #glowup',
  'Doctor explains: is {q} painful? #{t} #askthedoctor #singapore',
  'My honest {q} experience in Kuala Lumpur #malaysia #{t}',
  'Price breakdown: how much I paid for {q} #{t} #sgdeals',
  '{q} 后的效果真的很好，推荐给大家 #{t}',
  'Get ready with me for my {q} appointment #{t} #grwm',
  'Stop wasting money on the wrong treatment, watch this first #{t} #skintips',
]

export function mockLandscapeItems(platform: 'tiktok' | 'instagram', query: string): Omit<SocialItem, 'local' | 'otherMarket' | 'nonLatin' | 'relevant'>[] {
  seed = platform === 'tiktok' ? 21 : 33
  const q = query.replace(/^[#@]/, '')
  const t = q.replace(/\s+/g, '').toLowerCase()
  return Array.from({ length: platform === 'tiktok' ? 64 : 42 }, (_, i) => {
    const views = platform === 'tiktok' ? between(2_000, 1_800_000) : rnd() > 0.5 ? between(1_000, 300_000) : 0
    const likes = Math.round((views || between(2000, 40000)) * (0.02 + rnd() * 0.08))
    return {
      id: `${platform}-${i}`,
      url: platform === 'tiktok' ? `https://www.tiktok.com/@creator${i}/video/${7000000 + i}` : `https://www.instagram.com/p/MOCK${i}/`,
      caption: CAPTIONS[i % CAPTIONS.length].replace('{q}', q).replace(/\{t\}/g, t),
      author: pick(['glowwithmel', 'drsarahskin', 'sgbeautydiary', 'lumiere.sg', 'klskinclub', 'theskinlab', 'honestbeautysg']),
      authorName: '',
      authorFollowers: platform === 'tiktok' ? between(1_000, 500_000) : 0,
      format: platform === 'tiktok' ? 'video' : pick(['image', 'video', 'carousel']),
      duration: platform === 'tiktok' ? between(8, 95) : undefined,
      views, likes,
      comments: Math.round(likes * (0.01 + rnd() * 0.05)),
      shares: platform === 'tiktok' ? Math.round(likes * rnd() * 0.1) : 0,
      hashtags: [t, ...(CAPTIONS[i % CAPTIONS.length].match(/#(\w+)/g) || []).map(h => h.slice(1)).filter(h => h !== '{t}' && h !== t)],
      music: platform === 'tiktok' ? pick(['original sound', 'Espresso - Sabrina Carpenter', 'APT. - ROSÉ']) : undefined,
      createdAt: `2026-${String(between(6, 11)).padStart(2, '0')}-${String(between(1, 28)).padStart(2, '0')}`,
      thumbnail: demoThumb(i, HOOKS[i % HOOKS.length], platform === 'tiktok' ? 'tall' : 'square'),
    }
  })
}

export function mockSocialInsight(query: string): SocialInsight {
  return {
    summary: `Educational, doctor-led content about ${query} outperforms glossy clinic promos. Before/after reveals and "what nobody tells you" hooks drive the highest view counts, and price transparency posts get the most comments.`,
    topContentThemes: ['Before/after reveals', 'Doctor Q&A', 'Price breakdowns', 'Honest first-person reviews', 'Myth-busting', 'GRWM for appointments'],
    hookPatterns: ['"POV: you finally tried..."', '"3 things nobody tells you..."', '"Is it painful?" asked on screen in the first second', '"Stop wasting money on..."', 'Day 1 vs Day 14 split screen'],
    bestPostingPractices: ['Top videos run 15-35 seconds', 'Two or three niche hashtags beat long hashtag lists', 'Trending sounds help reach but original voiceover drives saves', 'Captions that ask a question get 2x comments'],
    contentGaps: ['Recovery day-by-day vlogs', 'Comparisons with alternative treatments', 'Patient stories from men', 'Clear price ranges from clinics themselves'],
    creatorLandscape: 'Mostly beauty creators and a handful of doctors; clinics post but rarely reach the top 25.',
    engagementObservations: ['Comments spike when price is mentioned', 'Doctor-on-camera posts get the most shares', 'Glossy brand edits get views but low saves', 'Local signals (SG slang, places) lift comments'],
    recommendedAngles: [
      { angle: '"What I paid" honest breakdown', rationale: 'Price posts drive the most comments and no clinic owns this format.' },
      { angle: 'Doctor answers the top 3 fears', rationale: 'Doctor-on-camera content is the most shared and builds trust.' },
      { angle: '14-day recovery diary', rationale: 'Downtime is a common question and nobody documents it day by day.' },
      { angle: 'Myth vs fact in 20 seconds', rationale: 'Short myth-busting clips sit among the highest ER videos.' },
    ],
  }
}

export async function mockProfileResult(platform: 'tiktok' | 'instagram', handle: string, ctx?: JobContext) {
  await fakeProgress(ctx, `Scraping @${handle}`, 'Analysing posts with Claude')
  seed = 5
  // Pillar per post (counts 9/7/6/5/3), shuffled, with captions and thumbnails that fit each pillar.
  const PILLAR_POSTS: [string, string][][] = [
    [['Is it painful? Our doctor answers', 'Doctor explains'], ['3 things to know before your first facial', '3 things to know'], ['Myth vs fact: do facials cause breakouts?', 'Myth vs fact']],
    [['Day 1 vs Day 14 after our signature facial', 'Day 1 vs Day 14'], ['Before / after: 3 sessions of laser toning', 'Before / after']],
    [['December bundle: 20% off first visit', '20% off December'], ['Last 5 slots this week', 'Last 5 slots']],
    [['Meet our nurses, the hands behind your glow', 'Meet the team'], ['A morning at the clinic', 'Behind the scenes']],
    [['GRWM: appointment day', 'GRWM'], ['POV: your skin after the holidays', 'POV: holiday skin']],
  ]
  const pillarOf = [...Array(9).fill(0), ...Array(7).fill(1), ...Array(6).fill(2), ...Array(5).fill(3), ...Array(3).fill(4)]
  for (let i = pillarOf.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [pillarOf[i], pillarOf[j]] = [pillarOf[j], pillarOf[i]] }
  const BOOST = [2.2, 1.6, 0.5, 1.0, 0.8] // explainers and results do best, promos least
  const posts = Array.from({ length: 30 }, (_, i) => {
    const pillar = pillarOf[i]
    const [caption, hook] = PILLAR_POSTS[pillar][i % PILLAR_POSTS[pillar].length]
    const views = platform === 'tiktok' ? Math.round(between(3000, 160000) * BOOST[pillar]) : 0
    const likes = Math.round(between(300, 5000) * BOOST[pillar])
    const comments = Math.round(between(8, 180) * BOOST[pillar])
    const shares = platform === 'tiktok' ? Math.round(between(0, 400) * BOOST[pillar]) : 0
    return {
      id: `p${i}`, url: '#', caption: `${caption} #skincare #singapore`, pillar,
      format: platform === 'tiktok' ? 'video' : pick(['reel', 'carousel', 'image']), date: `2026-${String(between(7, 11)).padStart(2, '0')}-${String(between(1, 28)).padStart(2, '0')}`,
      views, likes, comments, shares, hashtags: ['skincare', 'singapore', 'facial'], engagementScore: likes + comments * 3 + shares * 2,
      summary: 'A short clip showing the treatment room and the result, voiced by the clinic doctor.',
      thumbnail: demoThumb(pillar * 2 + (i % 2), hook, platform === 'tiktok' ? 'tall' : 'square'),
    }
  })
  const sorted = [...posts].sort((a, b) => b.engagementScore - a.engagementScore)
  const n = posts.length
  const avg = (k: 'views' | 'likes' | 'comments' | 'shares') => Math.round(posts.reduce((s, p) => s + p[k], 0) / n)
  const result: ProfileResult = {
    platform, handle, displayName: 'Demo Clinic', followers: platform === 'tiktok' ? 48200 : undefined, posts,
    stats: { postsAnalysed: n, avgViews: avg('views'), avgLikes: avg('likes'), avgComments: avg('comments'), avgShares: avg('shares'), formats: [{ format: posts[0].format, count: n }] },
    topIds: sorted.slice(0, 3).map(p => p.id), worstIds: sorted.slice(-3).reverse().map(p => p.id),
    report: {
      profileSnapshot: { handle: `@${handle}`, niche: 'Aesthetic clinic, non-invasive skin treatments', overallTone: 'Warm, clinical', aestheticSummary: 'Clean white treatment rooms and soft daylight. Consistent but rarely shows faces.' },
      contentPillars: [
        { name: 'Treatment explainers', description: 'Doctor walks through a procedure', frequency: '9 of 30 posts', count: 9, topPost: 'Is it painful? doctor answers', strategicPurpose: 'Builds trust and handles objections' },
        { name: 'Before / after', description: 'Results reveals', frequency: '7 of 30 posts', count: 7, topPost: 'Day 1 vs Day 14 reveal', strategicPurpose: 'Proof of outcome' },
        { name: 'Promotions', description: 'Monthly offers', frequency: '6 of 30 posts', count: 6, topPost: 'November bundle', strategicPurpose: 'Drives bookings' },
        { name: 'Behind the scenes', description: 'Team and clinic life', frequency: '5 of 30 posts', count: 5, topPost: 'Meet the nurses', strategicPurpose: 'Humanises the brand' },
        { name: 'Trends', description: 'Trending sounds and memes', frequency: '3 of 30 posts', count: 3, topPost: 'GRWM for an appointment', strategicPurpose: 'Reach' },
      ],
      hookAnalysis: { dominantHookTypes: ['Question', 'POV', 'Result-first'], hookStrength: 'moderate', bestHookExample: '"Is it painful? Let our doctor answer."', weaknesses: ['Promo posts open on the logo', 'First second is often silent'], recommendation: 'Open on the patient question or the result, never the logo.' },
      copyStrategy: { avgCaptionLength: 'Short', writingStyle: 'Friendly and clinical', ctaUsage: 'Book via link in bio on most posts', emojiUsage: 'Moderate', hashtagStrategy: '3-5 niche tags', copyStrengths: ['Clear CTAs', 'Plain language'], copyGaps: ['No prices', 'Rarely asks a question'] },
      engagementPatterns: { bestPerformingFormat: 'Doctor-on-camera video', bestPerformingPillar: 'Treatment explainers', engagementInsight: 'The audience responds to the doctor answering fears. Promotions get reach but few comments.' },
      creativeOpportunities: [
        { opportunity: 'Price transparency series', rationale: 'Price questions dominate comments', howTo: 'One 20s video per treatment with a range and what changes the price.' },
        { opportunity: 'Patient voice', rationale: 'No patient testimonials in the last 30 posts', howTo: 'Short selfie clips from consenting patients at day 14.' },
        { opportunity: 'Myth vs fact', rationale: 'Explainers win but run long', howTo: '15s split-screen myth/fact format.' },
      ],
      paidAdPotential: { topOrganicToTest: '"Is it painful?" doctor explainer', suggestedAdFormats: ['9:16 video', 'Carousel with before/after'], audienceSignals: 'Women 25-40 researching first treatment', creativeAngle: 'Honest doctor answers your biggest fear' },
      strategistVerdict: 'The doctor is the strongest asset on this account and should front more content. Promotions are over-weighted for the engagement they return. The single fix: open every video on the patient question, not the brand.',
      positioning: {
        xAxis: { low: 'Educational', high: 'Promotional' },
        yAxis: { low: 'Clinical', high: 'Lifestyle' },
        quadrants: { topLeft: 'Trusted guide', topRight: 'Lifestyle brand', bottomLeft: 'Medical expert', bottomRight: 'Discount clinic' },
        pillars: [
          { pillar: 0, x: -0.7, y: -0.35 }, { pillar: 1, x: -0.2, y: -0.55 }, { pillar: 2, x: 0.75, y: -0.3 },
          { pillar: 3, x: 0.2, y: 0.25 }, { pillar: 4, x: 0.45, y: 0.62 },
        ],
        landscape: [
          { label: 'Big clinic chains', x: 0.65, y: -0.6 }, { label: 'Beauty creators', x: 0.45, y: 0.65 },
          { label: 'Dermatologists', x: -0.75, y: -0.75 }, { label: 'Spa and wellness', x: 0.2, y: 0.35 },
        ],
        whitespace: { quadrant: 'topLeft', why: 'Nobody explains treatments in a warm, everyday voice; experts sound clinical and creators sell.' },
        summary: 'The account leans clinical and educational, close to dermatologists. The promotional bottom-right is crowded by big chains, while the friendly, educational top-left is empty.',
      },
      contentGaps: [
        { gap: 'Patient stories', evidence: 'None of the 30 posts features a patient talking, yet explainers with a face get 2.2x the account average.', idea: '15-second selfie clips from consenting patients on day 14.', impact: 'high' },
        { gap: 'Price transparency', evidence: 'Promotions are 20% of posts but get half the average engagement; none says what a treatment costs.', idea: 'A "what it really costs" series, one treatment per post.', impact: 'high' },
        { gap: 'Recovery and aftercare', evidence: 'Comments ask about downtime on 6 posts; no post answers it.', idea: 'A day-by-day recovery carousel for each treatment.', impact: 'medium' },
        { gap: 'Men and first-timers', evidence: 'Every post speaks to women already familiar with facials.', idea: 'A "first facial" explainer aimed at nervous beginners and men.', impact: 'low' },
      ],
    },
  }
  return { result, headline: `${n} posts · hooks moderate` }
}

// ── Ads ──────────────────────────────────────────────────────
function mockMetaAds(n: number, pages: string[]): MetaAd[] {
  seed = 3
  const heads = ['Glow in 14 days, guaranteed', 'Free consult this week only', 'Doctor-led skin treatments', 'Rated 4.9 by 2,000 patients', 'New: non-invasive lifting', 'Book your first session at $88']
  return Array.from({ length: n }, (_, i) => {
    const active = rnd() > 0.35
    const days = between(2, 120)
    return {
      id: `ad${i}`, pageId: String(1000 + (i % pages.length)), pageName: pages[i % pages.length], isActive: active,
      startDate: new Date(Date.now() - days * 86_400_000).toISOString(), daysRunning: days,
      format: pick(['image', 'video', 'carousel'] as const), platforms: pick([['FACEBOOK', 'INSTAGRAM'], ['INSTAGRAM'], ['FACEBOOK', 'INSTAGRAM', 'MESSENGER']]),
      headline: heads[i % heads.length], body: 'Real results, no hard selling. Our doctors tailor every plan to your skin. Limited slots this month, book now.',
      cta: pick(['Book now', 'Learn more', 'Send message', 'Sign up']), libraryUrl: 'https://www.facebook.com/ads/library/', variantCount: between(1, 4),
      imageUrl: demoThumb(i + 1, heads[i % heads.length], 'square'),
    }
  })
}

export function mockAdsResult(kind: 'pages' | 'advertisers' | 'brand' | 'category' | 'google', input?: Record<string, unknown>, ctx?: JobContext): unknown {
  const pages: MetaPageSummary[] = ['Lumière Aesthetics', 'The Skin Studio', 'Radiance Medical'].map((p, i) => ({
    pageId: String(1000 + i), pageName: p, categories: ['Medical & health'], likes: 12000 - i * 3000, adCount: 12 - i * 3, activeCount: 8 - i * 2, formats: { image: 6, video: 4 }, platforms: ['FACEBOOK', 'INSTAGRAM'],
  }))
  if (kind === 'pages') return pages
  if (kind === 'advertisers') {
    return { advertisers: [{ advertiserId: 'AR123', advertiserName: 'Lumiere Aesthetics Pte Ltd', adCount: 24, formats: { TEXT: 18, IMAGE: 6 }, surfaces: ['SEARCH', 'YOUTUBE'] }] } satisfies AdvertiserLookupResult
  }
  return (async () => {
    await fakeProgress(ctx, 'Pulling ads', 'Analysing with Claude')
    const sections = [
      { headline: 'Price-led offers dominate the feed', summary: 'Most ads lead with an entry price or a free consult. Very few explain why the clinic is different, so the offers blur together.', adRefs: [0, 1, 5] },
      { headline: 'Static images, weak first lines', summary: 'Image ads outnumber video two to one, and the copy opens with the brand name. Nothing stops the scroll.', adRefs: [2, 3] },
      { headline: 'Nobody owns honest doctor advice', summary: 'No competitor uses the doctor as the face of the ad. A doctor-to-camera video answering one fear would stand out immediately.', adRefs: [4] },
    ]
    if (kind === 'brand') {
      const ads = mockMetaAds(14, [String(input?.pageName || 'Lumière Aesthetics')])
      ads.forEach((a, i) => (a.roast = { score: [8, 6, 4, 7, 9, 5, 3][i % 7], blurb: 'Leads with a price hook and a clear offer. Strong for conversion but the creative looks like every other clinic.' }))
      const result: MetaBrandResult = { pageId: String(input?.pageId || '1000'), pageName: String(input?.pageName || 'Lumière Aesthetics'), country: String(input?.country || 'SG'), rawCount: 20, ads, themes: [{ label: 'Discount / price', hits: 5 }, { label: 'Expert / credibility', hits: 3 }, { label: 'Urgency', hits: 2 }], summary: sections.map(({ headline, summary }) => ({ headline, summary })) }
      return { result, headline: `${ads.length} unique ads · ${ads.filter(a => a.isActive).length} active · ROAST avg 6.0` }
    }
    if (kind === 'category') {
      const names = [...pages.map(p => p.pageName), 'Dr Tan Skin Clinic']
      const ads = mockMetaAds(22, names)
      ads[3].otherPages = ['Radiance Medical Group']
      const samples = names.flatMap(n => ads.filter(a => a.pageName === n).slice(0, 3))
      const off = (i: number, page: string, head: string, body: string) => ({ ...mockMetaAds(1, [page])[0], id: `x${i}`, pageId: String(2000 + i), headline: head, body, imageUrl: demoThumb(20 + i, head, 'square') })
      const dropped: MetaCategoryResult['dropped'] = [
        { kind: 'off-topic', reason: 'SEO agency, unrelated to skin treatments', ad: off(1, 'Growth Lab Digital', 'Scale your clinic with SEO', 'We helped 40 aesthetic clinics double bookings. Free audit.') },
        { kind: 'off-topic', reason: 'Health grants lead form, not a provider', ad: off(2, 'Health Haven', 'Grants for cosmetic treatments', 'Whether you need ultherapy, fillers or veneers, see if you qualify for a grant.') },
        { kind: 'adjacent', reason: 'Fillers clinic, a neighbouring treatment', ad: off(3, 'Filler Bar', 'Lip filler from $299', 'Natural-looking lips in 20 minutes. Book your slot.') },
        { kind: 'out-of-market', reason: 'Australian clinic, AUD prices', ad: off(4, 'Glow Clinic Sydney', 'Ultherapy Sydney $1,200', 'Visit our Bondi clinic for HIFU and ultherapy. AUD pricing.') },
        { kind: 'out-of-market', reason: 'US med spa, US addresses', ad: off(5, 'Austin MedSpa', 'Ultherapy in Austin, TX', 'Spring special at our South Congress location.') },
      ]
      const pagesNow = names.map((n, i) => ({ ...(pages[i] || { ...pages[0], pageId: '1003', pageName: n }), pageId: String(1000 + i), pageName: n, adCount: ads.filter(a => a.pageName === n).length, activeCount: ads.filter(a => a.pageName === n && a.isActive).length }))
      const result: MetaCategoryResult = {
        keyword: String(input?.keyword || 'ultherapy'), country: String(input?.country || 'SG'), rawCount: 64, pages: pagesNow, samples, sections,
        ads, dropped, marketUnclear: ['1002'], excluded: [], activeOnly: true,
        funnel: { pulled: 64, unique: 31, relevant: 26, capped: 4, analysed: 22 },
      }
      return { result, headline: `22 relevant ads · ${names.length} advertisers · 5 filtered out` }
    }
    const ads = Array.from({ length: 12 }, (_, i) => ({
      creativeId: `CR${i}`, advertiserId: 'AR123', advertiserName: String(input?.advertiserName || 'Lumiere Aesthetics Pte Ltd'), format: i % 3 ? 'TEXT' : 'IMAGE',
      headline: ['Ultherapy Singapore | From $888', 'Doctor-Led Skin Tightening', 'Book a Free Consult Today'][i % 3], description: 'MOH-licensed doctors. Natural results with no downtime. Book online in 60 seconds.',
      cta: 'Book now', servedDays: 10 + i * 7, impressions: { lowerBound: 1000 * (i + 1), upperBound: 5000 * (i + 1) }, regions: ['SG'], surfaces: i % 2 ? ['SEARCH'] : ['SEARCH', 'YOUTUBE'],
      isActive: i % 4 !== 0, firstShown: '2026-06-01', lastShown: '2026-11-28',
      previewUrl: demoSearchAd(i, ['Ultherapy Singapore | From $888', 'Doctor-Led Skin Tightening', 'Book a Free Consult Today'][i % 3]),
    }))
    const result: GoogleAdsResult = { advertiserId: 'AR123', advertiserName: ads[0].advertiserName, country: String(input?.country || 'SG'), ads, sections: sections.map(({ headline, summary }) => ({ headline, summary })) }
    return { result, headline: `${ads.length} ads · 9 active in last 30d · 2 surfaces` }
  })()
}

// ── Brand report ─────────────────────────────────────────────
export async function mockBrandReport(brand: string): Promise<import('./types').BrandReport> {
  await wait(1500)
  return {
    headline: 'Customers buy the doctor. The ads sell the discount.',
    headlineContext: `Reviewers of ${brand} praise the doctor's honesty more than anything else (14 of 48 reviews), yet most Meta ads lead with a price or free consult and none feature her. The best Instagram posts are doctor-led explainers that have never been run as ads.`,
    findings: [
      { type: 'customers_vs_ads', title: 'Ads never mention what customers value most', body: 'Doctor expertise and "no hard selling" are the top review themes. Neither appears in any of the 14 Meta ads, which lean on price and urgency.', evidence: [{ label: 'Reviews say', text: '"Honest doctor who told me I did not need the more expensive option." ★★★★★' }, { label: 'Ads say', text: '"Book your first session at $88. Limited slots this month!" ROAST 4/10' }] },
      { type: 'organic_vs_paid', title: 'Their best organic content has never been tested as an ad', body: 'The top Instagram posts are doctor-to-camera reels at about 3x the account average. Active Meta ads are static images and promo carousels.', evidence: [{ label: 'Instagram top post', text: '"Is it painful? Our doctor answers" · reel' }, { label: 'Meta ads', text: '0 of 14 use the doctor on camera' }] },
      { type: 'search_reputation', title: 'A Reddit thread about wait times ranks on page one', body: 'Page one is mostly owned pages, but a Reddit thread on long waits ranks for the brand name, matching the top complaint in reviews.', evidence: [] },
    ],
    strengths: ['Trusted, named doctor that customers mention unprompted', 'Transparent pricing praised in reviews', 'Consistent Google Ads presence on Search and YouTube'],
    weaknesses: ['Meta creative is generic and price-led', 'Wait times and aftercare drag down reviews and show up in search', 'Instagram hooks open on the logo, not the patient question'],
    pitchAngles: [
      { angle: 'Put the doctor in the ads', body: 'The doctor is their most-praised asset and appears in zero ads. A doctor-to-camera series is the fastest creative win.', sources: ['reviews', 'meta'] },
      { angle: 'Turn proven organic into paid', body: 'Their reels already outperform everything else on the account. Test them as ads before making anything new.', sources: ['instagram', 'meta'] },
      { angle: 'Own "no hard selling"', body: 'Reviewers reward them for not upselling. Competitors cannot claim that line.', sources: ['reviews'] },
      { angle: 'Fix the search story', body: 'Answer wait times publicly so the Reddit thread is not the only voice on page one.', sources: ['search', 'reviews'] },
    ],
    actions: [
      { action: 'Launch a doctor-led video ad set', channel: 'meta', impact: 'high', effort: 'medium', why: 'Top review theme, absent from all ads' },
      { action: 'Boost the top 3 Instagram reels as ads', channel: 'meta', impact: 'high', effort: 'low', why: '3x average engagement, never promoted' },
      { action: 'Rewrite hooks to open on the patient question', channel: 'instagram', impact: 'medium', effort: 'low', why: 'Hooks rated moderate; logo-first openings' },
      { action: 'Publish a wait-time and aftercare FAQ', channel: 'website', impact: 'medium', effort: 'low', why: 'Reddit thread ranks for brand name' },
      { action: 'Add a "no hard selling" line to search ads', channel: 'google', impact: 'low', effort: 'low', why: 'Differentiator competitors cannot claim' },
    ],
  }
}

// ── Google Trends ────────────────────────────────────────────
export async function mockTrendsResult(input: { terms: string[]; markets: string[]; timeRange: string; category: string }, ctx?: JobContext) {
  await fakeProgress(ctx, 'Pulling Google Trends data', 'Reading the trends with Claude')
  const { geoLabel, timeRangeLabel, categoryLabel } = await import('./trends-options')
  const n = input.terms.length
  const start = new Date('2025-12-21T00:00:00Z').getTime()
  const shapes = [
    (k: number, m: number) => 55 + 25 * Math.sin((k / 52) * Math.PI * 2 - 1 - m * 0.6) + k * 0.2,
    (k: number, m: number) => 40 + 10 * Math.sin((k / 52) * Math.PI * 4 + m) - k * 0.2,
    (k: number, m: number) => 22 + (k > 30 + m * 3 && k < 36 + m * 3 ? 45 : 0) + k * 0.1,
    (k: number) => 30 + 6 * Math.cos((k / 52) * Math.PI * 2),
    (k: number) => 15 + k * 0.5,
  ]
  const markets = input.markets.map((geo, m) => {
    seed = 17 + m * 7
    const timeline = Array.from({ length: 52 }, (_, k) => {
      const d = new Date(start + k * 7 * 86_400_000)
      return {
        date: d.toISOString().slice(0, 10),
        label: d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }),
        values: input.terms.map((_, i) => Math.max(0, Math.round(shapes[i % 5](k, m) * (1 - m * 0.08) + (rnd() - 0.5) * 8))) as (number | null)[],
        partial: k === 51 ? true : undefined,
      }
    })
    const max = Math.max(...timeline.flatMap(p => p.values as number[]))
    timeline.forEach(p => (p.values = p.values.map(v => Math.round(((v as number) / max) * 100))))
    const stats = input.terms.map((term, i) => {
      const vals = timeline.filter(p => !p.partial).map(p => p.values[i] as number)
      const avg = Math.round(vals.reduce((s, v) => s + v, 0) / vals.length)
      const mm = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length
      const momentum = Math.round(((mm(vals.slice(-13)) - mm(vals.slice(-26, -13))) / mm(vals.slice(-26, -13))) * 100)
      const pk = vals.indexOf(Math.max(...vals))
      return { term, average: avg, latest: vals[vals.length - 1], momentum, direction: (momentum > 10 ? 'rising' : momentum < -10 ? 'falling' : 'steady') as 'rising' | 'falling' | 'steady', peak: { label: timeline[pk].label, value: vals[pk] } }
    })
    const regionNames: Record<string, string[]> = {
      SG: ['Central', 'North-East', 'East', 'West', 'North'], MY: ['Kuala Lumpur', 'Selangor', 'Penang', 'Johor', 'Sabah'],
      AU: ['New South Wales', 'Victoria', 'Queensland', 'Western Australia'], IN: ['Maharashtra', 'Delhi', 'Karnataka', 'Tamil Nadu', 'Telangana'],
    }
    const names = regionNames[geo] || ['Region A', 'Region B', 'Region C']
    return {
      geo, name: geoLabel(geo), timeline, stats,
      regions: names.map((name, r) => ({ name, values: input.terms.map((_, i) => Math.max(5, 100 - r * 17 - i * 9)) })),
      cities: [],
      related: input.terms.map(term => ({
        term,
        queriesTop: [`${term} price`, `${term} ${geoLabel(geo).toLowerCase()}`, `best ${term}`, `${term} near me`, `${term} review`].map((label, i) => ({ label, value: 100 - i * 15, formatted: String(100 - i * 15) })),
        queriesRising: [`${term} promo december`, `${term} for men`, `${term} side effects`, `is ${term} worth it`].map((label, i) => ({ label, value: i === 0 ? 5000 : 900 - i * 150, formatted: i === 0 ? 'Breakout' : `+${900 - i * 150}%` })),
        topicsTop: [{ label: 'Skin care', kind: 'Topic' }, { label: 'Dermatology', kind: 'Field of study' }].map((t, i) => ({ ...t, value: 100 - i * 20, formatted: String(100 - i * 20) })),
        topicsRising: [{ label: 'Collagen', kind: 'Topic' }, { label: 'Korean skincare', kind: 'Topic' }].map((t, i) => ({ ...t, value: 400 - i * 100, formatted: `+${400 - i * 100}%` })),
      })),
    }
  })
  const m0 = markets[0]
  const result: TrendsResult = {
    terms: input.terms, markets, timeRange: input.timeRange, timeRangeLabel: timeRangeLabel(input.timeRange),
    category: input.category ? categoryLabel(input.category) : undefined,
    insights: {
      summary: `${input.terms[0]} has the most search interest in ${m0.name}, peaking mid-year before easing off.${markets.length > 1 ? ` The same pattern shows up in ${markets.slice(1).map(m => m.name).join(' and ')}, a few weeks later each time.` : ''}`,
      momentum: m0.stats.map(st => `${st.term} is ${st.momentum >= 0 ? 'up' : 'down'} ${Math.abs(st.momentum)}%`).join(', ') + ` in ${m0.name} in the last quarter versus the one before.`,
      seasonality: 'A yearly cycle: quiet in March to May, rising from September, with the biggest weeks mid-year.',
      marketNotes: markets.length > 1 ? markets.map((m, i) => ({ market: m.name, note: i === 0 ? 'Peaks earliest; the market to watch for what comes next.' : `Peaks about ${i * 3} weeks after ${m0.name}.` })) : [],
      peaks: [{ when: 'June', likelyCause: 'Mid-year sales and bonus season' }, { when: 'Late July', likelyCause: 'Unclear; possibly a viral social post' }],
      opportunities: [
        { idea: `Launch in ${m0.name} first`, rationale: 'Interest rises there first, so a campaign tested there can roll out to the other markets a few weeks later.' },
        { idea: 'Answer the "is it worth it" question', rationale: '"is it worth it" is a fast-rising search in every market with no clear answer page.' },
        { idea: 'Lead with price in search ads', rationale: '"price" is the top related search everywhere.' },
      ],
      contentIdeas: ['A "worth it or not" honest review', 'Side effects explained by a doctor', 'Price breakdown for December promos', 'A guide written for men'],
      keywordIdeas: m0.related[0].queriesRising.map(q => q.label).concat(m0.related[0].queriesTop.slice(0, 3).map(q => q.label)),
      watchouts: ['Values are relative, not search volumes.', 'Each market is scaled on its own, so compare shape and timing, not level.'],
    },
  }
  return { result, headline: `${input.terms[0]} leads in ${m0.name} · ${markets.length > 1 ? `${markets.length} markets` : m0.name}` }
}
