'use client'

import { useMemo, useState } from 'react'
import { ToolPage, type Launch } from '@/components/ToolPage'
import { ContextField, Field, SubmitRow } from '@/components/forms'
import { Bullets, Callout, Card, Chip, CopyButton, Kpi, Segmented, Tabs } from '@/components/ui'
import { DataTable } from '@/components/DataTable'
import { LineChart, type LineSeries } from '@/components/LineChart'
import { MarketPicker } from '@/components/MarketPicker'
import { pillarColor } from '@/components/pillars'
import { MAX_MARKETS, parseTerms, TREND_CATEGORIES, TREND_GEOS, TREND_TIME_RANGES } from '@/lib/trends-options'
import { trendsMarkets, type LegacyTrendsResult, type RelatedItem, type Run, type TermStats, type TrendsMarket, type TrendsResult } from '@/lib/types'

function Form({ launch, busy }: { launch: Launch; busy: boolean }) {
  const [terms, setTerms] = useState('')
  const [markets, setMarkets] = useState<string[]>(['SG'])
  const [timeRange, setTimeRange] = useState('')
  const [category, setCategory] = useState('')
  const [context, setContext] = useState('')
  const parsed = parseTerms(terms)
  return (
    <form onSubmit={e => { e.preventDefault(); if (markets.length) launch('explore', { terms: parsed, markets, timeRange, category, context }) }}>
      <Field label="Search terms" hint="Up to 5, separated by commas. Terms are compared on one shared scale.">
        <input className="input" value={terms} onChange={e => setTerms(e.target.value)} placeholder="e.g. ultherapy, hifu, thermage" required />
      </Field>
      {parsed.length > 1 ? (
        <div className="chips" style={{ marginTop: 8 }}>
          {parsed.map((t, i) => <span key={t} className="chip static"><span className="swatch" style={{ background: pillarColor(i) }} />{t}</span>)}
        </div>
      ) : null}
      <div className="grid-3" style={{ marginTop: 12, gap: 12, alignItems: 'start' }}>
        <div className="field">
          <span className="label">Markets</span>
          <MarketPicker options={TREND_GEOS} value={markets} onChange={setMarkets} max={MAX_MARKETS} />
          <span className="form-hint">Up to {MAX_MARKETS}. You can tick which ones to show on the chart afterwards.</span>
        </div>
        <Field label="Time range">
          <select className="select" value={timeRange} onChange={e => setTimeRange(e.target.value)}>{TREND_TIME_RANGES.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}</select>
        </Field>
        <Field label="Category" hint="Narrows ambiguous terms, e.g. “apple” in Food & Drink.">
          <select className="select" value={category} onChange={e => setCategory(e.target.value)}>{TREND_CATEGORIES.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}</select>
        </Field>
      </div>
      <div style={{ marginTop: 12 }}><ContextField value={context} onChange={setContext} placeholder="e.g. Planning Q1 content and search ads for a skin clinic" /></div>
      <SubmitRow busy={busy} label={`Pull Google Trends${markets.length > 1 ? ` for ${markets.length} markets` : ''}`}>
        {!markets.length ? <span className="small text-bad">Pick at least one market</span> : null}
      </SubmitRow>
    </form>
  )
}

type Tab = 'overview' | 'related' | 'regions' | 'opportunities'
type View = 'markets' | 'terms'

function Momentum({ s }: { s: TermStats }) {
  if (s.momentum == null) return <span className="muted">no trend data</span>
  const cls = s.direction === 'rising' ? 'text-good' : s.direction === 'falling' ? 'text-bad' : 'muted'
  return <span className={cls} style={{ fontWeight: 600 }}>{s.momentum > 0 ? '▲' : s.momentum < 0 ? '▼' : ''} {Math.abs(s.momentum)}% last quarter</span>
}

function growth(r: RelatedItem) {
  // Google shows a huge jump as "Breakout" (over +5000%)
  return /breakout/i.test(r.formatted) || r.value >= 5000 ? <span className="badge tone-good">Breakout</span> : <span className="num text-good" style={{ fontWeight: 600 }}>{r.formatted}</span>
}

function Result({ run }: { run: Run<TrendsResult | LegacyTrendsResult> }) {
  const r = run.result!
  const all = useMemo(() => trendsMarkets(r), [r])
  const markets = all.filter(m => !m.error)
  const failed = all.filter(m => m.error)
  const multiMarket = markets.length > 1
  const multiTerm = r.terms.length > 1
  // Colours follow the entity: market i keeps colour i (by position in this run), term j keeps colour j.
  const marketColor = (geo: string) => pillarColor(markets.findIndex(m => m.geo === geo))

  const [tab, setTab] = useState<Tab>('overview')
  const [view, setView] = useState<View>(multiMarket ? 'markets' : 'terms')
  const [term, setTerm] = useState(0)
  const [market, setMarket] = useState(markets[0]?.geo ?? '')
  const [shown, setShown] = useState<string[]>(markets.map(m => m.geo))
  const cur: TrendsMarket = markets.find(m => m.geo === market) ?? markets[0]
  const rel = cur.related[term] ?? cur.related[0]

  const toggleShown = (geo: string) => setShown(s => (s.includes(geo) ? (s.length > 1 ? s.filter(g => g !== geo) : s) : [...s, geo]))

  // Chart: either one term across the ticked markets, or every term within one market.
  const chart = useMemo(() => {
    if (view === 'markets') {
      const vis = markets.filter(m => shown.includes(m.geo))
      const base = vis.reduce((a, b) => (b.timeline.length > a.timeline.length ? b : a), vis[0])
      // Align by position from the end, so markets with slightly different period counts still line up.
      const len = base.timeline.length
      const series: LineSeries[] = vis.map(m => {
        const off = len - m.timeline.length
        return { name: m.name, color: marketColor(m.geo), values: base.timeline.map((_, k) => (k - off >= 0 ? m.timeline[k - off]?.values[term] ?? null : null)) }
      })
      return { labels: base.timeline.map(p => p.label), series, partial: !!base.timeline[len - 1]?.partial }
    }
    return {
      labels: cur.timeline.map(p => p.label),
      series: r.terms.map((t, i) => ({ name: t, color: pillarColor(i), values: cur.timeline.map(p => p.values[i]) })),
      partial: !!cur.timeline[cur.timeline.length - 1]?.partial,
    }
  }, [view, markets, shown, term, cur, r.terms]) // eslint-disable-line react-hooks/exhaustive-deps

  const tiles = view === 'markets'
    ? markets.filter(m => shown.includes(m.geo)).map(m => ({ key: m.geo, label: m.name, color: marketColor(m.geo), s: m.stats[term] }))
    : cur.stats.map((s, i) => ({ key: s.term, label: s.term, color: pillarColor(i), s }))
  const showSwatch = (view === 'markets' && multiMarket) || (view === 'terms' && multiTerm)

  const marketSelect = multiMarket ? (
    <Segmented label="Market" value={cur.geo} onChange={setMarket} options={markets.map(m => ({ id: m.geo, label: m.name }))} />
  ) : null
  const termSelect = multiTerm ? (
    <Segmented label="Term" value={String(term)} onChange={v => setTerm(Number(v))} options={r.terms.map((t, i) => ({ id: String(i), label: t }))} />
  ) : null

  return (
    <>
      {failed.length ? <p className="muted small">No usable data for {failed.map(m => m.name).join(', ')}. Google needs more searches there; try a longer time range.</p> : null}

      <Tabs<Tab> value={tab} onChange={setTab} tabs={[
        { id: 'overview', label: 'Overview' },
        { id: 'related', label: 'Related searches' },
        { id: 'regions', label: 'Regions' },
        { id: 'opportunities', label: 'Opportunities', count: r.insights.opportunities.length },
      ]} />

      {tab === 'overview' && (
        <>
          <Callout label="What the searches say" action={<button className="btn sm" onClick={() => setTab('opportunities')}>→ See opportunities</button>}>
            {r.insights.summary}
            <div className="muted small" style={{ marginTop: 6 }}>{r.insights.momentum}</div>
          </Callout>
          {/* What the chart and tiles compare (only needed with several markets) */}
          {multiMarket ? <Card>
            <div className="stack" style={{ gap: 12 }}>
              {multiMarket && multiTerm ? (
                <div className="row" style={{ gap: 12 }}>
                  <span className="label" style={{ width: 70 }}>Compare</span>
                  <Segmented<View> label="Compare" value={view} onChange={setView} options={[{ id: 'markets', label: 'Markets' }, { id: 'terms', label: 'Terms' }]} />
                </div>
              ) : null}
              {view === 'markets' ? (
                <>
                  {termSelect ? <div className="row" style={{ gap: 12 }}><span className="label" style={{ width: 70 }}>Term</span>{termSelect}</div> : null}
                  <div className="row" style={{ gap: 12, alignItems: 'flex-start' }}>
                    <span className="label" style={{ width: 70, paddingTop: 6 }}>Show</span>
                    <div className="chips" role="group" aria-label="Markets shown on the chart">
                      {markets.map(m => (
                        <button key={m.geo} type="button" className="chip" aria-pressed={shown.includes(m.geo)} onClick={() => toggleShown(m.geo)}>
                          <span className="picker-check" aria-hidden="true" style={shown.includes(m.geo) ? { background: marketColor(m.geo), borderColor: marketColor(m.geo), color: '#fff' } : undefined}>{shown.includes(m.geo) ? '✓' : ''}</span>
                          {m.name}
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              ) : marketSelect ? (
                <div className="row" style={{ gap: 12 }}><span className="label" style={{ width: 70 }}>Market</span>{marketSelect}</div>
              ) : null}
            </div>
          </Card> : null}

          <div className="kpis">
            {tiles.map(t => (
              <Kpi
                key={t.key}
                label={t.label}
                value={<span className="row" style={{ gap: 8, flexWrap: 'nowrap' }}>{showSwatch ? <span className="swatch" style={{ background: t.color, width: 10, height: 10 }} /> : null}{t.s?.average ?? '—'}</span>}
                sub={t.s ? <><Momentum s={t.s} /><br /><span className="muted">{t.s.peak ? `peak ${t.s.peak.value} · ${t.s.peak.label}` : ''}</span></> : null}
                tip={view === 'markets' ? 'Average relative interest in this market (100 = its own busiest point). Markets are scaled separately.' : 'Average relative interest, on a scale shared by all terms in this market.'}
              />
            ))}
          </div>

          <Card
            title={view === 'markets' ? `“${r.terms[term]}” by market` : `Search interest${multiMarket ? ` in ${cur.name}` : ''}`}
            note={`${!multiMarket ? `${cur.name} · ` : ''}${r.timeRangeLabel}${r.category ? ` · ${r.category}` : ''} · relative interest 0 to 100${view === 'markets' && multiMarket ? ' · each market scaled on its own, so compare shape and timing, not height' : multiTerm ? ', one scale for all terms' : ''}${chart.partial ? ' · dashed = period still in progress' : ''}`}
          >
            {chart.series.length > 1 ? (
              <div className="legend" style={{ marginBottom: 10 }}>{chart.series.map(s => <span key={s.name}><i style={{ background: s.color }} />{s.name}</span>)}</div>
            ) : null}
            <LineChart labels={chart.labels} series={chart.series} partialLast={chart.partial} />
            <p className="muted tiny" style={{ marginTop: 8 }}>Google Trends shows relative interest, not search volume. 100 is the busiest point in each view.</p>
          </Card>
          {r.insights.marketNotes?.length ? (
            <Card title="Market by market">
              <div className="stack" style={{ gap: 10 }}>
                {r.insights.marketNotes.map((m, i) => {
                  const mk = markets.find(x => x.name.toLowerCase() === m.market.toLowerCase())
                  return (
                    <div key={i} className="row" style={{ gap: 10, flexWrap: 'nowrap', alignItems: 'baseline' }}>
                      <span className="swatch" style={{ background: mk ? marketColor(mk.geo) : 'var(--border-strong)' }} />
                      <span style={{ fontWeight: 600, minWidth: 110 }}>{m.market}</span>
                      <span className="secondary">{m.note}</span>
                    </div>
                  )
                })}
              </div>
            </Card>
          ) : null}
          <div className="grid-2">
            <Card title="Seasonality"><p className="prose">{r.insights.seasonality}</p></Card>
            <Card title="Notable peaks">
              {r.insights.peaks.length ? (
                <div className="stack" style={{ gap: 10 }}>
                  {r.insights.peaks.map((p, i) => <div key={i}><div style={{ fontWeight: 600 }}>{p.when}</div><div className="small secondary">{p.likelyCause}</div></div>)}
                </div>
              ) : <p className="muted">No clear spikes.</p>}
            </Card>
          </div>
        </>
      )}

      {tab === 'related' && (
        <>
          <div className="row" style={{ gap: 12 }}>{marketSelect}{termSelect}</div>
          <div className="grid-2" style={{ alignItems: 'start' }}>
            <Card flush title="Rising searches" note={`Growing fastest for “${rel.term}” in ${cur.name}`}>
              <DataTable rows={rel.queriesRising} rowKey={x => x.label} empty="Google shows no rising searches here." columns={[
                { key: 'q', label: 'Search', value: x => x.label },
                { key: 'g', label: 'Growth', align: 'right', highlight: true, value: x => x.value, render: growth },
              ]} />
            </Card>
            <Card flush title="Top searches" note={`Most searched alongside “${rel.term}” in ${cur.name}`}>
              <DataTable rows={rel.queriesTop} rowKey={x => x.label} empty="Google shows no top searches here." columns={[
                { key: 'q', label: 'Search', value: x => x.label },
                { key: 'v', label: 'Interest', align: 'right', highlight: true, value: x => x.value, render: x => (
                  <span className="row" style={{ gap: 8, flexWrap: 'nowrap', justifyContent: 'flex-end' }}>
                    <span className="bar-track" style={{ width: 80 }}><span className="bar-fill" style={{ display: 'block', width: `${x.value}%` }} /></span>
                    <span className="num" style={{ minWidth: 24 }}>{x.value}</span>
                  </span>
                ) },
              ]} />
            </Card>
          </div>
          <div className="grid-2" style={{ alignItems: 'start' }}>
            <Card title="Rising topics" note="Broader subjects gaining interest">
              <div className="chips">{rel.topicsRising.length ? rel.topicsRising.map(t => <Chip key={t.label}>{t.label} <span className="text-good" style={{ fontWeight: 600 }}>{/breakout/i.test(t.formatted) ? 'Breakout' : t.formatted}</span></Chip>) : <span className="muted small">None</span>}</div>
            </Card>
            <Card title="Top topics">
              <div className="chips">{rel.topicsTop.length ? rel.topicsTop.map(t => <Chip key={t.label} count={t.value}>{t.label}{t.kind && t.kind !== 'Topic' ? <span className="muted"> · {t.kind}</span> : null}</Chip>) : <span className="muted small">None</span>}</div>
            </Card>
          </div>
        </>
      )}

      {tab === 'regions' && (
        <>
          {marketSelect ? <div className="row">{marketSelect}</div> : null}
          <Card flush title={`Interest by region · ${cur.name}`} note="Where searches are most concentrated, relative to population (100 = the region with the highest share)">
            <DataTable
              key={cur.geo}
              rows={cur.regions}
              rowKey={x => x.name}
              initialSort={{ key: 't0', dir: 'desc' }}
              empty="Google has no regional breakdown here. Try a longer time range."
              columns={[
                { key: 'name', label: 'Region', value: x => x.name },
                ...r.terms.map((t, i) => ({
                  key: `t${i}`, label: t, align: 'right' as const, highlight: i === 0, value: (x: TrendsMarket['regions'][number]) => x.values[i],
                  render: (x: TrendsMarket['regions'][number]) => (
                    <span className="row" style={{ gap: 8, flexWrap: 'nowrap', justifyContent: 'flex-end' }}>
                      <span className="bar-track" style={{ width: 70 }}><span className="bar-fill" style={{ display: 'block', width: `${x.values[i] ?? 0}%`, background: pillarColor(i) }} /></span>
                      <span className="num" style={{ minWidth: 24 }}>{x.values[i] ?? '—'}</span>
                    </span>
                  ),
                })),
              ]}
            />
          </Card>
        </>
      )}

      {tab === 'opportunities' && (
        <>
          <Card title="Opportunities" note="Timing, targeting and positioning, from the search data">
            <div className="grid-2" style={{ gap: 12 }}>
              {r.insights.opportunities.map((o, i) => <div key={i} className="angle"><h4>{o.idea}</h4><p>{o.rationale}</p></div>)}
            </div>
          </Card>
          <div className="grid-2" style={{ alignItems: 'start' }}>
            <Card title="Content ideas" note="Drawn from rising searches and topics"><Bullets items={r.insights.contentIdeas} /></Card>
            <Card title="Keyword ideas" note="For search ads and SEO, taken from the related searches" action={<CopyButton text={r.insights.keywordIdeas.join('\n')} label="Copy all" />}>
              <div className="chips">{r.insights.keywordIdeas.map(k => <span key={k} className="chip static">{k}</span>)}</div>
            </Card>
          </div>
          {r.insights.watchouts.length ? <Card title="Read with care"><Bullets items={r.insights.watchouts} tone="warn" /></Card> : null}
        </>
      )}
    </>
  )
}

export default function TrendsTool() {
  return <ToolPage tool="trends" renderForm={(_m, launch, busy) => <Form launch={launch} busy={busy} />} renderResult={run => <Result run={run} />} />
}
