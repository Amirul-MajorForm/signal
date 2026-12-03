'use client'

import { useMemo, useState } from 'react'
import { ToolPage, type Launch } from '@/components/ToolPage'
import { ContextField, Field, SubmitRow } from '@/components/forms'
import { Bullets, Callout, Card, Chip, Kpi, SentimentPill, Tabs } from '@/components/ui'
import { DataTable } from '@/components/DataTable'
import type { Run, SearchResult, SerpResult } from '@/lib/types'

function Form({ launch, busy }: { launch: Launch; busy: boolean }) {
  const [query, setQuery] = useState('')
  const [location, setLocation] = useState('Singapore')
  const [pages, setPages] = useState(3)
  const [context, setContext] = useState('')
  return (
    <form onSubmit={e => { e.preventDefault(); launch('serp', { query, location, pages, context }) }}>
      <div className="form-grid">
        <Field label="Keyword" hint="Specific queries give better maps. “ultherapy price singapore” beats “skin”.">
          <input className="input" value={query} onChange={e => setQuery(e.target.value)} placeholder="e.g. ultherapy price" required />
        </Field>
        <Field label="Location" hint="Added to the query and used as Google's country.">
          <input className="input" value={location} onChange={e => setLocation(e.target.value)} placeholder="Singapore" />
        </Field>
      </div>
      <div className="form-grid" style={{ marginTop: 12 }}>
        <ContextField value={context} onChange={setContext} placeholder="e.g. Client wants to rank for this treatment against bigger chains" />
        <Field label="Result pages">
          <select className="select" value={pages} onChange={e => setPages(Number(e.target.value))}>
            <option value={1}>1 page (top 10)</option><option value={3}>3 pages (top 30)</option><option value={5}>5 pages (top 50)</option>
          </select>
        </Field>
      </div>
      <SubmitRow busy={busy} label="Scrape and map results" />
    </form>
  )
}

type Tab = 'overview' | 'opportunities' | 'results'

function Result({ run }: { run: Run<SearchResult> }) {
  const r = run.result!
  const i = r.insights
  const [tab, setTab] = useState<Tab>('overview')
  const [type, setType] = useState<'all' | 'organic' | 'paid' | 'brand'>('all')
  const [domain, setDomain] = useState<string | null>(null)

  const domains = useMemo(() => {
    const m = new Map<string, number>()
    for (const x of r.results) if (x.domain) m.set(x.domain, (m.get(x.domain) || 0) + 1)
    return [...m.entries()].sort((a, b) => b[1] - a[1])
  }, [r.results])
  const rows = r.results.filter(x => (type === 'all' || (type === 'brand' ? x.aboutBrand : x.type === type)) && (!domain || x.domain === domain))
  const aboutCount = r.results.filter(x => x.aboutBrand).length
  const domainType = new Map(i.topDomains.map(d => [d.domain, d.type]))

  return (
    <>
      <div className="kpis">
        {r.brandMode ? (
          <Kpi label="About the brand" value={`${aboutCount} of ${r.totalResults}`} sub="the rest share the name but are something else" tip="Claude checks each result against the brand (and its website, if given). The analysis uses only these." onClick={() => { setType('brand'); setTab('results') }} />
        ) : (
          <Kpi label="Results" value={r.totalResults} sub={`${r.organicResults} organic · ${r.paidResults} paid`} />
        )}
        <Kpi label="Unique domains" value={domains.length} sub={domains[0] ? `${domains[0][0]} appears most (${domains[0][1]}x)` : undefined} />
        <Kpi label="Ads on the term" value={r.paidResults} sub={r.paidResults ? 'advertisers bidding' : 'nobody is bidding'} tip="Paid results seen across the scraped pages." onClick={() => { setType('paid'); setTab('results') }} />
        <Kpi label="Content gaps" value={i.contentGaps.length} sub="angles nobody covers" onClick={() => setTab('opportunities')} />
      </div>

      <Tabs<Tab> value={tab} onChange={setTab} tabs={[
        { id: 'overview', label: 'Overview' },
        { id: 'opportunities', label: 'Opportunities', count: i.positioningAngles.length },
        { id: 'results', label: 'SERP results', count: r.results.length },
      ]} />

      {tab === 'overview' && (
        <>
          <Callout label={r.brandMode ? 'What people see when they search the brand' : 'The landscape'} action={<button className="btn sm" onClick={() => setTab('opportunities')}>→ See opportunities</button>}>
            {i.executiveSummary}
            <div className="muted small" style={{ marginTop: 6 }}>Search intent: {i.searchIntent}</div>
          </Callout>
          <div className="grid-2">
            <Card title="Who ranks" note="Click a domain to see its results">
              <div className="stack" style={{ gap: 6 }}>
                {i.topDomains.map(d => (
                  <button key={d.domain} className="bar-row" style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer', font: 'inherit' }} onClick={() => { setDomain(d.domain); setType('all'); setTab('results') }}>
                    <span className="bar-label" style={{ textAlign: 'left' }} title={d.domain}>{d.domain}</span>
                    <span className="bar-track"><span className="bar-fill" style={{ display: 'block', width: `${(d.count / Math.max(...i.topDomains.map(x => x.count))) * 100}%` }} /></span>
                    <span className="bar-val">{d.count} · {d.type}</span>
                  </button>
                ))}
              </div>
            </Card>
            <Card title="Dominant themes" note="Across titles and snippets">
              <div className="stack" style={{ gap: 8 }}>
                {i.dominantThemes.map(t => (
                  <div key={t.theme} className="row" style={{ justifyContent: 'space-between' }}>
                    <span>{t.theme}</span>
                    <span className="row"><span className="muted small num">{t.count}</span><SentimentPill s={t.sentiment} /></span>
                  </div>
                ))}
              </div>
            </Card>
          </div>
          <div className="grid-2">
            <Card title="Key takeaways"><Bullets items={i.keyTakeaways} /></Card>
            <Card title="Who dominates and why"><Bullets items={i.competitorInsights} /></Card>
          </div>
        </>
      )}

      {tab === 'opportunities' && (
        <>
          <Card title="Positioning angles the client can own" note="Based on what competitors are not saying">
            <div className="grid-2" style={{ gap: 12 }}>
              {i.positioningAngles.map((a, k) => (
                <div key={k} className="angle">
                  <h4>{a.angle}</h4>
                  <p>{a.supporting}</p>
                  {a.evidence ? <p className="muted tiny" style={{ marginTop: 6 }}>Evidence: {a.evidence}</p> : null}
                </div>
              ))}
            </div>
          </Card>
          <Card title="Content gaps" note="Questions and formats missing from the results"><Bullets items={i.contentGaps} tone="warn" /></Card>
        </>
      )}

      {tab === 'results' && (
        <Card flush>
          <div className="row" style={{ padding: '14px 16px', borderBottom: '1px solid var(--border)' }}>
            <div className="chips">
              <Chip on={type === 'all'} onClick={() => setType('all')} count={r.results.length}>All</Chip>
              <Chip on={type === 'organic'} onClick={() => setType('organic')} count={r.organicResults}>Organic</Chip>
              <Chip on={type === 'paid'} onClick={() => setType('paid')} count={r.paidResults}>Paid</Chip>
              {r.brandMode ? <Chip on={type === 'brand'} onClick={() => setType('brand')} count={aboutCount}>About the brand</Chip> : null}
            </div>
            {domain ? <Chip on onClick={() => setDomain(null)}>{domain} ×</Chip> : null}
          </div>
          <DataTable<SerpResult>
            rows={rows}
            rowKey={(x, k) => `${x.url}-${k}`}
            initialSort={{ key: 'pos', dir: 'asc' }}
            dim={x => x.aboutBrand === false}
            empty="No results match."
            columns={[
              { key: 'title', label: 'Title', value: x => x.title, render: x => <a href={x.url} target="_blank" rel="noreferrer" className="ellipsis" style={{ display: 'block', maxWidth: 380 }} title={x.title}>{x.title || x.url}</a> },
              { key: 'pos', label: 'Rank', align: 'right', highlight: true, value: x => (x.page - 1) * 10 + x.position, render: x => (x.type === 'paid' ? `Ad, p${x.page}` : (x.page - 1) * 10 + x.position) },
              { key: 'domain', label: 'Domain', value: x => x.domain, render: x => <span>{x.domain}{domainType.get(x.domain) ? <span className="muted"> · {domainType.get(x.domain)}</span> : null}</span> },
              ...(r.brandMode ? [{ key: 'about', label: 'About brand', value: (x: SerpResult) => (x.aboutBrand ? 1 : 0), render: (x: SerpResult) => (x.aboutBrand ? <span className="badge tone-good">Yes</span> : <span className="badge tone-neutral">No</span>) }] : []),
              { key: 'type', label: 'Type', value: x => x.type, render: x => <span className={`badge ${x.type === 'paid' ? 'tone-warn' : 'tone-neutral'}`}>{x.type}</span> },
              { key: 'snip', label: 'Snippet', render: x => <span className="ellipsis muted" style={{ display: 'block', maxWidth: 420 }} title={x.description}>{x.description}</span> },
            ]}
          />
        </Card>
      )}
    </>
  )
}

export default function SearchTool() {
  return <ToolPage tool="search" renderForm={(_m, launch, busy) => <Form launch={launch} busy={busy} />} renderResult={run => <Result run={run} />} />
}

