'use client'

import { useMemo, useState } from 'react'
import { ToolPage, type Launch } from '@/components/ToolPage'
import { ContextField, Field, SubmitRow } from '@/components/forms'
import { Bullets, Callout, Card, Chip, CopyButton, Kpi, Segmented, Tabs } from '@/components/ui'
import { DataTable } from '@/components/DataTable'
import { LineChart } from '@/components/LineChart'
import { pillarColor } from '@/components/pillars'
import { parseTerms, TREND_CATEGORIES, TREND_GEOS, TREND_TIME_RANGES } from '@/lib/trends-options'
import type { RelatedItem, Run, TermStats, TrendsResult } from '@/lib/types'

function Form({ launch, busy }: { launch: Launch; busy: boolean }) {
  const [terms, setTerms] = useState('')
  const [geo, setGeo] = useState('SG')
  const [timeRange, setTimeRange] = useState('')
  const [category, setCategory] = useState('')
  const [context, setContext] = useState('')
  const parsed = parseTerms(terms)
  return (
    <form onSubmit={e => { e.preventDefault(); launch('explore', { terms: parsed, geo, timeRange, category, context }) }}>
      <Field label="Search terms" hint="Up to 5, separated by commas. Several terms are compared on one shared scale.">
        <input className="input" value={terms} onChange={e => setTerms(e.target.value)} placeholder="e.g. ultherapy, hifu, thermage" required />
      </Field>
      {parsed.length > 1 ? (
        <div className="chips" style={{ marginTop: 8 }}>
          {parsed.map((t, i) => <span key={t} className="chip static"><span className="swatch" style={{ background: pillarColor(i) }} />{t}</span>)}
        </div>
      ) : null}
      <div className="grid-3" style={{ marginTop: 12, gap: 12 }}>
        <Field label="Market">
          <select className="select" value={geo} onChange={e => setGeo(e.target.value)}>{TREND_GEOS.map(g => <option key={g.id} value={g.id}>{g.label}</option>)}</select>
        </Field>
        <Field label="Time range">
          <select className="select" value={timeRange} onChange={e => setTimeRange(e.target.value)}>{TREND_TIME_RANGES.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}</select>
        </Field>
        <Field label="Category" hint="Narrows ambiguous terms, e.g. “apple” in Food & Drink.">
          <select className="select" value={category} onChange={e => setCategory(e.target.value)}>{TREND_CATEGORIES.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}</select>
        </Field>
      </div>
      <div style={{ marginTop: 12 }}><ContextField value={context} onChange={setContext} placeholder="e.g. Planning Q1 content and search ads for a skin clinic" /></div>
      <SubmitRow busy={busy} label={parsed.length > 1 ? `Compare ${parsed.length} terms` : 'Pull Google Trends'} />
    </form>
  )
}

type Tab = 'overview' | 'related' | 'regions' | 'opportunities'

function Momentum({ s }: { s: TermStats }) {
  if (s.momentum == null) return <span className="muted">no trend data</span>
  const cls = s.direction === 'rising' ? 'text-good' : s.direction === 'falling' ? 'text-bad' : 'muted'
  return <span className={cls} style={{ fontWeight: 600 }}>{s.momentum > 0 ? '▲' : s.momentum < 0 ? '▼' : ''} {Math.abs(s.momentum)}% last quarter</span>
}

function growth(r: RelatedItem) {
  // Google shows a huge jump as "Breakout" (over +5000%)
  return /breakout/i.test(r.formatted) || r.value >= 5000 ? <span className="badge tone-good">Breakout</span> : <span className="num text-good" style={{ fontWeight: 600 }}>{r.formatted}</span>
}

function Result({ run }: { run: Run<TrendsResult> }) {
  const r = run.result!
  const [tab, setTab] = useState<Tab>('overview')
  const [term, setTerm] = useState(0)
  const multi = r.terms.length > 1
  const rel = r.related[term]
  const lastPartial = !!r.timeline[r.timeline.length - 1]?.partial
  const series = useMemo(() => r.terms.map((t, i) => ({ name: t, values: r.timeline.map(p => p.values[i]) })), [r])
  const allKeywords = r.insights.keywordIdeas.join('\n')

  return (
    <>
      <div className="kpis">
        {r.stats.map((s, i) => (
          <Kpi
            key={s.term}
            label={s.term}
            value={<span className="row" style={{ gap: 8, flexWrap: 'nowrap' }}>{multi ? <span className="swatch" style={{ background: pillarColor(i), width: 10, height: 10 }} /> : null}{s.average ?? '—'}</span>}
            sub={<><Momentum s={s} /><br /><span className="muted">{s.peak ? `peak ${s.peak.value} · ${s.peak.label}` : ''}</span></>}
            tip={multi ? 'Average relative interest over the period, on a scale shared by all terms (100 = the single busiest point across them).' : 'Average relative interest over the period (100 = the busiest point).'}
          />
        ))}
      </div>

      <Tabs<Tab> value={tab} onChange={setTab} tabs={[
        { id: 'overview', label: 'Overview' },
        { id: 'related', label: 'Related searches', count: r.related.reduce((s, x) => s + x.queriesRising.length, 0) || undefined },
        { id: 'regions', label: 'Regions', count: r.regions.length || undefined },
        { id: 'opportunities', label: 'Opportunities', count: r.insights.opportunities.length },
      ]} />

      {tab === 'overview' && (
        <>
          <Callout label="What the searches say" action={<button className="btn sm" onClick={() => setTab('opportunities')}>→ See opportunities</button>}>
            {r.insights.summary}
            <div className="muted small" style={{ marginTop: 6 }}>{r.insights.momentum}</div>
          </Callout>
          <Card title="Search interest over time" note={`${r.geoName} · ${r.timeRangeLabel}${r.category ? ` · ${r.category}` : ''} · relative interest 0 to 100${multi ? ', one scale for all terms' : ''}${lastPartial ? ' · dashed = period still in progress' : ''}`}>
            {multi ? (
              <div className="legend" style={{ marginBottom: 10 }}>{r.terms.map((t, i) => <span key={t}><i style={{ background: pillarColor(i) }} />{t}</span>)}</div>
            ) : null}
            <LineChart labels={r.timeline.map(p => p.label)} series={series} partialLast={lastPartial} />
            <p className="muted tiny" style={{ marginTop: 8 }}>Google Trends shows relative interest, not search volume. 100 is the busiest point in this view.</p>
          </Card>
          <div className="grid-2">
            <Card title="Seasonality"><p className="prose">{r.insights.seasonality}</p></Card>
            <Card title="Notable peaks">
              {r.insights.peaks.length ? (
                <div className="stack" style={{ gap: 10 }}>
                  {r.insights.peaks.map((p, i) => (
                    <div key={i}><div style={{ fontWeight: 600 }}>{p.when}</div><div className="small secondary">{p.likelyCause}</div></div>
                  ))}
                </div>
              ) : <p className="muted">No clear spikes.</p>}
            </Card>
          </div>
        </>
      )}

      {tab === 'related' && (
        <>
          {multi ? <Segmented label="Term" value={String(term)} onChange={v => setTerm(Number(v))} options={r.terms.map((t, i) => ({ id: String(i), label: t }))} /> : null}
          <div className="grid-2" style={{ alignItems: 'start' }}>
            <Card flush title="Rising searches" note={`Growing fastest for “${rel.term}”. Good for new content and keywords.`}>
              <DataTable rows={rel.queriesRising} rowKey={x => x.label} empty="Google shows no rising searches for this term." columns={[
                { key: 'q', label: 'Search', value: x => x.label },
                { key: 'g', label: 'Growth', align: 'right', highlight: true, value: x => x.value, render: growth },
              ]} />
            </Card>
            <Card flush title="Top searches" note={`Most searched alongside “${rel.term}”`}>
              <DataTable rows={rel.queriesTop} rowKey={x => x.label} empty="Google shows no top searches for this term." columns={[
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
        <Card flush title={`Interest by region · ${r.geoName}`} note="Where searches are most concentrated, relative to population (100 = the region with the highest share)">
          <DataTable
            rows={r.regions}
            rowKey={x => x.name}
            initialSort={{ key: 't0', dir: 'desc' }}
            empty="Google has no regional breakdown for this search. Try a longer time range."
            columns={[
              { key: 'name', label: 'Region', value: x => x.name },
              ...r.terms.map((t, i) => ({
                key: `t${i}`, label: t, align: 'right' as const, highlight: i === 0, value: (x: TrendsResult['regions'][number]) => x.values[i],
                render: (x: TrendsResult['regions'][number]) => (
                  <span className="row" style={{ gap: 8, flexWrap: 'nowrap', justifyContent: 'flex-end' }}>
                    <span className="bar-track" style={{ width: 70 }}><span className="bar-fill" style={{ display: 'block', width: `${x.values[i] ?? 0}%`, background: pillarColor(i) }} /></span>
                    <span className="num" style={{ minWidth: 24 }}>{x.values[i] ?? '—'}</span>
                  </span>
                ),
              })),
            ]}
          />
        </Card>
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
            <Card title="Keyword ideas" note="For search ads and SEO, taken from the related searches" action={<CopyButton text={allKeywords} label="Copy all" />}>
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
