'use client'

import { useRouter } from 'next/navigation'
import { useMemo, useState } from 'react'
import { Topbar } from '@/components/Shell'
import { StorageWarning } from '@/components/StorageWarning'
import { Card, Chip, Skeleton } from '@/components/ui'
import { DataTable } from '@/components/DataTable'
import { runHref, useRuns } from '@/components/run'
import { modeLabel, TOOLS, toolById } from '@/lib/tools-meta'
import { shortDate } from '@/lib/format'
import { IconTrash } from '@/components/icons'
import type { RunMeta } from '@/lib/types'

export default function History() {
  const { runs, reload } = useRuns()
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [deleting, setDeleting] = useState(false)
  const router = useRouter()
  const [tool, setTool] = useState<string>('all')
  const [q, setQ] = useState('')

  const rows = useMemo(() => {
    const term = q.trim().toLowerCase()
    return (runs ?? []).filter(r => (tool === 'all' || r.tool === tool) && (!term || `${r.label} ${r.sub ?? ''} ${r.headline ?? ''}`.toLowerCase().includes(term)))
  }, [runs, tool, q])

  // Runs still in progress cannot be deleted. Selection is pruned to runs that still exist.
  const deletable = (r: RunMeta) => r.status !== 'running'
  const sel = (runs ?? []).filter(r => picked.has(r.id) && deletable(r))
  const toggle = (id: string) => setPicked(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const pick = (list: RunMeta[]) => setPicked(new Set(list.filter(deletable).map(r => r.id)))
  const failed = rows.filter(r => r.status === 'error')
  const allShownPicked = rows.filter(deletable).length > 0 && rows.filter(deletable).every(r => picked.has(r.id))
  const removeSelected = async () => {
    if (!sel.length) return
    const brandKids = sel.some(r => r.tool !== 'brand') && (runs ?? []).some(r => r.tool === 'brand' && !picked.has(r.id))
    const msg = `Delete ${sel.length} saved run${sel.length === 1 ? '' : 's'}? This cannot be undone.${brandKids ? '\n\nIf any of these were part of a brand report, that report keeps its summary but its links to them will stop working.' : ''}`
    if (!confirm(msg)) return
    setDeleting(true)
    await Promise.allSettled(sel.map(r => fetch(`/api/runs/${r.id}`, { method: 'DELETE' })))
    setPicked(new Set())
    await reload()
    setDeleting(false)
  }

  return (
    <>
      <Topbar title="Run history" sub="Every saved run, newest first. Click a row to reopen it, or tick runs to delete them." />
      <div className="content">
        <StorageWarning />
        <Card flush>
          <div className="row" style={{ padding: '14px 16px', borderBottom: '1px solid var(--border)', gap: 10 }}>
            <div className="chips">
              <Chip on={tool === 'all'} onClick={() => setTool('all')} count={runs?.length}>All</Chip>
              {TOOLS.map(t => (
                <Chip key={t.id} on={tool === t.id} onClick={() => setTool(t.id)} count={runs?.filter(r => r.tool === t.id).length}>{t.name}</Chip>
              ))}
            </div>
            <div className="spacer" />
            <input className="input" style={{ maxWidth: 260 }} placeholder="Filter by search term" value={q} onChange={e => setQ(e.target.value)} aria-label="Filter runs" />
          </div>
          <div className={`bulk-bar${sel.length ? ' on' : ''}`}>
            <label className="check-row" style={{ minHeight: 0 }}>
              <input type="checkbox" checked={allShownPicked} onChange={() => (allShownPicked ? setPicked(new Set()) : pick(rows))} aria-label="Select all shown runs" />
              {sel.length ? `${sel.length} selected` : `Select all shown (${rows.filter(deletable).length})`}
            </label>
            {failed.length ? <button type="button" className="btn sm" onClick={() => pick(failed)}>Select failed ({failed.length})</button> : null}
            {sel.length ? <button type="button" className="btn sm" onClick={() => setPicked(new Set())}>Clear</button> : null}
            <div className="spacer" />
            <button type="button" className="btn sm danger" disabled={!sel.length || deleting} onClick={removeSelected}>
              <IconTrash width={14} height={14} /> {deleting ? 'Deleting…' : sel.length ? `Delete ${sel.length}` : 'Delete'}
            </button>
          </div>
          {runs === null ? (
            <div style={{ padding: 16 }} className="stack"><Skeleton h={28} /><Skeleton h={28} /><Skeleton h={28} /></div>
          ) : (
            <DataTable<RunMeta>
              rows={rows}
              rowKey={r => r.id}
              onRowClick={r => router.push(runHref(r))}
              dim={r => r.status === 'error'}
              initialSort={{ key: 'date', dir: 'desc' }}
              pageSize={50}
              empty="No runs match."
              columns={[
                { key: 'pick', label: '', render: r => (
                  <label className="check-cell" onClick={e => e.stopPropagation()} title={deletable(r) ? 'Select for deleting' : 'Still running'}>
                    <input type="checkbox" checked={picked.has(r.id)} disabled={!deletable(r)} onChange={() => toggle(r.id)} aria-label={`Select ${r.label}`} />
                  </label>
                ) },
                { key: 'label', label: 'Search', value: r => r.label, render: r => <span className="ellipsis" style={{ display: 'block', maxWidth: 280 }} title={r.label}>{r.label}</span> },
                { key: 'tool', label: 'Tool', value: r => toolById(r.tool)?.name, render: r => toolById(r.tool)?.name },
                { key: 'mode', label: 'Mode', value: r => modeLabel(r.tool, r.mode), render: r => <span className="pill">{modeLabel(r.tool, r.mode)}</span> },
                { key: 'sub', label: 'Context', render: r => <span className="muted">{r.sub}</span> },
                { key: 'headline', label: 'Result', render: r => <span className="ellipsis" style={{ display: 'block', maxWidth: 360 }}>{r.status === 'error' ? r.error : r.headline}</span> },
                { key: 'date', label: 'Date', value: r => r.createdAt, render: r => shortDate(r.createdAt) },
                { key: 'status', label: 'Status', value: r => r.status, render: r => <span className={`badge ${r.status === 'complete' ? 'tone-good' : r.status === 'error' ? 'tone-bad' : 'tone-info'}`}>{r.status === 'complete' ? 'Saved' : r.status === 'error' ? 'Failed' : 'Running'}</span> },
              ]}
            />
          )}
        </Card>
      </div>
    </>
  )
}
