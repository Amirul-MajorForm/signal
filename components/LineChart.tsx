'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { pillarColor } from './pillars'

export interface LineSeries { name: string; values: (number | null)[]; /** Fixed colour for this entity, so it stays the same when others are hidden */ color?: string }

/**
 * Multi-series line chart on a fixed 0-100 scale (Google Trends' relative interest).
 * Drawn at the container's real pixel width; crosshair + tooltip on hover; series named at their line ends.
 * Colours come from the validated categorical order shared with the pillar pie.
 */
export function LineChart({ labels, series, partialLast, height = 300 }: { labels: string[]; series: LineSeries[]; partialLast?: boolean; height?: number }) {
  const ref = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const [hover, setHover] = useState<number | null>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const colorOf = (i: number) => series[i]?.color ?? pillarColor(i)
  const W = Math.max(320, width || 800)
  // Every line is named at its end (up to 6), so colour is never the only way to tell them apart.
  const endLabels = series.length <= 6
  const PAD = { l: 34, r: endLabels ? Math.min(150, Math.max(70, Math.max(...series.map(s => s.name.length)) * 7 + 14)) : 12, t: 12, b: 28 }
  const n = labels.length
  const x = (i: number) => PAD.l + (n <= 1 ? 0 : (i / (n - 1)) * (W - PAD.l - PAD.r))
  const y = (v: number) => PAD.t + (1 - v / 100) * (height - PAD.t - PAD.b)

  const paths = useMemo(() => series.map(s => {
    const solid: string[] = [], dashed: string[] = []
    let pen = false
    s.values.forEach((v, i) => {
      if (v == null) { pen = false; return }
      const isPartialSeg = partialLast && i === n - 1
      const cmd = `${pen ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`
      if (isPartialSeg) {
        const prev = s.values[i - 1]
        if (prev != null) dashed.push(`M${x(i - 1).toFixed(1)} ${y(prev).toFixed(1)} L${x(i).toFixed(1)} ${y(v).toFixed(1)}`)
      } else solid.push(cmd)
      pen = true
    })
    return { solid: solid.join(' '), dashed: dashed.join(' ') }
  }), [series, n, W, height, partialLast]) // eslint-disable-line react-hooks/exhaustive-deps

  // End labels: at each series' last value, nudged apart so they never overlap.
  const ends = useMemo(() => {
    if (!endLabels) return []
    const items = series.map((s, i) => {
      let k = s.values.length - 1
      while (k >= 0 && s.values[k] == null) k--
      return { i, name: s.name, y: k >= 0 ? y(s.values[k] as number) : y(0) }
    }).sort((a, b) => a.y - b.y)
    for (let k = 1; k < items.length; k++) if (items[k].y - items[k - 1].y < 15) items[k].y = items[k - 1].y + 15
    return items
  }, [series, endLabels, height]) // eslint-disable-line react-hooks/exhaustive-deps

  const ticks = useMemo(() => {
    const count = Math.max(2, Math.min(7, Math.floor((W - PAD.l - PAD.r) / 110)))
    return Array.from({ length: count }, (_, k) => Math.round((k / (count - 1)) * (n - 1)))
  }, [W, n, PAD.l, PAD.r])

  const onMove = (e: React.MouseEvent<SVGRectElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const px = e.clientX - r.left
    const i = Math.round(((px) / r.width) * (n - 1))
    setHover(Math.max(0, Math.min(n - 1, i)))
  }

  const hx = hover != null ? x(hover) : 0
  const tipLeft = hover != null && hx > W - 220
  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <svg width={W} height={height} viewBox={`0 0 ${W} ${height}`} role="img" aria-label={`Search interest over time for ${series.map(s => s.name).join(', ')}, relative scale 0 to 100`} style={{ display: 'block' }}>
        {[0, 25, 50, 75, 100].map(v => (
          <g key={v}>
            <line x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} stroke="var(--border)" strokeDasharray={v === 0 ? undefined : '2 4'} />
            <text x={PAD.l - 8} y={y(v) + 3.5} textAnchor="end" fontSize="10.5" fill="var(--text-muted)">{v}</text>
          </g>
        ))}
        {ticks.map(i => (
          <text key={i} x={x(i)} y={height - 8} textAnchor={i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'} fontSize="10.5" fill="var(--text-muted)">{labels[i]}</text>
        ))}
        {series.map((s, i) => (
          <g key={s.name} opacity={hover == null ? 1 : 1}>
            <path d={paths[i].solid} fill="none" stroke={colorOf(i)} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
            {paths[i].dashed ? <path d={paths[i].dashed} fill="none" stroke={colorOf(i)} strokeWidth="2" strokeDasharray="3 4" strokeLinecap="round" /> : null}
          </g>
        ))}
        {ends.map(e => (
          <text key={e.i} x={W - PAD.r + 8} y={e.y + 4} fontSize="12" fontWeight="600" fill="var(--text-primary)">
            <tspan fill={colorOf(e.i)}>● </tspan>{e.name.length > 18 ? e.name.slice(0, 17) + '…' : e.name}
          </text>
        ))}
        {hover != null ? (
          <g pointerEvents="none">
            <line x1={hx} x2={hx} y1={PAD.t} y2={height - PAD.b} stroke="var(--border-strong)" />
            {series.map((s, i) => (s.values[hover] != null ? <circle key={i} cx={hx} cy={y(s.values[hover] as number)} r="4.5" fill={colorOf(i)} stroke="var(--surface)" strokeWidth="2" /> : null))}
          </g>
        ) : null}
        <rect x={PAD.l} y={PAD.t} width={W - PAD.l - PAD.r} height={height - PAD.t - PAD.b} fill="transparent" onMouseMove={onMove} onMouseLeave={() => setHover(null)} />
      </svg>
      {hover != null ? (
        <div className="tip-box" style={{ display: 'block', top: PAD.t, bottom: 'auto', left: tipLeft ? undefined : hx + 12, right: tipLeft ? W - hx + 12 : undefined, transform: 'none', minWidth: 150 }}>
          <div style={{ fontWeight: 600, color: 'var(--text-primary)', marginBottom: 4 }}>{labels[hover]}{partialLast && hover === n - 1 ? ' (in progress)' : ''}</div>
          {series.map((s, i) => (
            <div key={i} className="row" style={{ gap: 6, flexWrap: 'nowrap', justifyContent: 'space-between' }}>
              <span className="row" style={{ gap: 6, flexWrap: 'nowrap', minWidth: 0 }}><span className="swatch" style={{ background: colorOf(i), width: 8, height: 8 }} /><span className="ellipsis">{s.name}</span></span>
              <b className="num" style={{ color: 'var(--text-primary)' }}>{s.values[hover] ?? '—'}</b>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  )
}
