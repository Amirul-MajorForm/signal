'use client'

import Link from 'next/link'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { Run, RunMeta } from '@/lib/types'
import { ago } from '@/lib/format'
import { modeLabel, toolById } from '@/lib/tools-meta'
import { themeForPath } from '@/lib/themes'
import { Skeleton } from './ui'

export async function startRunApi(tool: string, mode: string, input: Record<string, unknown>, fresh = false): Promise<{ id: string; cached: boolean }> {
  const res = await fetch('/api/runs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tool, mode, input, fresh }) })
  const data = await res.json()
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`)
  return data
}

async function fetchRun<R>(id: string): Promise<Run<R>> {
  const res = await fetch(`/api/runs/${id}`, { cache: 'no-store' })
  const data = await res.json()
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`)
  return data
}

/** Start a lookup (not saved) and resolve with its result once it finishes. */
export async function runAndWait<R>(tool: string, mode: string, input: Record<string, unknown>, onProgress?: (phase: string, pct: number) => void): Promise<R> {
  const { id } = await startRunApi(tool, mode, input)
  for (;;) {
    await new Promise(r => setTimeout(r, 2000))
    const run = await fetchRun<R>(id)
    onProgress?.(run.phase, run.progress)
    if (run.status === 'complete') return run.result as R
    if (run.status === 'error') throw new Error(run.error || 'The lookup failed.')
  }
}

/** Poll a run while it is in progress. Keeps the last good data on screen. */
export function useRun<R>(id: string | null) {
  const [run, setRun] = useState<Run<R> | null>(null)
  const [error, setError] = useState<string | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)

  useEffect(() => {
    setRun(null)
    setError(null)
    if (!id) return
    let alive = true
    const tick = async () => {
      try {
        const r = await fetchRun<R>(id)
        if (!alive) return
        setRun(r)
        setError(null)
        if (r.status === 'running') timer.current = setTimeout(tick, 2000)
      } catch (e) {
        if (!alive) return
        setError(e instanceof Error ? e.message : String(e))
      }
    }
    tick()
    return () => {
      alive = false
      clearTimeout(timer.current)
    }
  }, [id])

  return { run, error }
}

export function useRuns(tool?: string, limit?: number) {
  const [runs, setRuns] = useState<RunMeta[] | null>(null)
  const load = useCallback(async () => {
    const q = new URLSearchParams()
    if (tool) q.set('tool', tool)
    if (limit) q.set('limit', String(limit))
    const res = await fetch(`/api/runs?${q}`, { cache: 'no-store' })
    const data = await res.json()
    setRuns(data.runs || [])
  }, [tool, limit])
  useEffect(() => {
    load()
  }, [load])
  // Refresh while anything is still running
  useEffect(() => {
    if (!runs?.some(r => r.status === 'running')) return
    const t = setTimeout(load, 4000)
    return () => clearTimeout(t)
  }, [runs, load])
  return { runs, reload: load }
}

export function runHref(r: Pick<RunMeta, 'id' | 'tool'>) {
  return `${toolById(r.tool)?.href ?? '/'}?run=${r.id}`
}

const STEPS = ['Scrape', 'Analyse', 'Save']

export function RunProgress({ run }: { run: Pick<RunMeta, 'phase' | 'progress' | 'createdAt'> }) {
  const step = run.progress < 60 ? 0 : run.progress < 100 ? 1 : 2
  return (
    <section className="card">
      <div className="stack">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <div>
            <div className="label">In progress</div>
            <div style={{ fontSize: 15, fontWeight: 600, marginTop: 4 }}>{run.phase}…</div>
          </div>
          <div className="muted small">Started {ago(run.createdAt)}</div>
        </div>
        <div className="progress" role="progressbar" aria-valuenow={run.progress} aria-valuemin={0} aria-valuemax={100}>
          <span style={{ width: `${run.progress}%` }} />
        </div>
        <div className="steps">
          {STEPS.map((s, i) => (
            <span key={s} className={i < step ? 'done' : i === step ? 'on' : ''}>{i < step ? '✓ ' : ''}{s}</span>
          ))}
        </div>
        <p className="muted small">Scrapes usually take 1 to 4 minutes. You can leave this page; the run keeps going and is saved to Run history.</p>
      </div>
      <div className="grid-3" style={{ marginTop: 20 }}>
        <Skeleton h={78} /><Skeleton h={78} /><Skeleton h={78} />
      </div>
      <Skeleton h={180} style={{ marginTop: 16 }} />
    </section>
  )
}

export function StatusTag({ r }: { r: Pick<RunMeta, 'status' | 'createdAt'> }) {
  if (r.status === 'running') return <span className="alert-tag" style={{ color: 'var(--info)' }}>Running</span>
  if (r.status === 'error') return <span className="alert-tag text-bad">Failed</span>
  return <span className="alert-tag muted">{ago(r.createdAt)}</span>
}

export function RunRow({ r, showTool }: { r: RunMeta; showTool?: boolean }) {
  const edge = r.status === 'error' ? 'edge-bad' : r.status === 'running' ? '' : 'edge-neutral'
  return (
    <Link href={runHref(r)} className={`alert ${edge}`} data-accent={themeForPath(toolById(r.tool)?.href ?? '/')}>
      <div className="alert-body">
        <div className="alert-top">
          <span className="pill">{showTool ? `${toolById(r.tool)?.name ?? r.tool} · ` : ''}{modeLabel(r.tool, r.mode)}</span>
          <span className="ellipsis">{r.sub}</span>
        </div>
        <div className="alert-name ellipsis" title={r.label}>{r.label}</div>
        <div className="alert-detail ellipsis">{r.status === 'error' ? r.error : r.status === 'running' ? `${r.phase}…` : r.headline}</div>
      </div>
      <StatusTag r={r} />
    </Link>
  )
}
