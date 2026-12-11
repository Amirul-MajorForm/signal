'use client'

import { useMemo, useState } from 'react'
import type { Launch } from './ToolPage'
import { ContextField, CountrySelect, Field, SubmitRow } from './forms'
import { BarList, Bullets, Callout, Card, Chip, Kpi, Segmented, Tabs, Thumb } from './ui'
import { DataTable } from './DataTable'
import { IconExternal, IconSpark } from './icons'
import { GapsList, PillarsTab, PositioningMap, pillarColor, usePillarStats } from './pillars'
import { applyFilters, countryName, engagementRate, topHashtags } from '@/lib/social'
import { compact, DASH, duration, int, proxied, shortDate } from '@/lib/format'
import type { LandscapeResult, ProfilePost, ProfileResult, Run, SocialFilters, SocialItem } from '@/lib/types'

type Platform = 'tiktok' | 'instagram'
const nameOf = (p: Platform) => (p === 'tiktok' ? 'TikTok' : 'Instagram')
const unit = (p: Platform) => (p === 'tiktok' ? 'videos' : 'posts')

// ── Forms ────────────────────────────────────────────────────
export function LandscapeForm({ platform, launch, busy }: { platform: Platform; launch: Launch; busy: boolean }) {
  const [query, setQuery] = useState('')
  const [country, setCountry] = useState('SG')
  const [context, setContext] = useState('')
  const eg = platform === 'tiktok' ? '#ultherapy, teeth whitening, or @brand' : '#ultherapysg or @brand'
  return (
    <form onSubmit={e => { e.preventDefault(); launch('landscape', { query, country, context }) }}>
      <div className="form-grid">
        <Field label="Hashtag, keyword or account" hint={platform === 'tiktok' ? 'Start with # for a hashtag, @ for an account. Anything else is a keyword search. Up to 100 videos.' : 'Start with # for a hashtag, @ for an account. Keywords are searched as a hashtag. Up to 50 posts.'}>
          <input className="input" value={query} onChange={e => setQuery(e.target.value)} placeholder={eg} required />
        </Field>
        <Field label="Market" hint="Sets the scraper's proxy country and the LOCAL signal."><CountrySelect value={country} onChange={setCountry} /></Field>
      </div>
      <div style={{ marginTop: 12 }}><ContextField value={context} onChange={setContext} placeholder="e.g. Content brief for a clinic launching this treatment" /></div>
      <SubmitRow busy={busy} label={`Scrape and analyse ${nameOf(platform)}`} />
    </form>
  )
}

export function ProfileForm({ platform, launch, busy }: { platform: Platform; launch: Launch; busy: boolean }) {
  const [handle, setHandle] = useState('')
  const [context, setContext] = useState('')
  return (
    <form onSubmit={e => { e.preventDefault(); launch('profile', { handle, context }) }}>
      <Field label={`${nameOf(platform)} account`} hint="@username or profile URL. Public accounts only. The last ~50 posts are analysed.">
        <input className="input" value={handle} onChange={e => setHandle(e.target.value)} placeholder={platform === 'tiktok' ? '@username or https://www.tiktok.com/@username' : '@username or https://www.instagram.com/username'} required />
      </Field>
      <div style={{ marginTop: 12 }}><ContextField value={context} onChange={setContext} placeholder="e.g. We are pitching them paid social; focus on what could become ads" /></div>
      <SubmitRow busy={busy} label="Analyse profile" />
    </form>
  )
}

// ── Landscape ────────────────────────────────────────────────
type LTab = 'insights' | 'posts' | 'hashtags' | 'creators'
type Sort = 'views' | 'likes' | 'er' | 'newest'

const sameFilters = (a: SocialFilters, b: SocialFilters) => a.hideOtherMarkets === b.hideOtherMarkets && a.latinOnly === b.latinOnly && a.localOnly === b.localOnly

export function LandscapeView({ run, launch }: { run: Run<LandscapeResult>; launch: Launch }) {
  const r = run.result!
  const p = r.platform
  const [filters, setFilters] = useState<SocialFilters>(r.filtersUsed)
  const [tab, setTab] = useState<LTab>('insights')
  const filtered = useMemo(() => applyFilters(r.items, filters), [r.items, filters])
  const localCount = filtered.filter(i => i.local).length
  const changed = !sameFilters(filters, r.filtersUsed)

  const ers = filtered.map(engagementRate).filter((x): x is number => x != null)
  const avgEr = ers.length ? ers.reduce((s, x) => s + x, 0) / ers.length : null
  const hashtags = useMemo(() => topHashtags(filtered, 25), [filtered])
  const creators = useMemo(() => {
    const m = new Map<string, { author: string; posts: number; views: number; likes: number; local: number; followers: number }>()
    for (const i of filtered) {
      const c = m.get(i.author) ?? { author: i.author, posts: 0, views: 0, likes: 0, local: 0, followers: i.authorFollowers }
      c.posts++; c.views += i.views; c.likes += i.likes; c.local += i.local ? 1 : 0
      m.set(i.author, c)
    }
    return [...m.values()]
  }, [filtered])
  const formats = useMemo(() => {
    const m = new Map<string, number>()
    for (const i of filtered) m.set(i.format, (m.get(i.format) || 0) + 1)
    return [...m.entries()].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value)
  }, [filtered])

  const toggle = (k: keyof SocialFilters) => setFilters(f => ({ ...f, [k]: !f[k] }))

  return (
    <>
      <Card>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <div className="chips" role="group" aria-label="Filters">
            <Chip on={filters.hideOtherMarkets} onClick={() => toggle('hideOtherMarkets')}>Hide other markets</Chip>
            <Chip on={filters.latinOnly} onClick={() => toggle('latinOnly')}>Hide non-Latin captions</Chip>
            <Chip on={filters.localOnly} onClick={() => toggle('localOnly')} count={r.items.filter(i => i.local).length}>Local only ({countryName(r.country)})</Chip>
          </div>
          <span className="muted small">Showing {filtered.length} of {r.items.length} scraped {unit(p)}. Filters are free; nothing is re-scraped.</span>
        </div>
        {changed ? (
          <div className="row" style={{ marginTop: 12, padding: '10px 12px', background: 'var(--surface-alt)', borderRadius: 'var(--r-tile)' }}>
            <span className="small secondary" style={{ flex: 1 }}>
              Tables below use your new filters. The AI insights are still based on the {r.analysedIds.length} {unit(p)} from the original filters.
            </span>
            <button className="btn sm primary" onClick={() => launch('landscape', { ...run.input, filters, sourceRunId: run.id })}>
              <IconSpark /> Re-analyse these {filtered.length} {unit(p)}
            </button>
          </div>
        ) : null}
      </Card>

      <div className="kpis">
        <Kpi label={p === 'tiktok' ? 'Videos' : 'Posts'} value={filtered.length} sub={`${r.items.length - filtered.length} filtered out`} />
        {p === 'tiktok' ? (
          <Kpi label="Total views" value={compact(filtered.reduce((s, i) => s + i.views, 0))} sub={`${compact(filtered.reduce((s, i) => s + i.likes, 0))} likes`} />
        ) : (
          <Kpi label="Total likes" value={compact(filtered.reduce((s, i) => s + i.likes, 0))} sub={`${compact(filtered.reduce((s, i) => s + i.comments, 0))} comments`} />
        )}
        <Kpi
          label="Avg engagement rate"
          value={avgEr == null ? DASH : `${avgEr.toFixed(2)}%`}
          sub={p === 'tiktok' ? '(likes + comments + shares) / views' : `video posts only (${ers.length})`}
          tip={p === 'tiktok' ? 'Per video, averaged.' : "This Instagram scraper doesn't return follower counts, so ER is only shown for videos, using views."}
        />
        <Kpi label="Local signal" value={localCount} sub={`mention ${countryName(r.country)}`} tip="Caption, hashtags or location name the market. Heuristic: many local posts have no signal." onClick={() => { setFilters(f => ({ ...f, localOnly: true })); setTab('posts') }} />
      </div>

      <Tabs<LTab> value={tab} onChange={setTab} tabs={[
        { id: 'insights', label: 'Insights' },
        { id: 'posts', label: p === 'tiktok' ? 'Videos' : 'Posts', count: filtered.length },
        { id: 'hashtags', label: 'Hashtags', count: hashtags.length },
        { id: 'creators', label: 'Creators', count: creators.length },
      ]} />

      {tab === 'insights' && <Insights r={r} formats={formats} />}
      {tab === 'posts' && <PostGrid items={filtered} platform={p} country={r.country} />}
      {tab === 'hashtags' && (
        <Card flush title="Top hashtags" note={`Across the ${filtered.length} ${unit(p)} shown`}>
          <DataTable rows={hashtags} rowKey={h => h.tag} initialSort={{ key: 'count', dir: 'desc' }} columns={[
            { key: 'tag', label: 'Hashtag', value: h => h.tag, render: h => `#${h.tag}` },
            { key: 'count', label: p === 'tiktok' ? 'Videos' : 'Posts', align: 'right', highlight: true, value: h => h.count },
            { key: 'share', label: 'Share', align: 'right', value: h => h.count / filtered.length, render: h => `${Math.round((h.count / filtered.length) * 100)}%` },
          ]} />
        </Card>
      )}
      {tab === 'creators' && (
        <Card flush title="Who is posting" note="Accounts in this sample">
          <DataTable rows={creators} rowKey={c => c.author} initialSort={{ key: p === 'tiktok' ? 'views' : 'likes', dir: 'desc' }} columns={[
            { key: 'author', label: 'Account', value: c => c.author, render: c => `@${c.author}` },
            { key: 'posts', label: p === 'tiktok' ? 'Videos' : 'Posts', align: 'right', value: c => c.posts },
            ...(p === 'tiktok' ? [{ key: 'views', label: 'Views', align: 'right' as const, highlight: true, value: (c: typeof creators[number]) => c.views, render: (c: typeof creators[number]) => compact(c.views) }] : []),
            { key: 'likes', label: 'Likes', align: 'right', highlight: p !== 'tiktok', value: c => c.likes, render: c => compact(c.likes) },
            ...(p === 'tiktok' ? [{ key: 'followers', label: 'Followers', align: 'right' as const, value: (c: typeof creators[number]) => c.followers || null, render: (c: typeof creators[number]) => compact(c.followers || null) }] : []),
            { key: 'local', label: 'Local posts', align: 'right', value: c => c.local },
          ]} />
        </Card>
      )}
    </>
  )
}

function Insights({ r, formats }: { r: LandscapeResult; formats: { label: string; value: number }[] }) {
  const i = r.insights
  return (
    <>
      <Callout label="What's working">{i.summary}<div className="muted small" style={{ marginTop: 6 }}>{i.creatorLandscape}</div></Callout>
      <Card title="Recommended angles" note={`Based on ${r.analysedIds.length} ${unit(r.platform)}`}>
        <div className="grid-2" style={{ gap: 12 }}>
          {i.recommendedAngles.map((a, k) => <div key={k} className="angle"><h4>{a.angle}</h4><p>{a.rationale}</p></div>)}
        </div>
      </Card>
      <div className="grid-2">
        <Card title={r.platform === 'tiktok' ? 'Hook patterns' : 'Caption patterns'}><Bullets items={i.hookPatterns} /></Card>
        <Card title="Top content themes"><Bullets items={i.topContentThemes} /></Card>
        <Card title="What drives engagement"><Bullets items={i.engagementObservations} tone="good" /></Card>
        <Card title="Content gaps" note="Underused angles that could perform"><Bullets items={i.contentGaps} tone="warn" /></Card>
        <Card title="Posting practices"><Bullets items={i.bestPostingPractices} /></Card>
        {r.platform === 'instagram' ? (
          <Card title="Post types" note="Image, video, carousel"><BarList rows={formats} /></Card>
        ) : null}
      </div>
    </>
  )
}

function PostGrid({ items, platform, country }: { items: SocialItem[]; platform: Platform; country: string }) {
  const hasLocal = items.some(i => i.local)
  const [localOnly, setLocalOnly] = useState(hasLocal) // defaults to LOCAL, as in the original tool
  const [sort, setSort] = useState<Sort>(platform === 'tiktok' ? 'views' : 'likes')
  const [shown, setShown] = useState(24)
  const list = useMemo(() => {
    const base = localOnly ? items.filter(i => i.local) : items
    const key: Record<Sort, (i: SocialItem) => number> = {
      views: i => i.views, likes: i => i.likes, er: i => engagementRate(i) ?? -1, newest: i => new Date(i.createdAt || 0).getTime(),
    }
    return [...base].sort((a, b) => key[sort](b) - key[sort](a))
  }, [items, localOnly, sort])

  return (
    <Card>
      <div className="row" style={{ justifyContent: 'space-between', marginBottom: 14 }}>
        <div className="chips">
          <Chip on={localOnly} onClick={() => setLocalOnly(!localOnly)} count={items.filter(i => i.local).length}>Local only</Chip>
          <Chip on={!localOnly} onClick={() => setLocalOnly(false)} count={items.length}>All shown</Chip>
        </div>
        <Segmented<Sort> label="Sort" value={sort} onChange={setSort} options={[
          ...(platform === 'tiktok' ? [{ id: 'views' as Sort, label: 'Views' }] : []),
          { id: 'likes', label: 'Likes' }, { id: 'er', label: 'ER' }, { id: 'newest', label: 'Newest' },
        ]} />
      </div>
      {localOnly && !list.length ? <p className="muted">No {unit(platform)} mention {countryName(country)} explicitly. Switch to All shown.</p> : null}
      <div className="media-grid">
        {list.slice(0, shown).map(i => {
          const er = engagementRate(i)
          return (
            <a key={i.id} className="media-card" href={i.url} target="_blank" rel="noreferrer" style={{ color: 'inherit', textDecoration: 'none' }}>
              <div className={`media-thumb${platform === 'instagram' ? ' square' : ''}`}>
                <Thumb src={proxied(i.thumbnail)} alt={i.caption.slice(0, 80)} />
                <div className="corner">
                  {i.local ? <span className="badge tone-good">LOCAL</span> : null}
                  {platform === 'instagram' ? <span className="badge tone-neutral">{i.format}</span> : i.duration ? <span className="badge tone-neutral">{duration(i.duration)}</span> : null}
                </div>
              </div>
              <div className="media-body">
                <div className="small" style={{ fontWeight: 600 }}>@{i.author} <span className="muted" style={{ fontWeight: 400 }}>· {shortDate(i.createdAt)}</span></div>
                <div className="media-caption" title={i.caption}>{i.caption || <span className="muted">No caption</span>}</div>
                <div className="media-stats">
                  {i.views ? <span><b>{compact(i.views)}</b> views</span> : null}
                  <span><b>{compact(i.likes)}</b> likes</span>
                  <span><b>{compact(i.comments)}</b> comm.</span>
                  {platform === 'tiktok' ? <span><b>{compact(i.shares)}</b> shares</span> : null}
                  {er != null ? <span><b>{er.toFixed(1)}%</b> ER</span> : null}
                </div>
              </div>
            </a>
          )
        })}
      </div>
      {list.length > shown ? <div className="show-more" style={{ border: 0 }}><button className="btn sm" onClick={() => setShown(s => s + 24)}>Show more ({list.length - shown} left)</button></div> : null}
    </Card>
  )
}

// ── Profile deep-dive ────────────────────────────────────────
type PTab = 'overview' | 'pillars' | 'positioning' | 'hooks' | 'posts' | 'paid' | 'all'

export function ProfileView({ run }: { run: Run<ProfileResult> }) {
  const r = run.result!
  const rep = r.report
  const p = r.platform
  const [tab, setTab] = useState<PTab>('overview')
  const byId = new Map(r.posts.map(x => [x.id, x]))
  const top = r.topIds.map(id => byId.get(id)).filter(Boolean) as ProfilePost[]
  const worst = r.worstIds.map(id => byId.get(id)).filter(Boolean) as ProfilePost[]
  const hookTone = rep.hookAnalysis.hookStrength === 'strong' ? 'good' : rep.hookAnalysis.hookStrength === 'weak' ? 'bad' : 'warn'
  const { stats: pillarStats } = usePillarStats(r)

  return (
    <>
      <div className="kpis">
        <Kpi label="Posts analysed" value={r.stats.postsAnalysed} sub={r.followers ? `${compact(r.followers)} followers` : r.displayName} />
        {p === 'tiktok' ? <Kpi label="Avg views" value={compact(r.stats.avgViews)} sub="per video" /> : <Kpi label="Avg likes" value={compact(r.stats.avgLikes)} sub="per post" />}
        <Kpi label="Avg comments" value={compact(r.stats.avgComments)} sub={p === 'tiktok' ? `${compact(r.stats.avgShares)} avg shares` : `${compact(r.stats.avgLikes)} avg likes`} />
        <Kpi label="Hook strength" value={<span className={`text-${hookTone}`} style={{ textTransform: 'capitalize' }}>{rep.hookAnalysis.hookStrength}</span>} sub={<span className="clamp-2" title={rep.hookAnalysis.dominantHookTypes.join(', ')}>{rep.hookAnalysis.dominantHookTypes.slice(0, 2).join(', ')}</span>} onClick={() => setTab('hooks')} />
      </div>
      {r.dataNote ? <p className="muted small">{r.dataNote}</p> : null}

      <Tabs<PTab> value={tab} onChange={setTab} tabs={[
        { id: 'overview', label: 'Overview' },
        { id: 'pillars', label: 'Content pillars', count: rep.contentPillars.length },
        { id: 'positioning', label: 'Positioning & gaps' },
        { id: 'hooks', label: 'Hooks & copy' },
        { id: 'posts', label: 'Top & bottom' },
        { id: 'paid', label: 'Paid potential' },
        { id: 'all', label: 'All posts', count: r.posts.length },
      ]} />

      {tab === 'overview' && (
        <>
          <Callout label="Strategist verdict" tone={hookTone === 'bad' ? 'bad' : undefined} action={<button className="btn sm" onClick={() => setTab('positioning')}>→ See gaps and opportunities</button>}>{rep.strategistVerdict}</Callout>
          <div className="grid-2">
            <Card title="Profile snapshot">
              <dl className="stack" style={{ margin: 0, gap: 10 }}>
                {[['Niche', rep.profileSnapshot.niche], ['Tone', rep.profileSnapshot.overallTone], ['Aesthetic', rep.profileSnapshot.aestheticSummary]].map(([k, v]) => (
                  <div key={k}><dt className="label">{k}</dt><dd style={{ margin: '2px 0 0' }} className="secondary">{v}</dd></div>
                ))}
              </dl>
            </Card>
            <Card title="What the audience responds to">
              <p className="prose">{rep.engagementPatterns.engagementInsight}</p>
              <dl className="stack" style={{ margin: '14px 0 0', gap: 10 }}>
                <div><dt className="label">Best format</dt><dd style={{ margin: '2px 0 0' }} className="secondary">{rep.engagementPatterns.bestPerformingFormat}</dd></div>
                <div><dt className="label">Best pillar</dt><dd style={{ margin: '2px 0 0' }} className="secondary">{rep.engagementPatterns.bestPerformingPillar}</dd></div>
              </dl>
            </Card>
          </div>
          <Card title="Format mix"><BarList rows={r.stats.formats.map(f => ({ label: f.format, value: f.count }))} format={v => `${v} (${Math.round((v / r.posts.length) * 100)}%)`} /></Card>
        </>
      )}

      {tab === 'pillars' && <PillarsTab r={r} />}

      {tab === 'positioning' && (
        <>
          {rep.positioning ? (
            <>
              <Callout label="Where the account plays">{rep.positioning.summary}</Callout>
              <Card title="Positioning map" note={`Axes chosen by Claude for this niche · ${rep.positioning.xAxis.low} to ${rep.positioning.xAxis.high}, ${rep.positioning.yAxis.low} to ${rep.positioning.yAxis.high}`}>
                <PositioningMap pos={rep.positioning} stats={pillarStats} />
                <div className="callout" style={{ marginTop: 16, borderLeftColor: 'var(--accent)' }}>
                  <div className="label">White space: {rep.positioning.quadrants[rep.positioning.whitespace.quadrant]}</div>
                  <div className="callout-text" style={{ fontSize: 13.5 }}>{rep.positioning.whitespace.why}</div>
                </div>
              </Card>
            </>
          ) : (
            <Card title="Positioning map"><p className="muted">This run was made before positioning maps were added. Use Run fresh to generate the map and content gaps.</p></Card>
          )}
          {rep.contentGaps?.length ? (
            <Card title="Content gaps" note="What this account under-serves, highest impact first"><GapsList gaps={rep.contentGaps} /></Card>
          ) : null}
          <Card title="Creative opportunities">
            <div className="grid-2" style={{ gap: 12 }}>
              {rep.creativeOpportunities.map((o, k) => (
                <div key={k} className="angle"><h4>{o.opportunity}</h4><p>{o.rationale}</p><p style={{ marginTop: 8 }}><span className="label">How to </span><span className="small secondary">{o.howTo}</span></p></div>
              ))}
            </div>
          </Card>
        </>
      )}

      {tab === 'hooks' && (
        <>
          <Callout label="Hook recommendation" tone={hookTone === 'good' ? 'good' : hookTone === 'bad' ? 'bad' : 'warn'}>{rep.hookAnalysis.recommendation}</Callout>
          <div className="grid-2">
            <Card title="Hooks" note={`Strength: ${rep.hookAnalysis.hookStrength}`}>
              <div className="chips" style={{ marginBottom: 12 }}>{rep.hookAnalysis.dominantHookTypes.map(h => <Chip key={h}>{h}</Chip>)}</div>
              <div className="label">Best example</div>
              <p className="quote" style={{ margin: '4px 0 12px' }}>“{rep.hookAnalysis.bestHookExample}”</p>
              <div className="label" style={{ marginBottom: 6 }}>Weaknesses</div>
              <Bullets items={rep.hookAnalysis.weaknesses} tone="bad" />
            </Card>
            <Card title="Copy strategy">
              <dl className="stack" style={{ margin: 0, gap: 8 }}>
                {[['Caption length', rep.copyStrategy.avgCaptionLength], ['Writing style', rep.copyStrategy.writingStyle], ['CTAs', rep.copyStrategy.ctaUsage], ['Emoji', rep.copyStrategy.emojiUsage], ['Hashtags', rep.copyStrategy.hashtagStrategy]].map(([k, v]) => (
                  <div key={k} className="row" style={{ alignItems: 'baseline', flexWrap: 'nowrap' }}><dt className="label" style={{ width: 110, flexShrink: 0 }}>{k}</dt><dd style={{ margin: 0 }} className="secondary small">{v}</dd></div>
                ))}
              </dl>
            </Card>
            <Card title="Copy strengths"><Bullets items={rep.copyStrategy.copyStrengths} tone="good" /></Card>
            <Card title="Copy gaps"><Bullets items={rep.copyStrategy.copyGaps} tone="warn" /></Card>
          </div>
        </>
      )}

      {tab === 'posts' && (
        <>
          <Card title="Top 3 posts" note="By engagement score: likes + comments x3 + shares x2"><PostCards posts={top} platform={p} tone="good" /></Card>
          {worst.length ? <Card title="Bottom 3 posts" note="Lowest engagement score in the sample"><PostCards posts={worst} platform={p} tone="bad" /></Card> : null}
        </>
      )}

      {tab === 'paid' && (
        <Card title="Paid ad potential">
          <div className="grid-2" style={{ gap: 16 }}>
            <div><div className="label">Strongest angle for ads</div><p className="prose" style={{ marginTop: 4 }}>{rep.paidAdPotential.creativeAngle}</p></div>
            <div><div className="label">Organic content to test first</div><p className="prose" style={{ marginTop: 4 }}>{rep.paidAdPotential.topOrganicToTest}</p></div>
            <div><div className="label">Audience signals</div><p className="prose" style={{ marginTop: 4 }}>{rep.paidAdPotential.audienceSignals}</p></div>
            <div><div className="label">Ad formats</div><div className="chips" style={{ marginTop: 6 }}>{rep.paidAdPotential.suggestedAdFormats.map(f => <Chip key={f}>{f}</Chip>)}</div></div>
          </div>
        </Card>
      )}

      {tab === 'all' && (
        <Card flush>
          <DataTable rows={r.posts} rowKey={x => x.id} initialSort={{ key: 'score', dir: 'desc' }} columns={[
            { key: 'cap', label: 'Caption', render: x => <a href={x.url} target="_blank" rel="noreferrer" className="ellipsis" style={{ display: 'block', maxWidth: 380 }} title={x.caption}>{x.caption || '(no caption)'}</a> },
            { key: 'date', label: 'Date', value: x => x.date, render: x => shortDate(x.date) },
            ...(r.posts.some(x => x.pillar != null) ? [{ key: 'pillar', label: 'Pillar', value: (x: ProfilePost) => rep.contentPillars[x.pillar ?? -1]?.name ?? '', render: (x: ProfilePost) => x.pillar != null && rep.contentPillars[x.pillar] ? <span className="row" style={{ gap: 6, flexWrap: 'nowrap' }}><span className="swatch" style={{ background: pillarColor(x.pillar) }} /><span className="ellipsis" style={{ maxWidth: 180 }}>{rep.contentPillars[x.pillar].name}</span></span> : null }] : []),
            { key: 'format', label: 'Format', value: x => x.format },
            ...(p === 'tiktok' ? [{ key: 'views', label: 'Views', align: 'right' as const, value: (x: ProfilePost) => x.views, render: (x: ProfilePost) => compact(x.views) }] : []),
            { key: 'likes', label: 'Likes', align: 'right', value: x => x.likes, render: x => compact(x.likes) },
            { key: 'comments', label: 'Comments', align: 'right', value: x => x.comments, render: x => int(x.comments) },
            ...(p === 'tiktok' ? [{ key: 'shares', label: 'Shares', align: 'right' as const, value: (x: ProfilePost) => x.shares, render: (x: ProfilePost) => int(x.shares) }] : []),
            { key: 'score', label: 'Score', align: 'right', highlight: true, value: x => x.engagementScore, render: x => compact(x.engagementScore), title: 'likes + comments x3 + shares x2' },
          ]} />
        </Card>
      )}
    </>
  )
}

function PostCards({ posts, platform, tone }: { posts: ProfilePost[]; platform: Platform; tone: 'good' | 'bad' }) {
  return (
    <div className="grid-3">
      {posts.map(x => (
        <div key={x.id} className="media-card" style={{ borderTop: `3px solid var(--${tone})` }}>
          <div className={`media-thumb${platform === 'instagram' ? ' square' : ''}`}>
            <Thumb src={proxied(x.thumbnail)} alt={x.caption.slice(0, 80)} />
            <div className="corner"><span className="badge tone-neutral">{x.format}</span></div>
          </div>
          <div className="media-body">
            {x.summary ? <p className="small" style={{ fontWeight: 500 }}>{x.summary}</p> : null}
            <div className="media-caption" title={x.caption}>{x.captionTranslated && x.captionTranslated !== x.caption ? x.captionTranslated : x.caption}</div>
            <div className="media-stats">
              {x.views ? <span><b>{compact(x.views)}</b> views</span> : null}
              <span><b>{compact(x.likes)}</b> likes</span>
              <span><b>{compact(x.comments)}</b> comm.</span>
              {x.shares ? <span><b>{compact(x.shares)}</b> shares</span> : null}
            </div>
            <a href={x.url} target="_blank" rel="noreferrer" className="small row" style={{ gap: 4 }}>Open <IconExternal width={13} height={13} /></a>
          </div>
        </div>
      ))}
    </div>
  )
}
