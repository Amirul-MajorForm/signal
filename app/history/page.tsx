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
import type { RunMeta } from '@/lib/types'

export default function History() {
  const { runs } = useRuns()
  const router = useRouter()
  const [tool, setTool] = useState<string>('all')
  const [q, setQ] = useState('')

  const rows = useMemo(() => {
    const term = q.trim().toLowerCase()
    return (runs ?? []).filter(r => (tool === 'all' || r.tool === tool) && (!term || `${r.label} ${r.sub ?? ''} ${r.headline ?? ''}`.toLowerCase().includes(term)))
  }, [runs, tool, q])

  return (
    <>
      <Topbar title="Run history" sub="Every saved run, newest first. Click a row to reopen it." />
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
