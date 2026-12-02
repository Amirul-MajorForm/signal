'use client'

import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useState, type ReactNode } from 'react'
import type { Run, ToolId } from '@/lib/types'
import { ago, shortDate } from '@/lib/format'
import { modeLabel, toolById } from '@/lib/tools-meta'
import { Topbar } from './Shell'
import { Card, Empty, ErrorPanel, Segmented, Skeleton } from './ui'
import { IconBack, IconDownload, IconRefresh, IconTrash } from './icons'
import { RunProgress, RunRow, startRunApi, useRun, useRuns } from './run'

export type Launch = (mode: string, input: Record<string, unknown>, opts?: { fresh?: boolean }) => Promise<void>

export interface ToolPageProps {
  tool: ToolId
  renderForm: (mode: string, launch: Launch, busy: boolean) => ReactNode
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  renderResult: (run: Run<any>, launch: Launch) => ReactNode
  /** Custom in-progress view, used when a running job publishes a partial result */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  renderRunning?: (run: Run<any>) => ReactNode
  /** Replace the default form card (e.g. a wider custom layout) */
  formTitle?: string
}

/**
 * Frame shared by every tool:
 *  - no ?run: mode switch, input form, this tool's recent runs
 *  - ?run=<id>: progress while running, then the result (state lives in the URL so links can be shared)
 */
export function ToolPage({ tool, renderForm, renderResult, renderRunning, formTitle }: ToolPageProps) {
  const meta = toolById(tool)!
  const params = useSearchParams()
  const router = useRouter()
  const path = usePathname()
  const runId = params.get('run')
  const cached = params.get('cached') === '1'
  const mode = params.get('mode') || meta.modes[0].id
  const [busy, setBusy] = useState(false)
  const [launchError, setLaunchError] = useState<string | null>(null)

  const launch: Launch = async (m, input, opts) => {
    setBusy(true)
    setLaunchError(null)
    try {
      const { id, cached } = await startRunApi(tool, m, input, opts?.fresh)
      router.push(`${path}?run=${id}${cached ? '&cached=1' : ''}`)
    } catch (e) {
      setLaunchError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  if (runId) return <RunView key={runId} id={runId} cached={cached} launch={launch} renderResult={renderResult} renderRunning={renderRunning} />

  const setMode = (m: string) => router.replace(`${path}?mode=${m}`)
  const currentMode = meta.modes.find(m => m.id === mode) ?? meta.modes[0]

  return (
    <>
      <Topbar title={meta.name} sub={meta.description}>
        {meta.modes.length > 1 ? <Segmented label="Mode" options={meta.modes.map(m => ({ id: m.id, label: m.label }))} value={currentMode.id} onChange={setMode} /> : null}
      </Topbar>
      <div className="content">
        <Card title={formTitle ?? currentMode.hint} note="Runs are saved to Run history. The same search within 24 hours reuses the saved result instead of scraping again.">
          {renderForm(currentMode.id, launch, busy)}
          {launchError ? <div style={{ marginTop: 12 }}><ErrorPanel title="Could not start the run">{launchError}</ErrorPanel></div> : null}
        </Card>
        <RecentRuns tool={tool} />
      </div>
    </>
  )
}

function RecentRuns({ tool }: { tool: ToolId }) {
  const { runs } = useRuns(tool, 12)
  return (
    <Card title="Recent runs" note="Click to reopen. Nothing is lost on restart.">
      {runs === null ? (
        <div className="list"><Skeleton h={64} /><Skeleton h={64} /></div>
      ) : runs.length ? (
        <div className="grid-2" style={{ gap: 8 }}>{runs.map(r => <RunRow key={r.id} r={r} />)}</div>
      ) : (
        <Empty>No runs yet. Start one above.</Empty>
      )}
    </Card>
  )
}

function RunView({ id, cached, launch, renderResult, renderRunning }: { id: string; cached: boolean; launch: Launch; renderResult: ToolPageProps['renderResult']; renderRunning?: ToolPageProps['renderRunning'] }) {
  const { run, error } = useRun(id)
  const router = useRouter()
  const path = usePathname()

  const exportJson = () => {
    if (!run) return
    const blob = new Blob([JSON.stringify({ tool: run.tool, mode: run.mode, input: run.input, createdAt: run.createdAt, result: run.result }, null, 2)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `${run.tool}-${run.label.replace(/[^\w]+/g, '-').toLowerCase()}-${run.createdAt.slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  const remove = async () => {
    if (!run || !confirm(`Delete the saved run "${run.label}"? This cannot be undone.`)) return
    await fetch(`/api/runs/${run.id}`, { method: 'DELETE' })
    router.push(`${path}?mode=${run.mode}`)
  }

  const back = (
    <button className="btn" onClick={() => router.push(`${path}?mode=${run?.mode ?? ''}`)}>
      <IconBack /> {run?.tool === 'brand' ? 'New report' : 'New search'}
    </button>
  )

  if (error && !run) {
    return (
      <>
        <Topbar title="Run not found">{back}</Topbar>
        <div className="content"><ErrorPanel title="Could not open this run">{error}</ErrorPanel></div>
      </>
    )
  }
  if (!run) {
    return (
      <>
        <Topbar title={<Skeleton h={18} w={220} />}>{back}</Topbar>
        <div className="content"><Skeleton h={90} /><Skeleton h={300} /></div>
      </>
    )
  }

  const sub = [modeLabel(run.tool, run.mode), run.sub, run.status === 'running' ? 'running' : shortDate(run.createdAt)].filter(Boolean).join(' · ')
  return (
    <>
      <Topbar title={run.label} sub={sub}>
        {back}
        {run.status !== 'running' ? (
          <button className="btn" onClick={() => launch(run.mode, { ...run.input, sourceRunId: undefined }, { fresh: true })} title="Scrape again and re-analyse">
            <IconRefresh /> Run fresh
          </button>
        ) : null}
        {run.status === 'complete' ? <button className="btn icon" onClick={exportJson} title="Export JSON" aria-label="Export JSON"><IconDownload /></button> : null}
        {run.status !== 'running' ? <button className="btn icon" onClick={remove} title="Delete run" aria-label="Delete run"><IconTrash /></button> : null}
      </Topbar>
      <div className="content">
        {cached && run.status === 'complete' ? (
          <p className="muted small" style={{ marginBottom: -8 }}>
            Reused a saved run from {ago(run.createdAt)} instead of scraping again. Use Run fresh for new data.
          </p>
        ) : null}
        {run.sourceRunId ? <p className="muted small" style={{ marginBottom: -8 }}>Re-analysed from saved posts with different filters. No new scrape.</p> : null}
        {run.status === 'running' ? (renderRunning && run.result ? renderRunning(run) : <RunProgress run={run} />) : null}
        {run.status === 'error' ? (
          <ErrorPanel title="This run failed">
            {run.error}
            <div style={{ marginTop: 10 }}>
              <button className="btn sm" onClick={() => launch(run.mode, run.input, { fresh: true })}><IconRefresh /> Try again</button>
            </div>
          </ErrorPanel>
        ) : null}
        {run.status === 'complete' && run.result ? renderResult(run, launch) : null}
      </div>
    </>
  )
}
