'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { Card, Thumb } from './ui'
import { compact, proxied, shortDate } from '@/lib/format'
import type { ContentGap, Positioning, ProfilePost, ProfileResult, QuadrantKey } from '@/lib/types'

// Pillar colours are fixed by pillar index (colour follows the pillar, never its rank).
// The order was validated so neighbouring pie slices stay apart for colour-blind readers.
export const pillarColor = (i: number) => `var(--pillar-${i % 5})`

export interface PillarStat {
  index: number
  name: string
  description: string
  strategicPurpose: string
  posts: ProfilePost[]
  count: number
  share: number
  /** Average engagement score vs the account average, as a % difference */
  delta: number | null
}

/** Shares counted from real post assignments; falls back to Claude's estimates for older runs. */
export function usePillarStats(r: ProfileResult): { stats: PillarStat[]; assigned: boolean } {
  return useMemo(() => {
    const pillars = r.report.contentPillars
    const assigned = r.posts.some(p => p.pillar != null)
    const accountAvg = r.posts.reduce((s, p) => s + p.engagementScore, 0) / Math.max(1, r.posts.length)
    const totalEst = pillars.reduce((s, p) => s + (p.count || 0), 0) || 1
    const stats = pillars.map((p, index) => {
      const posts = r.posts.filter(x => x.pillar === index).sort((a, b) => b.engagementScore - a.engagementScore)
      const count = assigned ? posts.length : p.count || 0
      const avg = posts.length ? posts.reduce((s, x) => s + x.engagementScore, 0) / posts.length : null
      return {
        index, name: p.name, description: p.description, strategicPurpose: p.strategicPurpose, posts, count,
        share: assigned ? count / Math.max(1, r.posts.length) : count / totalEst,
        delta: avg != null && accountAvg > 0 ? ((avg - accountAvg) / accountAvg) * 100 : null,
      }
    })
    return { stats, assigned }
  }, [r])
}

const pct = (v: number) => `${Math.round(v * 100)}%`

function Delta({ v }: { v: number | null }) {
  if (v == null) return <span className="delta flat">{'—'}</span>
  if (Math.abs(v) < 5) return <span className="delta flat">on par with avg</span>
  return <span className={`delta ${v > 0 ? 'up' : 'down'}`}>{v > 0 ? '▲' : '▼'} {Math.abs(Math.round(v))}% vs avg</span>
}

// ── Pie (donut) ──────────────────────────────────────────────
function arc(cx: number, cy: number, r: number, r0: number, a0: number, a1: number) {
  const p = (rad: number, a: number) => [cx + rad * Math.cos(a), cy + rad * Math.sin(a)]
  const large = a1 - a0 > Math.PI ? 1 : 0
  const [x1, y1] = p(r, a0), [x2, y2] = p(r, a1), [x3, y3] = p(r0, a1), [x4, y4] = p(r0, a0)
  return `M${x1} ${y1} A${r} ${r} 0 ${large} 1 ${x2} ${y2} L${x3} ${y3} A${r0} ${r0} 0 ${large} 0 ${x4} ${y4} Z`
}

function Donut({ stats, total, active, setActive, unit }: { stats: PillarStat[]; total: number; active: number | null; setActive: (i: number | null) => void; unit: string }) {
  const sum = stats.reduce((s, x) => s + x.share, 0) || 1
  let a = -Math.PI / 2
  const segs = stats.filter(s => s.share > 0).map(s => {
    const a0 = a
    a += (s.share / sum) * Math.PI * 2
    return { s, a0, a1: a }
  })
  const act = active != null ? stats[active] : null
  return (
    <svg className="donut" viewBox="0 0 240 240" role="img" aria-label={`Share of posts by content pillar: ${stats.map(s => `${s.name} ${pct(s.share)}`).join(', ')}`}>
      {segs.length === 1 ? (
        <circle cx="120" cy="120" r="88" fill="none" stroke={pillarColor(segs[0].s.index)} strokeWidth="48" />
      ) : (
        segs.map(({ s, a0, a1 }) => (
          <path
            key={s.index}
            d={arc(120, 120, 112, 64, a0, a1)}
            fill={pillarColor(s.index)}
            stroke="var(--surface)"
            strokeWidth="2"
            opacity={active == null || active === s.index ? 1 : 0.3}
            onMouseEnter={() => setActive(s.index)}
            onMouseLeave={() => setActive(null)}
          />
        ))
      )}
      <text x="120" y="116" textAnchor="middle" className="donut-center-value">{act ? pct(act.share) : total}</text>
      <text x="120" y="138" textAnchor="middle" className="donut-center-label">{act ? (act.name.length > 22 ? act.name.slice(0, 21) + '…' : act.name) : `${unit} analysed`}</text>
    </svg>
  )
}

function ExampleCard({ p, platform }: { p: ProfilePost; platform: string }) {
  return (
    <a className="example" href={p.url} target="_blank" rel="noreferrer" title={p.caption}>
      <div className="media-thumb"><Thumb src={proxied(p.thumbnail)} alt={p.caption.slice(0, 80)} /></div>
      <div className="example-body">
        <div className="example-cap">{p.captionTranslated && p.captionTranslated !== p.caption ? p.captionTranslated : p.caption || 'No caption'}</div>
        <div className="example-stats">
          {platform === 'tiktok' && p.views ? <><b>{compact(p.views)}</b> views · </> : null}
          <b>{compact(p.likes)}</b> likes · {shortDate(p.date)}
        </div>
      </div>
    </a>
  )
}

/** The "Content pillars" tab: share of posts as a pie, then example posts for each pillar. */
export function PillarsTab({ r }: { r: ProfileResult }) {
  const { stats, assigned } = usePillarStats(r)
  const [active, setActive] = useState<number | null>(null)
  const [expanded, setExpanded] = useState<Record<number, boolean>>({})
  const unit = r.platform === 'tiktok' ? 'videos' : 'posts'
  const order = [...stats].sort((a, b) => b.share - a.share)
  const top = order[0]
  const best = [...stats].filter(s => s.delta != null && s.count >= 2).sort((a, b) => (b.delta ?? 0) - (a.delta ?? 0))[0]
  const jump = (i: number) => document.getElementById(`pillar-${i}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })

  return (
    <>
      <Card
        title="Content mix"
        note={assigned ? `Each of the ${r.posts.length} ${unit} is assigned to one pillar by Claude. Engagement = likes + comments x3${r.platform === 'tiktok' ? ' + shares x2' : ''}.` : 'Estimated shares. Use Run fresh to assign every post to a pillar and see examples.'}
      >
        <div className="pillar-overview">
          <Donut stats={stats} total={assigned ? r.posts.length : stats.reduce((s, x) => s + x.count, 0)} active={active} setActive={setActive} unit={unit} />
          <div>
            {top ? (
              <p className="prose" style={{ marginBottom: 12 }}>
                <b style={{ color: 'var(--text-primary)' }}>{top.name}</b> takes {pct(top.share)} of the feed.
                {best && best.index !== top.index ? <> <b style={{ color: 'var(--text-primary)' }}>{best.name}</b> earns the most engagement per {unit.slice(0, -1)}.</> : null}
              </p>
            ) : null}
            <div className="pillar-legend" role="list">
              {stats.map(s => (
                <button
                  key={s.index}
                  role="listitem"
                  className={`pillar-row${active === s.index ? ' on' : ''}${active != null && active !== s.index ? ' dim' : ''}`}
                  onMouseEnter={() => setActive(s.index)}
                  onMouseLeave={() => setActive(null)}
                  onFocus={() => setActive(s.index)}
                  onBlur={() => setActive(null)}
                  onClick={() => jump(s.index)}
                  title={assigned ? 'See example posts' : undefined}
                >
                  <span className="swatch" style={{ background: pillarColor(s.index) }} />
                  <span style={{ minWidth: 0 }}>
                    <span className="pillar-name ellipsis" style={{ display: 'block' }}>{s.name}</span>
                    <span className="pillar-sub">{s.count} {unit}</span>
                  </span>
                  <span className="pillar-share">{pct(s.share)}</span>
                  <Delta v={s.delta} />
                </button>
              ))}
            </div>
          </div>
        </div>
      </Card>

      {order.map(s => {
        const shown = expanded[s.index] ? s.posts : s.posts.slice(0, 5)
        return (
          <section key={s.index} id={`pillar-${s.index}`} className="card pillar-block">
            <div className="pillar-head">
              <span className="swatch" style={{ background: pillarColor(s.index), width: 12, height: 12 }} />
              <h3>{s.name}</h3>
              <span className="muted small num">{pct(s.share)} · {s.count} {unit}</span>
              <span className="spacer" />
              <Delta v={s.delta} />
            </div>
            <p className="prose" style={{ marginTop: 8 }}>{s.description}</p>
            <p className="small muted" style={{ marginTop: 4 }}>Why it matters: {s.strategicPurpose}</p>
            {s.posts.length ? (
              <>
                <div className="example-strip">{shown.map(p => <ExampleCard key={p.id} p={p} platform={r.platform} />)}</div>
                {s.posts.length > 5 ? (
                  <button className="btn sm" style={{ marginTop: 12 }} onClick={() => setExpanded(e => ({ ...e, [s.index]: !e[s.index] }))}>
                    {expanded[s.index] ? 'Show fewer' : `Show all ${s.posts.length}`}
                  </button>
                ) : null}
              </>
            ) : assigned ? (
              <p className="muted small" style={{ marginTop: 12 }}>No {unit} were assigned to this pillar.</p>
            ) : null}
          </section>
        )
      })}
    </>
  )
}

// ── Positioning map ──────────────────────────────────────────
// Drawn at the container's real pixel width so text stays its true size (no SVG scaling).
// Below MIN_W it scrolls sideways inside its card, like wide tables.
const MIN_W = 600
type Box = { x: number; y: number; w: number; h: number }
const overlaps = (a: Box, b: Box) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y
const circleBox = (x: number, y: number, r: number): Box => ({ x: x - r, y: y - r, w: r * 2, h: r * 2 })

/** Greedy label placement: try right, left, below, above; take the first spot that collides with nothing. */
function placeLabels(items: { key: string; x: number; y: number; r: number; text: string; size: number }[], bounds: Box) {
  const placed: Box[] = []
  const circles = items.map(i => circleBox(i.x, i.y, i.r + 2))
  const out = new Map<string, { x: number; y: number; anchor: 'start' | 'end' | 'middle' }>()
  for (const [idx, it] of items.entries()) {
    const w = it.text.length * it.size * 0.56 + 4, h = it.size + 4, gap = 7
    const options: { box: Box; x: number; y: number; anchor: 'start' | 'end' | 'middle' }[] = [
      { box: { x: it.x + it.r + gap, y: it.y - h / 2, w, h }, x: it.x + it.r + gap, y: it.y + it.size * 0.35, anchor: 'start' },
      { box: { x: it.x - it.r - gap - w, y: it.y - h / 2, w, h }, x: it.x - it.r - gap, y: it.y + it.size * 0.35, anchor: 'end' },
      { box: { x: it.x - w / 2, y: it.y + it.r + 4, w, h }, x: it.x, y: it.y + it.r + 4 + it.size * 0.85, anchor: 'middle' },
      { box: { x: it.x - w / 2, y: it.y - it.r - 4 - h, w, h }, x: it.x, y: it.y - it.r - 4 - it.size * 0.25, anchor: 'middle' },
    ]
    const inside = (b: Box) => b.x >= bounds.x && b.x + b.w <= bounds.x + bounds.w && b.y >= bounds.y && b.y + b.h <= bounds.y + bounds.h
    const free = options.find(o => inside(o.box) && !placed.some(p => overlaps(p, o.box)) && !circles.some((c, ci) => ci !== idx && overlaps(c, o.box)))
      ?? options.find(o => inside(o.box) && !placed.some(p => overlaps(p, o.box)))
      ?? options[0]
    placed.push(free.box)
    out.set(it.key, { x: free.x, y: free.y, anchor: free.anchor })
  }
  return out
}

export function PositioningMap({ pos, stats }: { pos: Positioning; stats: PillarStat[] }) {
  const [hover, setHover] = useState<number | null>(null)
  const [width, setWidth] = useState(0)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const W = Math.max(MIN_W, width || 900)
  const H = Math.round(Math.min(560, Math.max(400, W * 0.56)))
  const PX0 = 40, PX1 = W - 8, PY0 = 8, PY1 = H - 40
  const INSET = 28
  const sx = (v: number) => PX0 + INSET + ((v + 1) / 2) * (PX1 - PX0 - INSET * 2)
  const sy = (v: number) => PY1 - INSET - ((v + 1) / 2) * (PY1 - PY0 - INSET * 2)
  const MX = (PX0 + PX1) / 2, MY = (PY0 + PY1) / 2
  const QUAD: Record<QuadrantKey, { x: number; y: number; w: number; h: number; lx: number; ly: number; anchor: 'start' | 'end' }> = {
    topLeft: { x: PX0, y: PY0, w: MX - PX0, h: MY - PY0, lx: PX0 + 14, ly: PY0 + 22, anchor: 'start' },
    topRight: { x: MX, y: PY0, w: PX1 - MX, h: MY - PY0, lx: PX1 - 14, ly: PY0 + 22, anchor: 'end' },
    bottomLeft: { x: PX0, y: MY, w: MX - PX0, h: PY1 - MY, lx: PX0 + 14, ly: PY1 - 14, anchor: 'start' },
    bottomRight: { x: MX, y: MY, w: PX1 - MX, h: PY1 - MY, lx: PX1 - 14, ly: PY1 - 14, anchor: 'end' },
  }

  const ws = pos.whitespace.quadrant
  const pts = pos.pillars
    .map(p => ({ ...p, s: stats[p.pillar] }))
    .filter(p => p.s)
    .sort((a, b) => b.s.share - a.s.share) // big bubbles first so small ones stay on top
  const radius = (share: number) => 8 + 22 * Math.sqrt(share)
  const short = (t: string, n: number) => (t.length > n ? t.slice(0, n - 1) + '…' : t)
  const labels = placeLabels(
    [
      ...pts.map(p => ({ key: `p${p.pillar}`, x: sx(p.x), y: sy(p.y), r: radius(p.s.share), text: short(p.s.name, 26), size: 12 })),
      ...pos.landscape.map((l, i) => ({ key: `l${i}`, x: sx(l.x), y: sy(l.y), r: 6, text: short(l.label, 28), size: 11 })),
    ],
    { x: PX0 + 2, y: PY0 + 30, w: PX1 - PX0 - 4, h: PY1 - PY0 - 50 },
  )
  const h = hover != null ? pts.find(p => p.pillar === hover) : null

  return (
    <div style={{ position: 'relative' }}>
      <div ref={ref} style={{ overflowX: 'auto' }}>
        <div style={{ position: 'relative', width: W }}>
          <svg className="posmap" width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Positioning map. X axis ${pos.xAxis.low} to ${pos.xAxis.high}, Y axis ${pos.yAxis.low} to ${pos.yAxis.high}. ${pts.map(p => `${p.s.name}: ${pos.quadrants[quadOf(p.x, p.y)]}`).join('. ')}. White space: ${pos.quadrants[ws]}.`}>
            {(Object.keys(QUAD) as QuadrantKey[]).map((k, i) => {
              const q = QUAD[k]
              const isWs = k === ws
              return (
                <g key={k}>
                  <rect x={q.x} y={q.y} width={q.w} height={q.h} fill={isWs ? 'var(--accent-light)' : i % 3 === 0 ? 'var(--surface-alt)' : 'var(--surface)'} opacity={isWs ? 0.6 : 1} />
                  <text x={q.lx} y={q.ly} textAnchor={q.anchor} className="q-label" style={isWs ? { fill: 'var(--accent)' } : undefined}>
                    {pos.quadrants[k].toUpperCase()}{isWs ? ' · WHITE SPACE' : ''}
                  </text>
                </g>
              )
            })}
            <rect x={PX0} y={PY0} width={PX1 - PX0} height={PY1 - PY0} fill="none" stroke="var(--border)" />
            <rect x={QUAD[ws].x + 1} y={QUAD[ws].y + 1} width={QUAD[ws].w - 2} height={QUAD[ws].h - 2} fill="none" stroke="var(--accent)" strokeDasharray="5 4" strokeWidth="1.5" />
            <line x1={MX} y1={PY0} x2={MX} y2={PY1} stroke="var(--border-strong)" strokeDasharray="4 4" />
            <line x1={PX0} y1={MY} x2={PX1} y2={MY} stroke="var(--border-strong)" strokeDasharray="4 4" />

            <text x={PX0} y={PY1 + 24} className="axis-label">← {pos.xAxis.low}</text>
            <text x={PX1} y={PY1 + 24} textAnchor="end" className="axis-label">{pos.xAxis.high} →</text>
            <text transform={`translate(${PX0 - 14} ${PY1}) rotate(-90)`} className="axis-label">← {pos.yAxis.low}</text>
            <text transform={`translate(${PX0 - 14} ${PY0}) rotate(-90)`} textAnchor="end" className="axis-label">{pos.yAxis.high} →</text>

            {pos.landscape.map((l, i) => {
              const lab = labels.get(`l${i}`)!
              return (
                <g key={i} opacity={hover != null ? 0.35 : 1}>
                  <circle cx={sx(l.x)} cy={sy(l.y)} r="6" fill="var(--surface)" stroke="var(--text-muted)" strokeWidth="1.5" strokeDasharray="2 2" />
                  <text x={lab.x} y={lab.y} textAnchor={lab.anchor} className="ref-label">{short(l.label, 28)}</text>
                </g>
              )
            })}

            {pts.map(p => {
              const x = sx(p.x), y = sy(p.y), r = radius(p.s.share), lab = labels.get(`p${p.pillar}`)!
              return (
                <g
                  key={p.pillar}
                  className="bubble"
                  opacity={hover == null || hover === p.pillar ? 1 : 0.3}
                  onMouseEnter={() => setHover(p.pillar)}
                  onMouseLeave={() => setHover(null)}
                  tabIndex={0}
                  onFocus={() => setHover(p.pillar)}
                  onBlur={() => setHover(null)}
                  aria-label={`${p.s.name}, ${pct(p.s.share)} of posts`}
                >
                  <circle cx={x} cy={y} r={r + 8} fill="transparent" />
                  <circle cx={x} cy={y} r={r} fill={pillarColor(p.pillar)} fillOpacity="0.9" stroke="var(--surface)" strokeWidth="2" />
                  <text x={lab.x} y={lab.y} textAnchor={lab.anchor} className="pt-label">{short(p.s.name, 26)}</text>
                </g>
              )
            })}
          </svg>
          {h ? (
            <div className="tip-box" style={{ display: 'block', left: sx(h.x), top: sy(h.y) - radius(h.s.share) - 10, bottom: 'auto', transform: 'translate(-50%, -100%)' }}>
              <b style={{ color: 'var(--text-primary)' }}>{h.s.name}</b><br />
              {pct(h.s.share)} of posts · {h.s.delta == null ? 'no engagement data' : `${h.s.delta >= 0 ? '+' : ''}${Math.round(h.s.delta)}% engagement vs avg`}<br />
              Sits in: {pos.quadrants[quadOf(h.x, h.y)]}
            </div>
          ) : null}
        </div>
      </div>
      <div className="map-legend">
        <span><svg width="14" height="14" aria-hidden="true"><circle cx="7" cy="7" r="6" fill="var(--text-secondary)" /></svg>This account&apos;s pillars, sized by share of posts (colours match the pie)</span>
        <span><svg width="14" height="14" aria-hidden="true"><circle cx="7" cy="7" r="5" fill="none" stroke="var(--text-muted)" strokeWidth="1.5" strokeDasharray="2 2" /></svg>Typical players in the space (Claude&apos;s estimate, not scraped)</span>
      </div>
    </div>
  )
}

function quadOf(x: number, y: number): QuadrantKey {
  return y >= 0 ? (x < 0 ? 'topLeft' : 'topRight') : (x < 0 ? 'bottomLeft' : 'bottomRight')
}

const IMPACT_ORDER = { high: 0, medium: 1, low: 2 }

export function GapsList({ gaps }: { gaps: ContentGap[] }) {
  const sorted = [...gaps].sort((a, b) => IMPACT_ORDER[a.impact] - IMPACT_ORDER[b.impact])
  return (
    <div className="grid-2" style={{ gap: 12 }}>
      {sorted.map((g, i) => (
        <div key={i} className="gap-card">
          <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'nowrap', alignItems: 'flex-start' }}>
            <h4>{g.gap}</h4>
            <span className={`badge ${g.impact === 'high' ? 'tone-accent' : 'tone-neutral'}`}>{g.impact} impact</span>
          </div>
          <p className="evidence">{g.evidence}</p>
          <p className="idea"><b>Try</b>{g.idea}</p>
        </div>
      ))}
    </div>
  )
}
