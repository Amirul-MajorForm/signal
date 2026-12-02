import { NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

export function GET() {
  return NextResponse.json({
    ok: true,
    mock: process.env.USE_MOCK === 'true',
    apify: Boolean(process.env.APIFY_TOKEN || process.env.APIFY_API_KEY),
    claude: Boolean(process.env.ANTHROPIC_API_KEY),
    persistent: Boolean(process.env.DATA_DIR),
  })
}
