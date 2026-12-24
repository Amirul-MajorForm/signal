'use client'

import { useMemo, useState } from 'react'
import { ToolPage, type Launch } from '@/components/ToolPage'
import { ContextField, CountrySelect, Field, SubmitRow } from '@/components/forms'
import { BarList, Card, Chip, CopyButton, ErrorPanel, Kpi, Segmented, Tabs, Thumb } from '@/components/ui'
import { DataTable } from '@/components/DataTable'
import { runAndWait } from '@/components/run'
import { IconDownload, IconExternal, IconSearch } from '@/components/icons'
import { compact, DASH, int, proxied, shortDate } from '@/lib/format'
import type {
  AdvertiserLookupResult, DroppedAd, DropKind, GoogleAd, GoogleAdsResult, MetaAd, MetaBrandResult, MetaCategoryResult, PageLookupResult, Run, StrategySection,
} from '@/lib/types'

// ── Forms ────────────────────────────────────────────────────
function pageIdFrom(input: string): { id?: string; term: string } {
  const t = input.trim()
  if (/^\d{6,}$/.test(t)) return { id: t, term: t }
  const m = t.match(/view_all_page_id=(\d+)/) || t.match(/facebook\.com\/pages\/[^/]+\/(\d+)/) || t.match(/[?&]id=(\d+)/)
  if (m) return { id: m[1], term: t }
  const u = t.match(/facebook\.com\/([^/?#]+)/)
  if (u && !['ads', 'pages', 'profile.php', 'groups'].includes(u[1])) return { term: u[1].replace(/[-_.]/g, ' ') }
  return { term: t }
}

function Picker<T>({ items, render, onPick, empty }: { items: T[]; render: (x: T) => React.ReactNode; onPick: (x: T) => void; empty: string }) {
  if (!items.length) return <p className="muted small" style={{ marginTop: 12 }}>{empty}</p>
  return (
    <div className="list" style={{ marginTop: 14 }}>
      <div className="label">Pick one to pull its ads</div>
      {items.map((x, i) => <button key={i} type="button" className="alert" onClick={() => onPick(x)}>{render(x)}</button>)}
    </div>
  )
}

function useLookup<R>() {
  const [state, setState] = useState<{ loading: boolean; phase?: string; error?: string; result?: R }>({ loading: false })
  const run = async (mode: string, input: Record<string, unknown>) => {
    setState({ loading: true, phase: 'Starting' })
    try {
      const result = await runAndWait<R>('ads', mode, input, phase => setState(s => ({ ...s, phase })))
      setState({ loading: false, result })
    } catch (e) {
      setState({ loading: false, error: e instanceof Error ? e.message : String(e) })
    }
  }
  return { ...state, run }
}

function MetaBrandForm({ launch, busy }: { launch: Launch; busy: boolean }) {
  const [q, setQ] = useState('')
  const [country, setCountry] = useState('SG')
  const [context, setContext] = useState('')
  const lookup = useLookup<PageLookupResult>()
  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const { id, term } = pageIdFrom(q)
    if (id) launch('meta-brand', { pageId: id, pageName: `Page ${id}`, country, context })
    else lookup.run('meta-pages', { term, country })
  }
  return (
    <form onSubmit={submit}>
      <div className="form-grid">
        <Field label="Brand name, Facebook page URL or Page ID" hint="A Page ID or Ad Library link skips the search step.">
          <input className="input" value={q} onChange={e => setQ(e.target.value)} placeholder="e.g. Lumiere Aesthetics or https://www.facebook.com/ads/library/?view_all_page_id=123" required />
        </Field>
        <Field label="Country"><CountrySelect value={country} onChange={setCountry} allowAll /></Field>
      </div>
      <div style={{ marginTop: 12 }}><ContextField value={context} onChange={setContext} placeholder="e.g. We are building a campaign brief to compete with this brand" /></div>
      <SubmitRow busy={busy || lookup.loading} label="Find page">{lookup.loading ? <span className="muted small">{lookup.phase}… (about a minute)</span> : null}</SubmitRow>
      {lookup.error ? <div style={{ marginTop: 12 }}><ErrorPanel title="Page search failed">{lookup.error}</ErrorPanel></div> : null}
      {lookup.result ? (
        <Picker
          items={lookup.result.pages}
          empty="No pages found. Try the exact brand name, or paste the page's Ad Library link."
          onPick={p => launch('meta-brand', { pageId: p.pageId, pageName: p.pageName, country, context })}
          render={p => (
            <>
              <div className="alert-body">
                <div className="alert-top"><span className="plat plat-meta">Meta</span><span>Page ID {p.pageId}</span></div>
                <div className="alert-name">{p.pageName}</div>
                <div className="alert-detail">{p.platforms.join(', ').toLowerCase() || 'platforms unknown'}</div>
              </div>
              <span className="alert-tag">{p.adCount} ads seen</span>
            </>
          )}
        />
      ) : null}
    </form>
  )
}

function MetaCategoryForm({ launch, busy }: { launch: Launch; busy: boolean }) {
  const [keyword, setKeyword] = useState('')
  const [country, setCountry] = useState('SG')
  const [language, setLanguage] = useState('ALL')
  const [context, setContext] = useState('')
  const [competitors, setCompetitors] = useState('')
  const [activeOnly, setActiveOnly] = useState(true)
  return (
    <form onSubmit={e => { e.preventDefault(); launch('meta-category', { keyword, country, language, context, competitors, activeOnly }) }}>
      <div className="form-grid">
        <Field label="Category keyword" hint="Pulls up to 200 ads, then Claude drops off-topic ones and advertisers from other markets. You can see what was dropped and why.">
          <input className="input" value={keyword} onChange={e => setKeyword(e.target.value)} placeholder="e.g. ultherapy, teeth whitening, pilates" required />
        </Field>
        <Field label="Country"><CountrySelect value={country} onChange={setCountry} allowAll /></Field>
      </div>
      <div className="form-grid" style={{ marginTop: 12 }}>
        <ContextField value={context} onChange={setContext} placeholder="e.g. We're a doctor-led clinic in Tanjong Pagar. Also guides what counts as relevant." />
        <Field label="Known competitors (optional)" hint="Facebook page IDs or Ad Library links, one per line, up to 10. Their ads are always included.">
          <textarea className="textarea" rows={2} value={competitors} onChange={e => setCompetitors(e.target.value)} placeholder={'e.g. 104532198765432\nhttps://www.facebook.com/ads/library/?view_all_page_id=...'} />
        </Field>
      </div>
      <div className="form-grid" style={{ marginTop: 12 }}>
        <Field label="Ad language">
          <select className="select" value={language} onChange={e => setLanguage(e.target.value)}>
            <option value="ALL">Any language</option><option value="en">English</option><option value="zh">Chinese</option><option value="ms">Malay</option><option value="id">Indonesian</option><option value="th">Thai</option>
          </select>
        </Field>
        <Field label="Which ads">
          <label className="check-row"><input type="checkbox" checked={activeOnly} onChange={e => setActiveOnly(e.target.checked)} /> Active ads only <span className="muted small">(leaves out ended campaigns)</span></label>
        </Field>
      </div>
      <SubmitRow busy={busy} label="Map the category" />
    </form>
  )
}

function GoogleForm({ launch, busy }: { launch: Launch; busy: boolean }) {
  const [q, setQ] = useState('')
  const [country, setCountry] = useState('SG')
  const [context, setContext] = useState('')
  const lookup = useLookup<AdvertiserLookupResult>()
  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const isDomain = /\.[a-z]{2,}(\/|$)/i.test(q.trim()) && !q.includes(' ')
    lookup.run('google-advertisers', isDomain ? { domain: q, country } : { term: q, country })
  }
  return (
    <form onSubmit={submit}>
      <div className="form-grid">
        <Field label="Advertiser name or website" hint="A domain (e.g. brand.com.sg) is usually the most reliable match.">
          <input className="input" value={q} onChange={e => setQ(e.target.value)} placeholder="e.g. lumiere.sg or Lumiere Aesthetics" required />
        </Field>
        <Field label="Region"><CountrySelect value={country} onChange={setCountry} allowAll /></Field>
      </div>
      <div style={{ marginTop: 12 }}><ContextField value={context} onChange={setContext} /></div>
      <SubmitRow busy={busy || lookup.loading} label="Find advertiser">{lookup.loading ? <span className="muted small">{lookup.phase}… (about a minute)</span> : null}</SubmitRow>
      {lookup.error ? <div style={{ marginTop: 12 }}><ErrorPanel title="Advertiser search failed">{lookup.error}</ErrorPanel></div> : null}
      {lookup.result ? (
        <Picker
          items={lookup.result.advertisers}
          empty="No advertisers found. Try the website domain instead of the name."
          onPick={a => launch('google-ads', { advertiserId: a.advertiserId, advertiserName: a.advertiserName, country, context })}
          render={a => (
            <>
              <div className="alert-body">
                <div className="alert-top"><span className="plat plat-google">Google</span><span>{a.surfaces.join(', ').toLowerCase()}</span></div>
                <div className="alert-name">{a.advertiserName}</div>
                <div className="alert-detail">{Object.entries(a.formats).map(([k, v]) => `${v} ${k.toLowerCase()}`).join(' · ')}</div>
              </div>
              <span className="alert-tag">{a.adCount} ads seen</span>
            </>
          )}
        />
      ) : null}
    </form>
  )
}

// ── Shared bits ──────────────────────────────────────────────
const roastTone = (s: number) => (s >= 7 ? 'good' : s >= 4 ? 'warn' : 'bad')
const PLAT: Record<string, string> = { FACEBOOK: 'FB', INSTAGRAM: 'IG', MESSENGER: 'MSG', AUDIENCE_NETWORK: 'AN', THREADS: 'THR', WHATSAPP: 'WA' }

function Sections({ sections, render }: { sections: StrategySection[]; render?: (s: StrategySection, i: number) => React.ReactNode }) {
  return (
    <div className="stack">
      {sections.map((s, i) => (
        <div key={i} className="angle">
          <div className="label" style={{ marginBottom: 4 }}>{String(i + 1).padStart(2, '0')}</div>
          <h4>{s.headline}</h4>
          <p style={{ fontSize: 13 }}>{s.summary}</p>
          {render?.(s, i)}
        </div>
      ))}
    </div>
  )
}

// ── Ad search (instant, in the browser) ──────────────────────
const fold = (t: string) => t.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
const termsOf = (q: string) => fold(q).split(/\s+/).filter(Boolean)
/** Every word must appear somewhere in the ad: page, headline, copy, CTA, link or merged pages. */
function adMatches(text: string, terms: string[]) {
  if (!terms.length) return true
  const t = fold(text)
  return terms.every(w => t.includes(w))
}
const metaText = (a: MetaAd) => [a.pageName, a.headline, a.body, a.cta, a.linkUrl, ...(a.otherPages || [])].filter(Boolean).join(' \n ')

/** Wraps search words in <mark>. */
function Hl({ text, terms }: { text: string; terms: string[] }) {
  if (!terms.length || !text) return <>{text}</>
  const esc = terms.map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  const parts = text.split(new RegExp(`(${esc.join('|')})`, 'gi'))
  return <>{parts.map((p, i) => (i % 2 ? <mark key={i}>{p}</mark> : p))}</>
}

function AdSearch({ value, onChange, shown, total, placeholder }: { value: string; onChange: (v: string) => void; shown: number; total: number; placeholder?: string }) {
  return (
    <div className="ad-search">
      <div className="ad-search-box">
        <IconSearch width={15} height={15} />
        <input className="input" type="search" value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder ?? 'Search ads: brand, product, offer, words in the copy…'} aria-label="Search ads"
          onKeyDown={e => { if (e.key === 'Escape') onChange('') }} />
        {value ? <button type="button" className="ad-search-clear" onClick={() => onChange('')} aria-label="Clear search">×</button> : null}
      </div>
      <span className="muted small" aria-live="polite">{value ? `${shown} of ${total} ads match` : `${total} ads`}</span>
    </div>
  )
}

function MetaAdCard({ ad, terms = [], drop, showPage }: { ad: MetaAd; terms?: string[]; drop?: DroppedAd; showPage?: boolean }) {
  return (
    <div className="media-card" style={!ad.isActive ? { opacity: 0.75 } : undefined}>
      <div className="media-thumb square">
        {ad.format === 'video' && ad.videoUrl ? (
          <video src={ad.videoUrl} poster={ad.imageUrl} controls preload="none" />
        ) : (
          <Thumb src={ad.imageUrl} alt={ad.headline || ad.pageName} />
        )}
        <div className="corner">
          <span className={`badge ${ad.isActive ? 'tone-good' : 'tone-neutral'}`}>{ad.isActive ? 'Active' : 'Ended'}</span>
          <span className="badge tone-neutral">{ad.format}</span>
        </div>
        {ad.roast ? <div className="corner-r"><span className={`badge tone-${roastTone(ad.roast.score)}`} style={{ fontSize: 12 }}>{ad.roast.score}/10</span></div> : null}
      </div>
      <div className="media-body">
        {ad.roast ? (
          <div>
            <div className="bar-track" style={{ height: 5 }}><div className="bar-fill" style={{ width: `${ad.roast.score * 10}%`, background: `var(--${roastTone(ad.roast.score)})` }} /></div>
            <p className="small secondary" style={{ marginTop: 6 }}>{ad.roast.blurb}</p>
          </div>
        ) : null}
        {drop ? <div className="drop-note"><span className={`badge ${DROP_LABEL[drop.kind].tone}`}>{DROP_LABEL[drop.kind].label}</span> <span className="muted tiny">{drop.reason}</span></div> : null}
        {showPage ? <div className="tiny muted ellipsis" title={ad.pageName}><Hl text={ad.pageName} terms={terms} />{ad.otherPages?.length ? ` +${ad.otherPages.length} more pages` : ''}</div> : null}
        {ad.headline ? <div className="small" style={{ fontWeight: 700 }}><Hl text={ad.headline} terms={terms} /></div> : null}
        <div className={`media-caption${terms.length ? ' open' : ''}`} title={ad.body}>{ad.body ? <Hl text={ad.body} terms={terms} /> : <span className="muted">No copy</span>}</div>
        <div className="row" style={{ gap: 4 }}>
          {ad.cta ? <span className="pill">{ad.cta}</span> : null}
          {ad.platforms.map(p => <span key={p} className="badge tone-neutral">{PLAT[p] ?? p.slice(0, 3)}</span>)}
        </div>
        <div className="media-stats">
          {ad.daysRunning != null ? <span><b className={ad.daysRunning >= 30 ? 'text-good' : ''}>{ad.daysRunning}d</b> running</span> : null}
          {ad.variantCount > 1 ? <span><b>{ad.variantCount}</b> variants</span> : null}
          {ad.startDate ? <span>since {shortDate(ad.startDate)}</span> : null}
        </div>
        {ad.libraryUrl ? <a href={ad.libraryUrl} target="_blank" rel="noreferrer" className="small row" style={{ gap: 4 }}>Ad Library <IconExternal width={13} height={13} /></a> : null}
      </div>
    </div>
  )
}

function ExportCard({ data, note }: { data: unknown; note: string }) {
  const text = () => JSON.stringify(data, null, 2)
  return (
    <Card title="Export for a Claude report" note={note} action={<CopyButton text={text} label="Copy JSON" />}>
      <textarea className="textarea" readOnly rows={14} value={text()} style={{ fontFamily: 'ui-monospace, monospace', fontSize: 11.5 }} />
    </Card>
  )
}

// ── Meta brand ───────────────────────────────────────────────
type AdFilter = 'all' | 'active' | 'inactive' | 'video' | 'image' | 'carousel' | 'top'

function MetaBrandView({ run }: { run: Run<MetaBrandResult> }) {
  const r = run.result!
  const [tab, setTab] = useState<'strategy' | 'ads' | 'export'>('strategy')
  const [filter, setFilter] = useState<AdFilter>('all')
  const [shown, setShown] = useState(24)
  const [q, setQ] = useState('')
  const terms = termsOf(q)
  const active = r.ads.filter(a => a.isActive).length
  const scored = r.ads.filter(a => a.roast)
  const avg = scored.length ? scored.reduce((s, a) => s + a.roast!.score, 0) / scored.length : null
  const formats = (['image', 'video', 'carousel'] as const).map(f => ({ label: f, value: r.ads.filter(a => a.format === f).length }))
  const ctas = Object.entries(r.ads.reduce<Record<string, number>>((m, a) => ((m[a.cta || 'None'] = (m[a.cta || 'None'] || 0) + 1), m), {})).sort((a, b) => b[1] - a[1])
  const longest = [...r.ads].sort((a, b) => (b.daysRunning ?? 0) - (a.daysRunning ?? 0))[0]

  const list = useMemo(() => {
    const f: Record<AdFilter, (a: MetaAd) => boolean> = {
      all: () => true, active: a => a.isActive, inactive: a => !a.isActive, video: a => a.format === 'video', image: a => a.format === 'image', carousel: a => a.format === 'carousel', top: a => !!a.roast,
    }
    const t = termsOf(q)
    const l = r.ads.filter(a => f[filter](a) && adMatches(metaText(a), t))
    return filter === 'top' ? l.sort((a, b) => (b.roast?.score ?? 0) - (a.roast?.score ?? 0)) : l
  }, [r.ads, filter, q])

  return (
    <>
      <div className="kpis">
        <Kpi label="Unique ads" value={r.ads.length} sub={r.rawCount > r.ads.length ? `${r.rawCount - r.ads.length} duplicate variants grouped` : `${r.rawCount} pulled`} tip="Variants of the same creative (same collation ID, or same headline and copy) are grouped into one." />
        <Kpi label="Active" value={active} sub={`${r.ads.length - active} ended`} onClick={() => { setFilter('active'); setTab('ads') }} />
        <Kpi label="Avg ROAST score" value={avg == null ? DASH : `${avg.toFixed(1)}/10`} sub="AI-graded creative quality" tip="Claude scores each ad 1-10 on hook, clarity of offer, distinctiveness and persuasion." onClick={() => { setFilter('top'); setTab('ads') }} />
        <Kpi label="Longest running" value={longest?.daysRunning != null ? `${longest.daysRunning}d` : DASH} sub={longest?.headline ? <span className="ellipsis" style={{ display: 'block' }}>{longest.headline}</span> : undefined} tip="Ads that run a long time are usually the ones that work." />
      </div>

      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'strategy', label: 'Strategy read' }, { id: 'ads', label: 'Ads', count: r.ads.length }, { id: 'export', label: 'Export' }]} />

      {tab === 'strategy' && (
        <div className="grid-2" style={{ alignItems: 'start' }}>
          <Card title="Creative strategy" note="Written by Claude from every ad in this pull"><Sections sections={r.summary} /></Card>
          <div className="stack" style={{ gap: 20 }}>
            <Card title="Formats"><BarList rows={formats} format={v => `${v} (${Math.round((v / r.ads.length) * 100)}%)`} /></Card>
            <Card title="Messaging themes" note="Keyword signals in the ad copy">
              <div className="chips">{r.themes.length ? r.themes.map(t => <Chip key={t.label} count={t.hits}>{t.label}</Chip>) : <span className="muted small">No common themes detected.</span>}</div>
            </Card>
            <Card title="Calls to action"><div className="chips">{ctas.map(([k, v]) => <Chip key={k} count={v}>{k}</Chip>)}</div></Card>
          </div>
        </div>
      )}

      {tab === 'ads' && (
        <Card>
          <AdSearch value={q} onChange={setQ} shown={list.length} total={r.ads.length} />
          <div className="chips" style={{ marginBottom: 14 }}>
            {([['all', 'All'], ['active', 'Active'], ['inactive', 'Ended'], ['video', 'Video'], ['image', 'Image'], ['carousel', 'Carousel'], ['top', 'Top scored']] as [AdFilter, string][]).map(([k, l]) => (
              <Chip key={k} on={filter === k} onClick={() => setFilter(k)}>{l}</Chip>
            ))}
          </div>
          {list.length ? <div className="media-grid">{list.slice(0, shown).map(a => <MetaAdCard key={a.id} ad={a} terms={terms} />)}</div> : <p className="muted small">No ads match{q ? ` "${q}"` : ''}.</p>}
          {list.length > shown ? <div className="show-more" style={{ border: 0 }}><button className="btn sm" onClick={() => setShown(s => s + 24)}>Show more ({list.length - shown} left)</button></div> : null}
        </Card>
      )}

      {tab === 'export' && <ExportCard data={{ page: r.pageName, country: r.country, strategy: r.summary, ads: r.ads }} note="Paste into Claude to write a longer competitor report." />}
    </>
  )
}

// ── Meta category ────────────────────────────────────────────
const DROP_LABEL: Record<DropKind, { label: string; note: string; tone: string }> = {
  'off-topic': { label: 'Off-topic', note: 'Matched the keyword but is not about the category.', tone: 'tone-bad' },
  'out-of-market': { label: 'Other market', note: 'Advertiser sells to a different country; its ads only reached this one.', tone: 'tone-warn' },
  adjacent: { label: 'Adjacent', note: 'A neighbouring category. Not analysed, but worth a look.', tone: 'tone-neutral' },
  excluded: { label: 'Excluded by you', note: 'Removed in a re-analysis.', tone: 'tone-neutral' },
}

function MetaCategoryView({ run, launch }: { run: Run<MetaCategoryResult>; launch: Launch }) {
  const r = run.result!
  const [tab, setTab] = useState<'analysis' | 'advertisers' | 'examples' | 'filtered' | 'export'>('analysis')
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [q, setQ] = useState('')
  const [scope, setScope] = useState<'all' | 'analysed' | 'filtered'>('all')
  const [shown, setShown] = useState(24)
  const totalAds = r.pages.reduce((s, p) => s + p.adCount, 0)
  const active = r.pages.reduce((s, p) => s + p.activeCount, 0)
  const zip = (section: number | 'all') => `/api/ads/zip?run=${run.id}&section=${section}`
  const dropped = r.dropped || []
  const unclear = new Set(r.marketUnclear || [])
  const canExclude = !!r.ads
  const toggle = (id: string) => setPicked(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const reanalyse = () => launch('meta-category', { ...run.input, fromRun: run.id, exclude: [...picked] })
  // Every ad pulled: the analysed ones, then the filtered-out ones (older runs only have the examples).
  const pool = useMemo(() => [
    ...(r.ads || r.samples).map(ad => ({ ad, drop: undefined as DroppedAd | undefined })),
    ...dropped.map(d => ({ ad: d.ad, drop: d })),
  ], [r.ads, r.samples, dropped])
  const terms = termsOf(q)
  const matches = useMemo(() => {
    const t = termsOf(q)
    return pool.filter(x => (scope === 'all' || (scope === 'analysed' ? !x.drop : !!x.drop)) && adMatches(metaText(x.ad), t))
  }, [pool, q, scope])
  return (
    <>
      {r.filterNote ? <div className="note-banner tone-warn">{r.filterNote}</div> : null}
      {r.fromRun ? <div className="note-banner">Re-analysed without {r.excluded?.length ?? 0} advertiser{r.excluded?.length === 1 ? '' : 's'}, using the ads from <a href={`/ads?run=${r.fromRun}`}>the original run</a>. No new scrape.</div> : null}
      <div className="kpis">
        {r.funnel
          ? <Kpi label="Ads analysed" value={r.funnel.analysed} sub={`of ${r.funnel.pulled} pulled · ${dropped.length} filtered out`} onClick={() => setTab('filtered')} tip="Pulled from the Ad Library, duplicates merged, off-topic and other-market ads removed, then capped at 8 per advertiser." />
          : <Kpi label="Ads found" value={r.rawCount} sub={`capped at 100 · ${active} active`} />}
        <Kpi label="Advertisers" value={r.pages.length} onClick={() => setTab('advertisers')} />
        <Kpi label="Top advertiser" value={r.pages[0] ? `${r.pages[0].adCount} ads` : DASH} sub={r.pages[0]?.pageName} />
        <Kpi label="Share of voice" value={r.pages[0] ? `${Math.round((r.pages[0].adCount / Math.max(1, totalAds)) * 100)}%` : DASH} sub="top advertiser's share of analysed ads" />
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[
        { id: 'analysis', label: 'Theme analysis', count: r.sections.length },
        { id: 'advertisers', label: 'Advertisers', count: r.pages.length },
        { id: 'examples', label: r.ads ? 'All ads' : 'Example ads', count: pool.length },
        ...(r.dropped ? [{ id: 'filtered' as const, label: 'Filtered out', count: dropped.length }] : []),
        { id: 'export', label: 'Export' },
      ]} />

      {tab === 'analysis' && (
        <Card title={`The "${r.keyword}" ad landscape`} note="Example ads per theme can be downloaded as a ZIP" action={<a className="btn sm" href={zip('all')}><IconDownload /> All examples (ZIP)</a>}>
          <Sections
            sections={r.sections}
            render={(s, i) => (s.adRefs?.length ? (
              <div style={{ marginTop: 12 }}>
                <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
                  {s.adRefs.map(ref => r.samples[ref]).filter(Boolean).map((a, k) => (
                    <a key={k} href={a.libraryUrl} target="_blank" rel="noreferrer" title={`${a.pageName}: ${a.headline}`} style={{ width: 120 }}>
                      <div className="media-thumb square" style={{ borderRadius: 8, border: '1px solid var(--border)' }}><Thumb src={a.imageUrl} alt={a.headline} /></div>
                      <div className="tiny muted ellipsis" style={{ marginTop: 4 }}>{a.pageName}</div>
                    </a>
                  ))}
                </div>
                <a className="btn sm" style={{ marginTop: 10 }} href={zip(i)}><IconDownload /> Download these</a>
              </div>
            ) : null)}
          />
        </Card>
      )}

      {tab === 'advertisers' && (
        <Card flush title="Who is advertising"
          note={canExclude ? 'Tick advertisers that do not belong, then re-analyse. Click a name to pull and score that advertiser.' : 'Click a row to pull and score that advertiser\'s ads'}
          action={canExclude ? <button className="btn sm primary" disabled={!picked.size} onClick={reanalyse}>{picked.size ? `Exclude ${picked.size} and re-analyse` : 'Exclude and re-analyse'}</button> : undefined}>
          <DataTable rows={r.pages} rowKey={p => p.pageId} initialSort={{ key: 'ads', dir: 'desc' }}
            onRowClick={p => launch('meta-brand', { pageId: p.pageId, pageName: p.pageName, country: r.country, context: String(run.input.context ?? '') })}
            columns={[
              ...(canExclude ? [{ key: 'x', label: 'Exclude', render: (p: (typeof r.pages)[number]) => (
                <label className="check-cell" onClick={e => e.stopPropagation()} title={`Exclude ${p.pageName}`}>
                  <input type="checkbox" checked={picked.has(p.pageId)} onChange={() => toggle(p.pageId)} aria-label={`Exclude ${p.pageName}`} />
                </label>
              ) }] : []),
              { key: 'name', label: 'Page', value: p => p.pageName, render: p => (
                <span className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                  <span>{p.pageName}</span>
                  {p.competitor ? <span className="badge tone-info">Named competitor</span> : null}
                  {unclear.has(p.pageId) ? <span className="badge tone-warn" title="Claude could not confirm this advertiser sells in this market">Market unclear</span> : null}
                </span>
              ) },
              { key: 'ads', label: 'Ads', align: 'right', highlight: true, value: p => p.adCount },
              { key: 'active', label: 'Active', align: 'right', value: p => p.activeCount },
              { key: 'share', label: 'Share', align: 'right', value: p => p.adCount / Math.max(1, totalAds), render: p => `${Math.round((p.adCount / Math.max(1, totalAds)) * 100)}%` },
              { key: 'formats', label: 'Formats', render: p => <span className="muted">{Object.entries(p.formats).map(([k, v]) => `${v} ${k}`).join(' · ')}</span> },
              { key: 'plat', label: 'Platforms', render: p => p.platforms.map(x => PLAT[x] ?? x).join(', ') },
            ]} />
        </Card>
      )}

      {tab === 'examples' && (
        <Card>
          <AdSearch value={q} onChange={v => { setQ(v); setShown(24) }} shown={matches.length} total={pool.length} />
          {dropped.length ? (
            <div className="chips" style={{ marginBottom: 14 }}>
              <Chip on={scope === 'all'} onClick={() => setScope('all')} count={pool.length}>All pulled</Chip>
              <Chip on={scope === 'analysed'} onClick={() => setScope('analysed')} count={pool.length - dropped.length}>Analysed</Chip>
              <Chip on={scope === 'filtered'} onClick={() => setScope('filtered')} count={dropped.length}>Filtered out</Chip>
            </div>
          ) : null}
          {matches.length
            ? <div className="media-grid">{matches.slice(0, shown).map(x => <MetaAdCard key={x.ad.id} ad={x.ad} terms={terms} drop={x.drop} showPage />)}</div>
            : <p className="muted small">No ads match{q ? ` "${q}"` : ''}.{scope !== 'all' ? ' Try "All pulled".' : ''}</p>}
          {matches.length > shown ? <div className="show-more" style={{ border: 0 }}><button className="btn sm" onClick={() => setShown(s => s + 24)}>Show more ({matches.length - shown} left)</button></div> : null}
        </Card>
      )}

      {tab === 'filtered' && (
        <>
          {r.funnel ? (
            <Card title="How the ads were narrowed down">
              <div className="funnel">
                {[
                  { label: 'Pulled', value: r.funnel.pulled, note: 'from the Ad Library' },
                  { label: 'Unique creatives', value: r.funnel.unique, note: 'variants and copies merged' },
                  { label: 'Relevant', value: r.funnel.relevant, note: 'on-topic and in market' },
                  { label: 'Analysed', value: r.ads?.length ?? r.funnel.analysed, note: r.funnel.capped ? `max 8 per advertiser (${r.funnel.capped} over the cap)` : 'max 8 per advertiser' },
                ].map((f, i) => (
                  <div key={f.label} className="funnel-step">
                    <div className="label">{i ? '→ ' : ''}{f.label}</div>
                    <div className="kpi-value">{f.value}</div>
                    <div className="muted tiny">{f.note}</div>
                  </div>
                ))}
              </div>
            </Card>
          ) : null}
          {(['off-topic', 'out-of-market', 'adjacent', 'excluded'] as DropKind[]).map(kind => {
            const list = dropped.filter(d => d.kind === kind)
            if (!list.length) return null
            return (
              <Card key={kind} title={<span className="row" style={{ gap: 8 }}><span className={`badge ${DROP_LABEL[kind].tone}`}>{DROP_LABEL[kind].label}</span><span>{list.length} ad{list.length === 1 ? '' : 's'}</span></span>} note={DROP_LABEL[kind].note}>
                <div className="drop-list">
                  {list.map(d => (
                    <a key={d.ad.id} className="drop-row" href={d.ad.libraryUrl} target="_blank" rel="noreferrer">
                      <div className="drop-thumb"><Thumb src={d.ad.imageUrl} alt={d.ad.headline || d.ad.pageName} /></div>
                      <div className="drop-body">
                        <div className="drop-top"><b>{d.ad.pageName}</b><span className="muted">· {d.reason}</span></div>
                        <div className="small secondary ellipsis">{d.ad.headline ? `${d.ad.headline}: ` : ''}{d.ad.body}</div>
                      </div>
                      <IconExternal width={13} height={13} />
                    </a>
                  ))}
                </div>
              </Card>
            )
          })}
          {!dropped.length ? <Card><p className="muted small">Nothing was filtered out. Every ad looked on-topic and in market.</p></Card> : null}
        </>
      )}

      {tab === 'export' && <ExportCard data={{ keyword: r.keyword, country: r.country, analysis: r.sections, advertisers: r.pages, examples: r.samples, filteredOut: dropped.map(d => ({ page: d.ad.pageName, kind: d.kind, reason: d.reason })) }} note="Paste into Claude to write a category report." />}
    </>
  )
}

// ── Google ───────────────────────────────────────────────────
function GoogleView({ run }: { run: Run<GoogleAdsResult> }) {
  const r = run.result!
  const [tab, setTab] = useState<'analysis' | 'ads' | 'export'>('analysis')
  const [fmt, setFmt] = useState('all')
  const [q, setQ] = useState('')
  const gTerms = termsOf(q)
  const active = r.ads.filter(a => a.isActive).length
  const surfaces = [...r.ads.flatMap(a => a.surfaces).reduce((m, s) => m.set(s, (m.get(s) || 0) + 1), new Map<string, number>())].sort((a, b) => b[1] - a[1])
  const formats = [...new Set(r.ads.map(a => a.format))]
  const list = r.ads.filter(a => (fmt === 'all' || a.format === fmt) && adMatches([a.advertiserName, a.headline, a.description, a.cta].join(' '), gTerms))
  const avgDays = r.ads.reduce((s, a) => s + a.servedDays, 0) / Math.max(1, r.ads.length)
  return (
    <>
      <div className="kpis">
        <Kpi label="Ads" value={r.ads.length} sub={`${formats.length} formats`} />
        <Kpi label="Active in last 30 days" value={active} sub={`${r.ads.length - active} older`} />
        <Kpi label="Surfaces" value={surfaces.length} sub={surfaces.slice(0, 3).map(s => s[0].toLowerCase()).join(', ')} tip="Where Google served the ads: Search, YouTube, Shopping, Display, Maps." />
        <Kpi label="Avg days served" value={Math.round(avgDays)} sub="per ad" />
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'analysis', label: 'Strategy read' }, { id: 'ads', label: 'Ads', count: r.ads.length }, { id: 'export', label: 'Export' }]} />

      {tab === 'analysis' && (
        <div className="grid-2" style={{ alignItems: 'start' }}>
          <Card title="Google Ads strategy" note="Written by Claude from every ad in this pull"><Sections sections={r.sections} /></Card>
          <Card title="Surface mix"><BarList rows={surfaces.map(([label, value]) => ({ label: label.toLowerCase(), value }))} /></Card>
        </div>
      )}

      {tab === 'ads' && (
        <Card>
          <AdSearch value={q} onChange={setQ} shown={list.length} total={r.ads.length} placeholder="Search ads: headline, description, offer…" />
          <div className="row" style={{ marginBottom: 14, justifyContent: 'space-between' }}>
            <Segmented label="Format" value={fmt} onChange={setFmt} options={[{ id: 'all', label: 'All' }, ...formats.map(f => ({ id: f, label: f.toLowerCase() }))]} />
            <span className="muted small">Previews are Google's thumbnails; search ads render small.</span>
          </div>
          <div className="media-grid">
            {list.map(a => <GoogleAdCard key={a.creativeId} ad={a} />)}
          </div>
        </Card>
      )}
      {tab === 'export' && <ExportCard data={{ advertiser: r.advertiserName, region: r.country, strategy: r.sections, ads: r.ads }} note="Paste into Claude to write a longer competitor report." />}
    </>
  )
}

function GoogleAdCard({ ad }: { ad: GoogleAd }) {
  const impr = ad.impressions ? `${compact(ad.impressions.lowerBound ?? null)} to ${compact(ad.impressions.upperBound ?? null)}` : DASH
  return (
    <div className="media-card" style={!ad.isActive ? { opacity: 0.75 } : undefined}>
      <div className="media-thumb wide" style={{ background: 'var(--surface-alt)' }}>
        <Thumb src={proxied(ad.previewUrl)} alt={ad.headline || 'Google ad preview'} />
        <div className="corner"><span className={`badge ${ad.isActive ? 'tone-good' : 'tone-neutral'}`}>{ad.isActive ? 'Active' : 'Older'}</span><span className="badge tone-neutral">{ad.format.toLowerCase()}</span></div>
      </div>
      <div className="media-body">
        {ad.headline ? <div className="small" style={{ fontWeight: 700 }}>{ad.headline}</div> : null}
        {ad.description ? <div className="media-caption">{ad.description}</div> : null}
        <div className="row" style={{ gap: 4 }}>{ad.surfaces.map(s => <span key={s} className="badge tone-neutral">{s.toLowerCase()}</span>)}</div>
        <div className="media-stats">
          <span><b>{int(ad.servedDays)}</b> days</span>
          <span><b>{impr}</b> impr.</span>
          {ad.regions.length ? <span>{ad.regions.slice(0, 3).join(', ')}</span> : null}
        </div>
        <div className="muted tiny">{shortDate(ad.firstShown)} to {shortDate(ad.lastShown)}</div>
        <div className="row" style={{ gap: 10 }}>
          {ad.libraryUrl ? <a href={ad.libraryUrl} target="_blank" rel="noreferrer" className="small row" style={{ gap: 4 }}>Transparency Center <IconExternal width={13} height={13} /></a> : null}
          {ad.previewUrl ? <a href={`${proxied(ad.previewUrl)}&download=${ad.creativeId || 'google-ad'}.jpg`} className="small row" style={{ gap: 4 }}><IconDownload width={13} height={13} /> JPEG</a> : null}
        </div>
      </div>
    </div>
  )
}

export default function AdsTool() {
  return (
    <ToolPage
      tool="ads"
      renderForm={(mode, launch, busy) =>
        mode === 'meta-category' ? <MetaCategoryForm launch={launch} busy={busy} /> : mode === 'google-ads' ? <GoogleForm launch={launch} busy={busy} /> : <MetaBrandForm launch={launch} busy={busy} />
      }
      renderResult={(run, launch) =>
        run.mode === 'meta-category' ? <MetaCategoryView run={run} launch={launch} /> : run.mode === 'google-ads' ? <GoogleView run={run} /> : <MetaBrandView run={run} />
      }
    />
  )
}

