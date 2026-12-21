// Saved runs, one JSON file per run in <data dir>/runs (same approach as ai-visibility-audit).
// Runs only survive a redeploy if that folder is on a Railway volume. Railway sets
// RAILWAY_VOLUME_MOUNT_PATH when a volume is attached, so we save there automatically,
// even if DATA_DIR is missing or points somewhere else.
import { mkdir, readdir, readFile, rm, writeFile, rename } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import type { Run, RunMeta } from './types'

const VOLUME = process.env.RAILWAY_VOLUME_MOUNT_PATH ? resolve(process.env.RAILWAY_VOLUME_MOUNT_PATH) : null
const ON_RAILWAY = Boolean(process.env.RAILWAY_ENVIRONMENT || process.env.RAILWAY_ENVIRONMENT_NAME || process.env.RAILWAY_PROJECT_ID)
const requested = process.env.DATA_DIR ? resolve(process.env.DATA_DIR) : null
const inside = (dir: string, parent: string) => dir === parent || dir.startsWith(parent + '/')

export const DATA_DIR =
  VOLUME ? (requested && inside(requested, VOLUME) ? requested : VOLUME) : requested || join(process.cwd(), 'data')
const RUNS_DIR = join(DATA_DIR, 'runs')

if (VOLUME && requested && !inside(requested, VOLUME)) {
  console.warn(`[store] DATA_DIR=${process.env.DATA_DIR} is not on the Railway volume (${VOLUME}). Saving runs to the volume instead.`)
}
if (ON_RAILWAY && !VOLUME) {
  console.warn('[store] No Railway volume is attached. Saved runs will be lost on the next deploy or restart.')
}

/** Where runs are saved, and whether that survives a redeploy. */
export function storageInfo() {
  const persistent = VOLUME ? true : !ON_RAILWAY // a local machine keeps its disk; a Railway container without a volume does not
  return {
    dir: DATA_DIR,
    platform: ON_RAILWAY ? 'railway' : 'local',
    volume: VOLUME,
    persistent,
    note: VOLUME
      ? `Saved on the Railway volume at ${VOLUME}. Runs survive redeploys and restarts.`
      : ON_RAILWAY
        ? 'No Railway volume attached: runs are saved inside the container and are lost on every redeploy or restart.'
        : `Saved on this machine at ${DATA_DIR}.`,
  }
}

interface StoreState {
  loaded: Promise<void> | null
  meta: Map<string, RunMeta>
  /** Results of runs started in this process (and ephemeral lookups) */
  live: Map<string, Run>
}

// Route handlers can be bundled separately, so keep one store per process on globalThis.
const g = globalThis as unknown as { __signalStore?: StoreState }
const state: StoreState = g.__signalStore ?? (g.__signalStore = { loaded: null, meta: new Map(), live: new Map() })

const metaPath = (id: string) => join(RUNS_DIR, `${id}.meta.json`)
const resultPath = (id: string) => join(RUNS_DIR, `${id}.json`)
const safeId = (id: string) => /^[a-zA-Z0-9-]{6,64}$/.test(id)

async function writeAtomic(path: string, data: string) {
  const tmp = `${path}.${process.pid}.tmp`
  await writeFile(tmp, data)
  await rename(tmp, path)
}

function ensureLoaded(): Promise<void> {
  if (!state.loaded) {
    state.loaded = (async () => {
      await mkdir(RUNS_DIR, { recursive: true })
      for (const f of await readdir(RUNS_DIR)) {
        if (!f.endsWith('.meta.json')) continue
        try {
          const m = JSON.parse(await readFile(join(RUNS_DIR, f), 'utf8')) as RunMeta
          if (m.status === 'running' && !state.live.has(m.id)) {
            // The process restarted mid-run. Mark it so the UI can offer a retry.
            m.status = 'error'
            m.error = 'The server restarted while this run was in progress. Run it again.'
            await writeAtomic(metaPath(m.id), JSON.stringify(m))
          }
          state.meta.set(m.id, m)
        } catch {
          /* skip unreadable file */
        }
      }
    })()
  }
  return state.loaded
}

function toMeta(run: Run): RunMeta {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { result, ...meta } = run
  return meta
}

export async function saveRun(run: Run) {
  await ensureLoaded()
  state.live.set(run.id, run)
  if (run.ephemeral) return
  const meta = toMeta(run)
  state.meta.set(run.id, meta)
  await writeAtomic(metaPath(run.id), JSON.stringify(meta))
  if (run.result !== undefined) await writeAtomic(resultPath(run.id), JSON.stringify(run.result))
}

export async function getRun(id: string): Promise<Run | null> {
  if (!safeId(id)) return null
  await ensureLoaded()
  const live = state.live.get(id)
  if (live) return live
  const meta = state.meta.get(id)
  if (!meta) return null
  let result: unknown
  if (meta.status === 'complete' && existsSync(resultPath(id))) {
    try {
      result = JSON.parse(await readFile(resultPath(id), 'utf8'))
    } catch {
      /* missing result file */
    }
  }
  return { ...meta, result }
}

export async function listRuns(filter?: { tool?: string; limit?: number }): Promise<RunMeta[]> {
  await ensureLoaded()
  let all = [...state.meta.values()]
  if (filter?.tool) all = all.filter(m => m.tool === filter.tool)
  all.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  return filter?.limit ? all.slice(0, filter.limit) : all
}

export async function deleteRun(id: string) {
  if (!safeId(id)) return
  await ensureLoaded()
  state.meta.delete(id)
  state.live.delete(id)
  await rm(metaPath(id), { force: true })
  await rm(resultPath(id), { force: true })
}

/** Most recent complete, saved run with the same inputs, if newer than maxAgeMs */
export async function findCached(cacheKey: string, maxAgeMs: number): Promise<RunMeta | null> {
  await ensureLoaded()
  const cutoff = Date.now() - maxAgeMs
  let best: RunMeta | null = null
  for (const m of state.meta.values()) {
    if (m.cacheKey !== cacheKey || m.status !== 'complete') continue
    if (new Date(m.createdAt).getTime() < cutoff) continue
    if (!best || m.createdAt > best.createdAt) best = m
  }
  return best
}

/** Drop finished runs from memory; they stay on disk. */
export function evictLive(id: string) {
  const r = state.live.get(id)
  if (r && r.status !== 'running' && !r.ephemeral) state.live.delete(id)
}

/** Number of saved runs on disk (for the health check). */
export async function savedCount() {
  await ensureLoaded()
  return state.meta.size
}
