'use client'

import { useMemo, useState } from 'react'
import { ToolPage, type Launch } from '@/components/ToolPage'
import { ContextField, Field, SubmitRow } from '@/components/forms'
import { Bullets, Callout, Card, Chip, Drawer, Kpi, SentimentBar, SentimentPill, Tabs } from '@/components/ui'
import { DataTable } from '@/components/DataTable'
import { shortDate, stars } from '@/lib/format'
import type { Review, ReviewsResult, Run } from '@/lib/types'

function Form({ launch, busy }: { launch: Launch; busy: boolean }) {
  const [query, setQuery] = useState('')
  const [location, setLocation] = useState('Singapore')
  const [places, setPlaces] = useState(20)
  const [context, setContext] = useState('')
  return (
    <form onSubmit={e => { e.preventDefault(); launch('scan', { query, location, places, context }) }}>
      <div className="form-grid">
        <Field label="Business, treatment or category"><input className="input" value={query} onChange={e => setQuery(e.target.value)} placeholder="e.g. ultherapy, dental implants, pilates studio" required /></Field>
        <Field label="Location"><input className="input" value={location} onChange={e => setLocation(e.target.value)} placeholder="Singapore" /></Field>
      </div>
      <div className="form-grid" style={{ marginTop: 12 }}>
        <ContextField value={context} onChange={setContext} />
        <Field label="Places to sample" hint="10 recent reviews per place. More places, more variety.">
          <select className="select" value={places} onChange={e => setPlaces(Number(e.target.value))}>
            <option value={10}>10 places</option><option value={20}>20 places</option><option value={40}>40 places</option>
          </select>
        </Field>
      </div>
      <SubmitRow busy={busy} label="Scrape and analyse reviews" />
    </form>
  )
}

type Tab = 'overview' | 'themes' | 'pitch' | 'reviews'

function Result({ run }: { run: Run<ReviewsResult> }) {
  const r = run.result!
  const [tab, setTab] = useState<Tab>('overview')
  const [theme, setTheme] = useState<string | null>(null)
  const [sent, setSent] = useState<'all' | Review['sentiment']>('all')
  const [star, setStar] = useState<number | null>(null)

  const byTheme = useMemo(() => {
    const m = new Map<string, Review[]>()
    for (const rv of r.reviews) for (const t of rv.themes) m.set(t.toLowerCase(), [...(m.get(t.toLowerCase()) || []), rv])
    return m
  }, [r.reviews])
  const themeReviews = theme ? byTheme.get(theme.toLowerCase()) ?? [] : []
  const filtered = r.reviews.filter(rv => (sent === 'all' || rv.sentiment === sent) && (star == null || Math.round(rv.rating) === star))
  const negThemes = r.keyThemes.filter(t => t.sentiment === 'negative')

  return (
    <>
      <div className="kpis">
        <Kpi label="Reviews analysed" value={r.totalReviews} sub={`from ${r.placesCount} places · ${r.rawCount} scraped`} tip="Reviews with a star rating and at least a sentence of text. Up to 60 go to Claude." />
        <Kpi label="Average rating" value={`${stars(r.averageRating)} ★`} sub="across the sample, not Google's overall score" />
        <Kpi label="Positive" value={`${r.sentiment.positive}%`} sub="share of reviews" tip="Claude's read of each review's tone, not just its star rating." onClick={() => { setSent('positive'); setTab('reviews') }} />
        <Kpi label="Negative" value={`${r.sentiment.negative}%`} sub={negThemes.length ? `mostly ${negThemes.slice(0, 2).map(t => t.theme.toLowerCase()).join(', ')}` : 'share of reviews'} onClick={() => { setSent('negative'); setTab('reviews') }} />
      </div>

      <Tabs<Tab>
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'overview', label: 'Overview' },
          { id: 'themes', label: 'Themes', count: r.keyThemes.length },
          { id: 'pitch', label: 'Pitch', count: r.pitchAngles.length },
          { id: 'reviews', label: 'Reviews', count: r.reviews.length },
        ]}
      />

      {tab === 'overview' && (
        <>
          <Callout label="What customers say" action={<button className="btn sm" onClick={() => setTab('pitch')}>→ See pitch angles</button>}>{r.executiveSummary}</Callout>
          <div className="grid-2">
            <Card title="Rating distribution" note={`${r.totalReviews} reviews · click a bar row to filter`}>
              <div className="stack" style={{ gap: 8 }}>
                {r.ratingDistribution.map(d => (
                  <button key={d.stars} className="bar-row" style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer', font: 'inherit' }} onClick={() => { setStar(d.stars); setSent('all'); setTab('reviews') }}>
                    <span className="bar-label" style={{ textAlign: 'left' }}>{d.stars} ★</span>
                    <span className="bar-track"><span className="bar-fill" style={{ display: 'block', width: `${d.pct}%`, background: d.stars >= 4 ? 'var(--good)' : d.stars === 3 ? 'var(--border-strong)' : 'var(--bad)' }} /></span>
                    <span className="bar-val">{d.count} ({d.pct}%)</span>
                  </button>
                ))}
              </div>
            </Card>
            <Card title="Sentiment">
              <SentimentBar {...r.sentiment} />
              <div style={{ marginTop: 18 }}>
                <div className="label" style={{ marginBottom: 8 }}>Most talked about</div>
                <div className="chips">
                  {r.keyThemes.slice(0, 8).map(t => (
                    <Chip key={t.theme} onClick={() => setTheme(t.theme)} count={t.mentions}>{t.theme}</Chip>
                  ))}
                </div>
              </div>
            </Card>
          </div>
          <div className="grid-2">
            <Card title="What they praise"><Bullets items={r.topPros} tone="good" /></Card>
            <Card title="What they complain about"><Bullets items={r.topCons} tone="bad" /></Card>
          </div>
        </>
      )}

      {tab === 'themes' && (
        <Card flush title="Themes" note="Click a theme to read the reviews behind it.">
          <DataTable
            rows={r.keyThemes}
            rowKey={t => t.theme}
            onRowClick={t => setTheme(t.theme)}
            initialSort={{ key: 'mentions', dir: 'desc' }}
            columns={[
              { key: 'theme', label: 'Theme', value: t => t.theme },
              { key: 'mentions', label: 'Mentions', align: 'right', highlight: true, value: t => t.mentions, title: "Claude's estimate across the sample" },
              { key: 'tagged', label: 'Reviews tagged', align: 'right', value: t => byTheme.get(t.theme.toLowerCase())?.length ?? 0 },
              { key: 'sent', label: 'Sentiment', value: t => t.sentiment, render: t => <SentimentPill s={t.sentiment} /> },
              { key: 'bar', label: 'Share', render: t => <div className="bar-track" style={{ width: 120 }}><div className="bar-fill" style={{ width: `${(t.mentions / Math.max(...r.keyThemes.map(k => k.mentions))) * 100}%` }} /></div> },
            ]}
          />
        </Card>
      )}

      {tab === 'pitch' && (
        <>
          <Callout label="Executive summary">{r.executiveSummary}</Callout>
          <Card title="Pitch angles" note="Ready to use. Each is backed by what reviewers actually wrote.">
            <div className="grid-2" style={{ gap: 12 }}>
              {r.pitchAngles.map((a, i) => (
                <div key={i} className="angle">
                  <h4>{a.angle}</h4>
                  <p>{a.supporting}</p>
                  {a.quote ? <p className="quote" style={{ marginTop: 8 }}>“{a.quote}”</p> : null}
                </div>
              ))}
            </div>
          </Card>
          <Card title="Notable quotes" note="Verbatim, with star rating. Initials only.">
            <div className="grid-2" style={{ gap: 12 }}>
              {r.notableQuotes.map((q, i) => (
                <div key={i} className={`angle`} style={{ borderLeftColor: q.rating >= 4 ? 'var(--good)' : q.rating <= 2 ? 'var(--bad)' : 'var(--warn)' }}>
                  <p className="quote">“{q.text}”</p>
                  <div className="quote-meta">{'★'.repeat(Math.round(q.rating))} · {q.author || 'Anonymous'}</div>
                </div>
              ))}
            </div>
          </Card>
        </>
      )}

      {tab === 'reviews' && (
        <Card flush>
          <div className="row" style={{ padding: '14px 16px', borderBottom: '1px solid var(--border)' }}>
            <div className="chips">
              {(['all', 'positive', 'neutral', 'negative'] as const).map(s => (
                <Chip key={s} on={sent === s} onClick={() => setSent(s)} count={s === 'all' ? r.reviews.length : r.reviews.filter(x => x.sentiment === s).length}>{s === 'all' ? 'All' : s[0].toUpperCase() + s.slice(1)}</Chip>
              ))}
            </div>
            <div className="chips">
              {[5, 4, 3, 2, 1].map(s => <Chip key={s} on={star === s} onClick={() => setStar(star === s ? null : s)}>{s} ★</Chip>)}
            </div>
          </div>
          <ReviewTable rows={filtered} />
        </Card>
      )}

      {theme ? (
        <Drawer title={theme} sub={`${themeReviews.length} reviews tagged with this theme`} onClose={() => setTheme(null)}>
          {themeReviews.length ? themeReviews.map((rv, i) => <ReviewCard key={i} rv={rv} />) : <p className="muted">No reviews were tagged with this exact theme.</p>}
        </Drawer>
      ) : null}
    </>
  )
}

function ReviewCard({ rv }: { rv: Review }) {
  return (
    <div className="angle" style={{ borderLeftColor: rv.sentiment === 'positive' ? 'var(--good)' : rv.sentiment === 'negative' ? 'var(--bad)' : 'var(--border-strong)' }}>
      <div className="row" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
        <span className="small" style={{ fontWeight: 600 }}>{'★'.repeat(Math.round(rv.rating))}<span className="muted">{'★'.repeat(5 - Math.round(rv.rating))}</span></span>
        <span className="muted tiny">{shortDate(rv.date)}</span>
      </div>
      <p style={{ fontSize: 13, lineHeight: 1.55 }}>{rv.text}</p>
      <div className="quote-meta">{rv.author} · {rv.url ? <a href={rv.url} target="_blank" rel="noreferrer">{rv.place || 'View place'}</a> : rv.place}</div>
    </div>
  )
}

function ReviewTable({ rows }: { rows: Review[] }) {
  const [open, setOpen] = useState<Review | null>(null)
  return (
    <>
      <DataTable
        rows={rows}
        rowKey={(r, i) => `${r.author}-${i}`}
        onRowClick={setOpen}
        initialSort={{ key: 'date', dir: 'desc' }}
        empty="No reviews match these filters."
        columns={[
          { key: 'text', label: 'Review', render: r => <span className="ellipsis" style={{ display: 'block', maxWidth: 460 }} title={r.text}>{r.text}</span> },
          { key: 'rating', label: 'Rating', align: 'right', value: r => r.rating, render: r => `${r.rating} ★` },
          { key: 'sent', label: 'Sentiment', value: r => r.sentiment, render: r => <SentimentPill s={r.sentiment} /> },
          { key: 'themes', label: 'Themes', render: r => <span className="muted">{r.themes.join(', ')}</span> },
          { key: 'place', label: 'Place', value: r => r.place, render: r => <span className="ellipsis" style={{ display: 'block', maxWidth: 180 }}>{r.place}</span> },
          { key: 'date', label: 'Date', value: r => r.date, render: r => shortDate(r.date) },
        ]}
      />
      {open ? <Drawer title={`${open.rating} ★ review`} sub={open.place} onClose={() => setOpen(null)}><ReviewCard rv={open} /></Drawer> : null}
    </>
  )
}

export default function ReviewsTool() {
  return <ToolPage tool="reviews" renderForm={(_m, launch, busy) => <Form launch={launch} busy={busy} />} renderResult={run => <Result run={run} />} />
}

