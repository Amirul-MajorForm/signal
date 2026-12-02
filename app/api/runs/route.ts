import { NextRequest, NextResponse } from 'next/server'
import { startRun } from '@/lib/jobs'
import { listRuns } from '@/lib/store'

export const dynamic = 'force-dynamic'

// GET /api/runs?tool=reviews&limit=20  -> saved runs, newest first (no result bodies)
export async function GET(req: NextRequest) {
  const tool = req.nextUrl.searchParams.get('tool') || undefined
  const limit = Number(req.nextUrl.searchParams.get('limit')) || undefined
  const runs = await listRuns({ tool, limit })
  return NextResponse.json({ runs })
}

// POST /api/runs { tool, mode, input, fresh }  -> { id, cached }
export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const { tool, mode, input, fresh } = body as { tool: string; mode: string; input: Record<string, unknown>; fresh?: boolean }
    if (!tool || !mode) return NextResponse.json({ error: 'tool and mode are required' }, { status: 400 })
    const out = await startRun(tool, mode, input || {}, { fresh: Boolean(fresh) })
    return NextResponse.json(out)
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : String(err) }, { status: 400 })
  }
}
