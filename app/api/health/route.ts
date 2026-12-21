import { NextResponse } from 'next/server'
import { savedCount, storageInfo } from '@/lib/store'

export const dynamic = 'force-dynamic'

export async function GET() {
  const storage = storageInfo()
  return NextResponse.json({
    ok: true,
    mock: process.env.USE_MOCK === 'true',
    apify: Boolean(process.env.APIFY_TOKEN || process.env.APIFY_API_KEY),
    claude: Boolean(process.env.ANTHROPIC_API_KEY),
    persistent: storage.persistent,
    storage: { ...storage, savedRuns: await savedCount() },
  })
}
