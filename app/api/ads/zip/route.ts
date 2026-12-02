import { NextRequest, NextResponse } from 'next/server'
import { getRun } from '@/lib/store'
import { buildZip } from '@/lib/zip'
import type { MetaCategoryResult } from '@/lib/types'

export const dynamic = 'force-dynamic'

const slug = (s: string, n = 40) => s.replace(/[^a-zA-Z0-9 ]/g, '').trim().replace(/\s+/g, '-').slice(0, n) || 'item'

// GET /api/ads/zip?run=<id>&section=<n|all>  -> example creatives for a category run, one folder per theme
export async function GET(req: NextRequest) {
  const id = req.nextUrl.searchParams.get('run') || ''
  const section = req.nextUrl.searchParams.get('section') || 'all'
  const run = await getRun(id)
  if (!run || run.tool !== 'ads' || run.mode !== 'meta-category' || !run.result) return NextResponse.json({ error: 'Category run not found' }, { status: 404 })
  const res = run.result as MetaCategoryResult
  const sections = section === 'all' ? res.sections.map((s, i) => ({ s, i })) : [{ s: res.sections[Number(section)], i: Number(section) }].filter(x => x.s)

  const files: { name: string; data: Buffer }[] = []
  for (const { s, i } of sections) {
    const folder = `${i + 1}-${slug(s.headline, 50)}`
    for (const [k, ref] of (s.adRefs || []).entries()) {
      const ad = res.samples[ref]
      if (!ad?.imageUrl) continue
      try {
        const r = await fetch(ad.imageUrl, { signal: AbortSignal.timeout(15_000) })
        if (!r.ok) continue
        const ext = (r.headers.get('content-type') || '').includes('png') ? 'png' : 'jpg'
        files.push({ name: `${folder}/${slug(ad.pageName, 30)}-${k + 1}.${ext}`, data: Buffer.from(await r.arrayBuffer()) })
      } catch {
        /* skip images that fail */
      }
    }
  }
  if (!files.length) return NextResponse.json({ error: 'None of the example images could be downloaded. Meta image links expire after a few days; run the search again for fresh links.' }, { status: 404 })
  return new NextResponse(new Uint8Array(buildZip(files)), {
    headers: { 'Content-Type': 'application/zip', 'Content-Disposition': `attachment; filename="ads-${slug(res.keyword)}.zip"` },
  })
}
