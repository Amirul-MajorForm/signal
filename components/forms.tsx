'use client'

import type { ReactNode } from 'react'
import { COUNTRIES } from '@/lib/social'

export function Field({ label, hint, children, span }: { label: string; hint?: ReactNode; children: ReactNode; span?: number }) {
  return (
    <label className="field" style={span ? { gridColumn: `span ${span}` } : undefined}>
      <span className="label">{label}</span>
      {children}
      {hint ? <span className="form-hint">{hint}</span> : null}
    </label>
  )
}

export function CountrySelect({ value, onChange, allowAll }: { value: string; onChange: (v: string) => void; allowAll?: boolean }) {
  return (
    <select className="select" value={value} onChange={e => onChange(e.target.value)}>
      {allowAll ? <option value="ALL">All countries</option> : null}
      {COUNTRIES.map(c => <option key={c.code} value={c.code}>{c.name}</option>)}
    </select>
  )
}

export function ContextField({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <Field label="Analysis goal (optional)" hint="Shapes what Claude emphasises. Leave blank for a general read.">
      <textarea className="textarea" rows={2} value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder ?? 'e.g. Pitching a new aesthetic clinic that wants to win on trust, not price'} />
    </Field>
  )
}

export function SubmitRow({ busy, label, children }: { busy: boolean; label: string; children?: ReactNode }) {
  return (
    <div className="row" style={{ marginTop: 14 }}>
      <button type="submit" className="btn primary" disabled={busy}>{busy ? 'Starting…' : label}</button>
      {children}
    </div>
  )
}
