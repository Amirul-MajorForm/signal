// One Apify client for every tool: start an actor, wait for it, read its dataset.
// Errors are written for the person using the tool, so they know what to retry.

const BASE = 'https://api.apify.com/v2'

export class ScrapeError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ScrapeError'
  }
}

function token() {
  const t = process.env.APIFY_TOKEN || process.env.APIFY_API_KEY
  if (!t) throw new ScrapeError('APIFY_TOKEN is not set on the server. Add it in Railway variables.')
  return t
}

async function api(path: string, init?: RequestInit) {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token()}`, ...(init?.headers || {}) },
  })
  if (res.status === 401 || res.status === 403) throw new ScrapeError('Apify rejected the token. Check APIFY_TOKEN in Railway variables.')
  if (res.status === 402) throw new ScrapeError('The Apify account is out of credit. Top it up, then run again.')
  if (!res.ok) throw new ScrapeError(`Apify request failed (${res.status}): ${(await res.text()).slice(0, 200)}`)
  return res.json()
}

export interface ActorRunOptions {
  /** Give up and abort after this long. Partial data is still returned if any. */
  timeoutMs: number
  /** Max dataset items to read back */
  limit?: number
  memoryMb?: number
  /** Called as the run progresses, 0 to 1 of the expected wait */
  onTick?: (fraction: number) => void
  /** Plain name for error messages, e.g. "Google reviews scraper" */
  label?: string
}

export async function runActor<T = Record<string, unknown>>(
  actorId: string,
  input: Record<string, unknown>,
  opts: ActorRunOptions,
): Promise<{ items: T[]; partial: boolean; runId: string }> {
  const label = opts.label || actorId
  const mem = opts.memoryMb ? `?memory=${opts.memoryMb}` : ''
  const started = await api(`/acts/${actorId}/runs${mem}`, { method: 'POST', body: JSON.stringify(input) })
  const runId: string = started.data.id
  const datasetId: string = started.data.defaultDatasetId
  const t0 = Date.now()

  while (Date.now() - t0 < opts.timeoutMs) {
    await sleep(4000)
    const run = (await api(`/actor-runs/${runId}`)).data
    opts.onTick?.(Math.min(0.95, (Date.now() - t0) / opts.timeoutMs))
    if (run.status === 'SUCCEEDED') {
      return { items: await dataset<T>(datasetId, opts.limit), partial: false, runId }
    }
    if (['FAILED', 'ABORTED', 'TIMED-OUT', 'TIMED_OUT'].includes(run.status)) {
      const items = await dataset<T>(datasetId, opts.limit).catch(() => [] as T[])
      if (items.length) return { items, partial: true, runId }
      const why = run.statusMessage ? ` Apify says: "${String(run.statusMessage).slice(0, 160)}".` : ''
      throw new ScrapeError(`The ${label} ${run.status.toLowerCase().replace('_', ' ')} before returning any data.${why} Try again, or narrow the search.`)
    }
  }

  // Our own timeout: stop the run so it does not keep spending credit, keep what it found.
  await api(`/actor-runs/${runId}/abort`, { method: 'POST' }).catch(() => {})
  await sleep(2500)
  const items = await dataset<T>(datasetId, opts.limit).catch(() => [] as T[])
  if (items.length) return { items, partial: true, runId }
  throw new ScrapeError(
    `The ${label} timed out after ${Math.round(opts.timeoutMs / 1000)}s with no results and was stopped. ` +
      'Try fewer results or a more specific search, then run again.',
  )
}

export async function dataset<T>(datasetId: string, limit?: number): Promise<T[]> {
  const q = new URLSearchParams({ format: 'json', clean: 'true' })
  if (limit) q.set('limit', String(limit))
  const res = await fetch(`${BASE}/datasets/${datasetId}/items?${q}`, { headers: { Authorization: `Bearer ${token()}` } })
  if (!res.ok) throw new ScrapeError(`Could not read Apify results (${res.status}).`)
  return res.json()
}

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))
