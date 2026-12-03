// Starts runs in the background, tracks their progress and saves them.
// Every tool registers a job here; the API only ever talks to startRun / getRun.
import { randomUUID } from 'node:crypto'
import { findCached, getRun, saveRun, evictLive } from './store'
import type { Run, ToolId } from './types'

export interface JobContext {
  /** Update the progress shown in the UI */
  phase: (phase: string, progress: number) => void
  /** The saved result of the run named in input.sourceRunId, for re-analysis without scraping */
  source: <T>() => Promise<T | null>
  /** Show an in-progress result (kept in memory, saved only when the run finishes) */
  partial: (result: unknown) => void
}

export interface JobOutput<R> {
  result: R
  headline?: string
}

export interface JobSpec<I extends Record<string, unknown> = Record<string, unknown>, R = unknown> {
  tool: ToolId
  mode: string
  /** Validate and normalise raw input; throw an Error with a readable message if invalid */
  parse: (raw: Record<string, unknown>) => I
  label: (input: I) => string
  sub?: (input: I) => string
  /** Inputs that make two runs "the same" for the 24h cache */
  cacheKey?: (input: I) => string
  ephemeral?: boolean
  run: (input: I, ctx: JobContext) => Promise<JobOutput<R>>
}

/**
 * Throw this when a tool does not apply to the input (e.g. a brand with no physical locations for Google reviews).
 * The run is marked failed with a "Not applicable:" message, and brand reports show it as not included.
 */
export class NotApplicableError extends Error {
  constructor(reason: string) {
    super(`${NOT_APPLICABLE}${reason}`)
    this.name = 'NotApplicableError'
  }
}
export const NOT_APPLICABLE = 'Not applicable: '

const jobs = new Map<string, JobSpec<any, any>>() // eslint-disable-line @typescript-eslint/no-explicit-any

export function registerJob<I extends Record<string, unknown>, R>(spec: JobSpec<I, R>) {
  jobs.set(`${spec.tool}:${spec.mode}`, spec)
}

export function getJob(tool: string, mode: string) {
  return jobs.get(`${tool}:${mode}`)
}

const CACHE_MS = 24 * 60 * 60 * 1000

export async function startRun(tool: string, mode: string, rawInput: Record<string, unknown>, opts: { fresh?: boolean } = {}) {
  const spec = getJob(tool, mode)
  if (!spec) throw new Error(`Unknown tool: ${tool}/${mode}`)
  const input = spec.parse(rawInput)
  const sourceRunId = typeof rawInput.sourceRunId === 'string' ? rawInput.sourceRunId : undefined
  const cacheKey = `${tool}:${mode}:${spec.cacheKey ? spec.cacheKey(input) : JSON.stringify(input)}`

  // Same search in the last 24h: reuse it instead of paying Apify again.
  if (!opts.fresh && !spec.ephemeral && !sourceRunId) {
    const hit = await findCached(cacheKey, CACHE_MS)
    if (hit) return { id: hit.id, cached: true }
  }

  const run: Run = {
    id: randomUUID(),
    tool: spec.tool,
    mode: spec.mode,
    label: spec.label(input),
    sub: spec.sub?.(input),
    input,
    status: 'running',
    phase: 'Starting',
    progress: 3,
    cacheKey: sourceRunId ? `${cacheKey}:re:${sourceRunId}` : cacheKey,
    createdAt: new Date().toISOString(),
    ephemeral: spec.ephemeral,
    sourceRunId,
  }
  await saveRun(run)

  const ctx: JobContext = {
    phase: (phase, progress) => {
      run.phase = phase
      run.progress = Math.max(run.progress, Math.min(99, Math.round(progress)))
    },
    source: async <T,>() => {
      if (!sourceRunId) return null
      const src = await getRun(sourceRunId)
      return (src?.result as T) ?? null
    },
    partial: result => {
      run.result = result
    },
  }

  // Fire and forget. Progress lives in memory; the finished run is written to disk.
  void (async () => {
    try {
      const out = await spec.run(input, ctx)
      run.result = out.result
      run.headline = out.headline
      run.status = 'complete'
      run.phase = 'Done'
      run.progress = 100
    } catch (err) {
      console.error(`[run ${tool}/${mode}] ${run.id}`, err)
      run.result = undefined
      run.status = 'error'
      run.error = err instanceof Error ? err.message : String(err)
    }
    run.finishedAt = new Date().toISOString()
    await saveRun(run).catch(e => console.error('[store] save failed', e))
    if (!run.ephemeral) setTimeout(() => evictLive(run.id), 60_000)
  })()

  return { id: run.id, cached: false }
}

/** Wait for another run to finish (used by the brand report to wait on its tool runs). */
export async function waitForRun(id: string, timeoutMs = 15 * 60_000): Promise<Run> {
  const t0 = Date.now()
  for (;;) {
    const r = await getRun(id)
    if (!r) throw new Error('The run disappeared before it finished.')
    if (r.status !== 'running') return r
    if (Date.now() - t0 > timeoutMs) throw new Error(`Still running after ${Math.round(timeoutMs / 60000)} minutes.`)
    await new Promise(res => setTimeout(res, 2500))
  }
}
