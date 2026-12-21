'use client'

import { useEffect, useId, useMemo, useRef, useState } from 'react'

/**
 * Multi-select dropdown with search. Options stay in the order given (alphabetical upstream).
 * Selected items also show as removable chips under the field.
 */
export function MarketPicker({ options, value, onChange, max }: { options: { id: string; label: string }[]; value: string[]; onChange: (v: string[]) => void; max: number }) {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const wrap = useRef<HTMLDivElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const listId = useId()

  useEffect(() => {
    if (!open) return
    const onDoc = (e: MouseEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false) }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onDoc)
    document.addEventListener('keydown', onKey)
    setTimeout(() => search.current?.focus(), 0)
    return () => { document.removeEventListener('mousedown', onDoc); document.removeEventListener('keydown', onKey) }
  }, [open])

  const label = (id: string) => options.find(o => o.id === id)?.label ?? id
  const shown = useMemo(() => options.filter(o => o.label.toLowerCase().includes(q.trim().toLowerCase())), [options, q])
  const full = value.length >= max
  const toggle = (id: string) => {
    if (value.includes(id)) onChange(value.filter(v => v !== id))
    else if (!full) onChange([...value, id])
  }
  const summary = value.length === 0 ? 'Choose markets' : value.length <= 2 ? value.map(label).join(', ') : `${value.slice(0, 2).map(label).join(', ')} +${value.length - 2}`

  return (
    <div ref={wrap}>
      <div className="picker">
      <button type="button" className="select picker-trigger" aria-haspopup="listbox" aria-expanded={open} aria-controls={listId} onClick={() => setOpen(o => !o)}>
        <span className="ellipsis">{summary}</span>
      </button>
      {open ? (
        <div className="picker-panel">
          <input ref={search} className="input" value={q} onChange={e => setQ(e.target.value)} placeholder="Search markets" aria-label="Search markets" />
          <div className="picker-meta">{value.length} of {max} selected{full ? ' · remove one to add another' : ''}</div>
          <ul id={listId} role="listbox" aria-multiselectable="true" className="picker-list">
            {shown.map(o => {
              const on = value.includes(o.id)
              const disabled = !on && full
              return (
                <li key={o.id || 'ww'} role="option" aria-selected={on} aria-disabled={disabled}
                  className={`picker-option${on ? ' on' : ''}${disabled ? ' disabled' : ''}`}
                  onClick={() => !disabled && toggle(o.id)}
                  onKeyDown={e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (!disabled) toggle(o.id) } }}
                  tabIndex={disabled ? -1 : 0}
                >
                  <span className="picker-check" aria-hidden="true">{on ? '✓' : ''}</span>
                  {o.label}
                </li>
              )
            })}
            {!shown.length ? <li className="picker-empty">No market matches “{q}”</li> : null}
          </ul>
        </div>
      ) : null}
      </div>
      {value.length ? (
        <div className="chips" style={{ marginTop: 8 }}>
          {value.map(id => (
            <button key={id || 'ww'} type="button" className="chip" aria-pressed="true" onClick={() => toggle(id)} aria-label={`Remove ${label(id)}`}>
              {label(id)} <span aria-hidden="true">×</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  )
}
