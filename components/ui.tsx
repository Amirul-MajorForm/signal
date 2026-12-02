'use client'

import { useEffect, useState, type ReactNode } from 'react'
import { IconInfo } from './icons'
import { DASH } from '@/lib/format'

export function Card({ title, note, action, children, flush, className = '' }: { title?: ReactNode; note?: ReactNode; action?: ReactNode; children: ReactNode; flush?: boolean; className?: string }) {
  return (
    <section className={`card${flush ? ' flush' : ''} ${className}`}>
      {title || action ? (
        <div className="card-head" style={flush ? { padding: '16px 20px 0', marginBottom: 12 } : undefined}>
          <div>
            {title ? <h2 className="card-title">{title}</h2> : null}
            {note ? <div className="card-note">{note}</div> : null}
          </div>
          {action}
        </div>
      ) : null}
      {children}
    </section>
  )
}

/** One-sentence explanation on hover, per DESIGN.md "explain everything" */
export function Tip({ text }: { text: string }) {
  return (
    <span className="tip" tabIndex={0} aria-label={text}>
      <IconInfo />
      <span className="tip-box" role="tooltip">{text}</span>
    </span>
  )
}

export function Kpi({ label, value, sub, tip, edge, onClick }: { label: string; value: ReactNode; sub?: ReactNode; tip?: string; edge?: boolean; onClick?: () => void }) {
  const inner = (
    <>
      <div className="label">{label}{tip ? <Tip text={tip} /> : null}</div>
      <div className="kpi-value">{value ?? DASH}</div>
      {sub ? <div className="kpi-sub">{sub}</div> : null}
    </>
  )
  return onClick ? (
    <button className={`kpi${edge ? ' edge' : ''}`} onClick={onClick} style={{ textAlign: 'left', cursor: 'pointer', font: 'inherit', color: 'inherit' }}>{inner}</button>
  ) : (
    <div className={`kpi${edge ? ' edge' : ''}`}>{inner}</div>
  )
}

export function Segmented<T extends string>({ options, value, onChange, label }: { options: { id: T; label: string }[]; value: T; onChange: (v: T) => void; label: string }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map(o => (
        <button key={o.id} type="button" aria-pressed={o.id === value} onClick={() => onChange(o.id)}>{o.label}</button>
      ))}
    </div>
  )
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { id: T; label: string; count?: number }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map(t => (
        <button key={t.id} role="tab" className="tab" aria-selected={t.id === value} onClick={() => onChange(t.id)}>
          {t.label}{t.count != null ? <span className="count">{t.count}</span> : null}
        </button>
      ))}
    </div>
  )
}

export function Chip({ on, onClick, children, count }: { on?: boolean; onClick?: () => void; children: ReactNode; count?: number }) {
  if (!onClick) return <span className="chip static">{children}{count != null ? <span className="count">{count}</span> : null}</span>
  return (
    <button type="button" className="chip" aria-pressed={!!on} onClick={onClick}>
      {children}{count != null ? <span className="count">{count}</span> : null}
    </button>
  )
}

export function Callout({ label, tone, children, action }: { label: string; tone?: 'good' | 'bad' | 'warn'; children: ReactNode; action?: ReactNode }) {
  return (
    <div className={`callout${tone ? ` ${tone}` : ''}`}>
      <div className="label">{label}</div>
      <div className="callout-text">{children}</div>
      {action ? <div style={{ marginTop: 8 }}>{action}</div> : null}
    </div>
  )
}

export function ErrorPanel({ title = 'Something went wrong', children }: { title?: string; children: ReactNode }) {
  return <div className="error-panel" role="alert"><b>{title}</b>{children}</div>
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>
}

export function Skeleton({ h = 16, w = '100%', style }: { h?: number; w?: number | string; style?: React.CSSProperties }) {
  return <div className="skel" style={{ height: h, width: w, ...style }} />
}

export function BarList({ rows, max, format = v => String(v) }: { rows: { label: string; value: number; tone?: string }[]; max?: number; format?: (v: number) => string }) {
  const m = max ?? Math.max(1, ...rows.map(r => r.value))
  return (
    <div className="stack" style={{ gap: 8 }}>
      {rows.map(r => (
        <div className="bar-row" key={r.label}>
          <div className="bar-label" title={r.label}>{r.label}</div>
          <div className="bar-track"><div className="bar-fill" style={{ width: `${(r.value / m) * 100}%`, background: r.tone }} /></div>
          <div className="bar-val">{format(r.value)}</div>
        </div>
      ))}
    </div>
  )
}

export function SentimentBar({ positive, neutral, negative }: { positive: number; neutral: number; negative: number }) {
  return (
    <div className="stack" style={{ gap: 8 }}>
      <div className="stackbar" role="img" aria-label={`${positive}% positive, ${neutral}% neutral, ${negative}% negative`}>
        <span style={{ width: `${positive}%`, background: 'var(--good)' }} />
        <span style={{ width: `${neutral}%`, background: 'var(--border-strong)' }} />
        <span style={{ width: `${negative}%`, background: 'var(--bad)' }} />
      </div>
      <div className="legend">
        <span><i style={{ background: 'var(--good)' }} />Positive {positive}%</span>
        <span><i style={{ background: 'var(--border-strong)' }} />Neutral {neutral}%</span>
        <span><i style={{ background: 'var(--bad)' }} />Negative {negative}%</span>
      </div>
    </div>
  )
}

export function SentimentPill({ s }: { s: 'positive' | 'neutral' | 'negative' }) {
  const tone = s === 'positive' ? 'tone-good' : s === 'negative' ? 'tone-bad' : 'tone-neutral'
  return <span className={`badge ${tone}`}>{s}</span>
}

export function Bullets({ items, tone }: { items: string[]; tone?: 'good' | 'bad' | 'warn' }) {
  if (!items?.length) return <p className="muted small">{DASH}</p>
  return <ul className={`insight-list${tone ? ` ${tone}` : ''}`}>{items.map((t, i) => <li key={i}>{t}</li>)}</ul>
}

export function Drawer({ title, sub, onClose, children }: { title: ReactNode; sub?: ReactNode; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <>
      <div className="scrim" onClick={onClose} />
      <aside className="drawer" role="dialog" aria-modal="true">
        <div className="drawer-head">
          <div style={{ flex: 1, minWidth: 0 }}>
            <h3>{title}</h3>
            {sub ? <div className="muted small" style={{ marginTop: 2 }}>{sub}</div> : null}
          </div>
          <button className="close-btn" onClick={onClose} aria-label="Close">×</button>
        </div>
        <div className="drawer-body">{children}</div>
      </aside>
    </>
  )
}

/** Image with a quiet fallback when a CDN link has expired */
export function Thumb({ src, alt, className = '' }: { src?: string; alt: string; className?: string }) {
  const [failed, setFailed] = useState(false)
  if (!src || failed) return <div className="noimg">No preview</div>
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={alt} className={className} loading="lazy" onError={() => setFailed(true)} />
}

export function CopyButton({ text, label = 'Copy' }: { text: string | (() => string); label?: string }) {
  const [done, setDone] = useState(false)
  return (
    <button
      className="btn sm"
      onClick={async () => {
        await navigator.clipboard.writeText(typeof text === 'function' ? text() : text)
        setDone(true)
        setTimeout(() => setDone(false), 1500)
      }}
    >
      {done ? 'Copied' : label}
    </button>
  )
}
