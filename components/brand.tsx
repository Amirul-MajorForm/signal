'use client'

import Link from 'next/link'
import { useState } from 'react'
import type { Launch } from './ToolPage'
import { CountrySelect, Field } from './forms'
import { Bullets, Card, CopyButton, ErrorPanel, Kpi } from './ui'
import { runHref } from './run'
import { countryName } from '@/lib/social'
import type { BrandReportResult, BrandSource, Run, SourceKey } from '@/lib/types'

// ── Input ────────────────────────────────────────────────────
export function BrandForm({ launch, busy }: { launch: Launch; busy: boolean }) {
  const [f, setF] = useState({ brand: '', market: 'SG', pageId: '', website: '', instagram: '', tiktok: '', context: '' })
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF(x => ({ ...x, [k]: e.target.value }))
  const hasBrand = f.brand.trim().length > 0
  const plan: { name: string; on: boolean; why: string }[] = [
    { name: 'Google Reviews', on: hasBrand, why: hasBrand ? 'brand name' : 'needs brand name' },
    { name: 'Google Search', on: hasBrand, why: hasBrand ? 'brand name' : 'needs brand name' },
    { name: 'Meta ads', on: !!f.pageId.trim(), why: f.pageId.trim() ? 'Page ID' : 'add a Page ID to include' },
    { name: 'Google ads', on: !!f.website.trim(), why: f.website.trim() ? 'website' : 'add a website to include' },
    { name: 'Instagram profile', on: !!f.instagram.trim(), why: f.instagram.trim() ? f.instagram.trim() : 'add a handle to include' },
    { name: 'TikTok profile', on: !!f.tiktok.trim(), why: f.tiktok.trim() ? f.tiktok.trim() : 'add a handle to include' },
  ]
  const count = plan.filter(p => p.on).length
  const minutes = f.instagram.trim() || f.tiktok.trim() ? '6 to 8' : '3 to 5'

  return (
    <form onSubmit={e => { e.preventDefault(); launch('report', f) }}>
      <div className="brand-form">
        <div className="stack" style={{ gap: 12 }}>
          <div className="form-grid">
            <Field label="Brand name" hint="Used for Google Reviews and Google Search."><input className="input" value={f.brand} onChange={set('brand')} placeholder="e.g. Lumière Aesthetics" required /></Field>
            <Field label="Market"><CountrySelect value={f.market} onChange={v => setF(x => ({ ...x, market: v }))} /></Field>
          </div>
          <div className="form-grid half">
            <Field label="Facebook Page ID · optional" hint={<>The number after <code>view_all_page_id=</code> in the brand&apos;s Ad Library link.</>}>
              <input className="input" value={f.pageId} onChange={set('pageId')} placeholder="e.g. 104857382910456" inputMode="numeric" />
            </Field>
            <Field label="Website · optional" hint="Used to find the brand on Google Ads Transparency Center.">
              <input className="input" value={f.website} onChange={set('website')} placeholder="e.g. lumiere.sg" />
            </Field>
          </div>
          <div className="form-grid half">
            <Field label="Instagram handle · optional"><input className="input" value={f.instagram} onChange={set('instagram')} placeholder="@handle" /></Field>
            <Field label="TikTok handle · optional"><input className="input" value={f.tiktok} onChange={set('tiktok')} placeholder="@handle" /></Field>
          </div>
          <Field label="Pitch context · optional">
            <textarea className="textarea" rows={2} value={f.context} onChange={set('context')} placeholder="e.g. Pitching paid social and content. They run most ads in-house." />
          </Field>
          <div className="row">
            <button type="submit" className="btn primary" disabled={busy || !hasBrand}>{busy ? 'Starting…' : 'Build brand report'}</button>
            {hasBrand ? <span className="muted small">{count} tools · about {minutes} minutes</span> : null}
          </div>
        </div>
        <div className="stack" style={{ gap: 8 }}>
          <div className="label">What will run</div>
          {plan.map(p => (
            <div key={p.name} className={`src-row ${p.on ? 'on' : 'off'}`}>
              <span className="dot" />
              <span className="nm">{p.name}</span>
              <span className="why ellipsis">{p.why}</span>
            </div>
          ))}
          <p className="muted tiny" style={{ marginTop: 4 }}>Tools run in the last 24 hours with the same input are reused, not scraped again.</p>
        </div>
      </div>
    </form>
  )
}

// ── Output ───────────────────────────────────────────────────
const NAMES: Record<SourceKey, string> = { reviews: 'Reviews', search: 'Search', meta: 'Meta ads', google: 'Google ads', instagram: 'Instagram', tiktok: 'TikTok' }
const CHANNEL: Record<string, [string, string]> = {
  meta: ['plat plat-meta', 'Meta'], google: ['plat plat-google', 'Google ads'], search: ['plat plat-google', 'Search'], reviews: ['plat plat-google', 'Reviews'],
  instagram: ['plat plat-instagram', 'Instagram'], tiktok: ['plat plat-tiktok', 'TikTok'], website: ['badge tone-neutral', 'Website'],
}
const FINDING: Record<string, { label: string; edge: string }> = {
  customers_vs_ads: { label: 'Customers vs ads', edge: 'var(--warn)' },
  organic_vs_paid: { label: 'Organic vs paid', edge: 'var(--accent)' },
  search_reputation: { label: 'Search reputation', edge: 'var(--bad)' },
  other: { label: 'Cross-channel', edge: 'var(--border-strong)' },
}
const IMPACT: Record<string, string> = { high: 'tone-good', medium: 'tone-warn', low: 'tone-neutral' }
const cap = (s: string) => s[0].toUpperCase() + s.slice(1)

function Sources({ sources }: { sources: BrandSource[] }) {
  return (
    <div className="srcs">
      {sources.map(s => {
        const inner = (
          <>
            <div className="st">
              {s.status === 'complete' ? <span className="text-good">✓ Done</span>
                : s.status === 'error' ? <span className="text-bad">Failed</span>
                : s.status === 'skipped' ? <span className="muted">Not included</span>
                : s.status === 'running' ? <span style={{ color: 'var(--info)' }}>Running</span>
                : <span className="muted">Waiting</span>}
            </div>
            <div className="nm">{s.name}</div>
            <div className="dt" title={s.reason || s.phase || s.detail}>{s.status === 'complete' ? s.detail : s.status === 'running' ? (s.phase || 'Starting') : s.reason}</div>
            {s.status === 'running' ? <div className="progress" style={{ height: 4, marginTop: 6 }}><span style={{ width: `${s.progress ?? 5}%` }} /></div> : null}
          </>
        )
        const cls = `src${s.status === 'skipped' ? ' skip' : ''}${s.status === 'error' ? ' fail' : ''}`
        return s.runId ? <Link key={s.key} href={runHref({ id: s.runId, tool: s.tool })} className={cls}>{inner}</Link> : <div key={s.key} className={cls}>{inner}</div>
      })}
    </div>
  )
}

export function BrandProgress({ run }: { run: Run<BrandReportResult> }) {
  const r = run.result
  return (
    <>
      <Card title="Building the report" note="Each tool runs on its own and is saved. Click a tile to open it. The write-up starts when they finish.">
        <div className="row" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
          <span style={{ fontWeight: 600 }}>{run.phase}…</span>
          <span className="muted small">You can leave this page; the report keeps building.</span>
        </div>
        <div className="progress" style={{ marginBottom: 14 }}><span style={{ width: `${run.progress}%` }} /></div>
        {r ? <Sources sources={r.sources} /> : null}
      </Card>
      {r?.scorecard.length ? <Scorecard r={r} /> : null}
    </>
  )
}

function Scorecard({ r }: { r: BrandReportResult }) {
  return (
    <div className="kpis" style={{ gridTemplateColumns: `repeat(auto-fit, minmax(170px, 1fr))` }}>
      {r.scorecard.map(t => (
        <Kpi
          key={t.key}
          label={t.label}
          value={t.value}
          sub={<>
            <span className={t.tone ? `text-${t.tone}` : undefined}>{t.sub}</span>
            {t.runId ? <><br /><Link href={runHref({ id: t.runId, tool: t.tool })} className="small">Open run →</Link></> : null}
          </>}
        />
      ))}
    </div>
  )
}

function asText(r: BrandReportResult): string {
  const rep = r.report!
  const lines = [
    `${r.brand}: brand report (${countryName(r.market)})`,
    '',
    rep.headline,
    rep.headlineContext,
    '',
    'SCORECARD',
    ...r.scorecard.map(t => `- ${t.label}: ${t.value} (${t.sub})`),
    '',
    'CROSS-CHANNEL FINDINGS',
    ...rep.findings.flatMap(f => [`- ${f.title}: ${f.body}`, ...f.evidence.map(e => `    ${e.label}: ${e.text}`)]),
    '',
    'STRENGTHS', ...rep.strengths.map(s => `- ${s}`),
    '',
    'WEAKNESSES', ...rep.weaknesses.map(s => `- ${s}`),
    '',
    'PITCH ANGLES', ...rep.pitchAngles.map(a => `- ${a.angle}: ${a.body} (sources: ${a.sources.map(s => NAMES[s]).join(', ')})`),
    '',
    'PRIORITISED ACTIONS', ...rep.actions.map((a, i) => `${i + 1}. ${a.action} [${CHANNEL[a.channel]?.[1] ?? a.channel}, impact ${a.impact}, effort ${a.effort}] ${a.why}`),
  ]
  const missing = r.sources.filter(s => s.status !== 'complete')
  if (missing.length) lines.push('', `Not included: ${missing.map(s => `${s.name} (${s.reason})`).join('; ')}`)
  return lines.join('\n')
}

export function BrandReportView({ run }: { run: Run<BrandReportResult> }) {
  const r = run.result!
  const rep = r.report
  const runOf = (k: SourceKey) => r.sources.find(s => s.key === k)

  return (
    <>
      <Sources sources={r.sources} />

      {!rep ? (
        <ErrorPanel title="The tools ran, but the write-up failed">
          {r.reportError || 'Unknown error.'} Each tool&apos;s full result is still saved; open them from the tiles above, or use Run fresh to try the write-up again.
        </ErrorPanel>
      ) : (
        <>
          <div className="callout">
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <div className="label">The headline</div>
              <CopyButton text={() => asText(r)} label="Copy report as text" />
            </div>
            <div className="headline">{rep.headline}</div>
            <div className="callout-text" style={{ fontSize: 14, color: 'var(--text-secondary)' }}>{rep.headlineContext}</div>
          </div>

          <Scorecard r={r} />

          <Card title="Cross-channel findings" note="Where one channel contradicts or under-uses another">
            <div className="stack">
              {rep.findings.map((f, i) => (
                <div key={i} className="finding" style={{ borderLeftColor: FINDING[f.type]?.edge }}>
                  <span className="pill">{FINDING[f.type]?.label ?? 'Cross-channel'}</span>
                  <h4>{f.title}</h4>
                  <p>{f.body}</p>
                  {f.evidence.length ? (
                    <div className="ev">{f.evidence.map((e, k) => <div key={k}><div className="label">{e.label}</div>{e.text}</div>)}</div>
                  ) : null}
                </div>
              ))}
            </div>
          </Card>

          <div className="grid-2">
            <Card title="Strengths"><Bullets items={rep.strengths} tone="good" /></Card>
            <Card title="Weaknesses"><Bullets items={rep.weaknesses} tone="bad" /></Card>
          </div>

          <Card title="Pitch angles" note="Where MajorForm can help, each backed by a source">
            <div className="grid-2" style={{ gap: 12 }}>
              {rep.pitchAngles.map((a, i) => (
                <div key={i} className="angle">
                  <h4>{a.angle}</h4>
                  <p>{a.body}</p>
                  <div className="srcpill">Sources:{' '}
                    {a.sources.map((s, k) => {
                      const src = runOf(s)
                      return (
                        <span key={s}>{k ? ' · ' : ''}{src?.runId ? <Link href={runHref({ id: src.runId, tool: src.tool })}>{NAMES[s]}</Link> : NAMES[s]}</span>
                      )
                    })}
                  </div>
                </div>
              ))}
            </div>
          </Card>

          <Card flush title="Prioritised actions" note="Highest impact first">
            <div className="table-wrap">
              <table className="dt">
                <thead><tr><th>Action</th><th>Channel</th><th>Impact</th><th>Effort</th><th>Why</th></tr></thead>
                <tbody>
                  {rep.actions.map((a, i) => (
                    <tr key={i}>
                      <td className="name"><span className="rank">{i + 1}</span>&nbsp; {a.action}</td>
                      <td><span className={CHANNEL[a.channel]?.[0] ?? 'badge tone-neutral'}>{CHANNEL[a.channel]?.[1] ?? a.channel}</span></td>
                      <td><span className={`badge ${IMPACT[a.impact]}`}>{cap(a.impact)}</span></td>
                      <td>{cap(a.effort)}</td>
                      <td className="muted">{a.why}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}
    </>
  )
}
