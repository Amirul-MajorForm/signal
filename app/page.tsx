'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { Topbar } from '@/components/Shell'
import { StorageWarning } from '@/components/StorageWarning'
import { Card, Empty, ErrorPanel, Skeleton } from '@/components/ui'
import { RunRow, startRunApi, useRuns } from '@/components/run'
import { BrandForm } from '@/components/brand'
import type { Launch } from '@/components/ToolPage'
import { SINGLE_TOOLS } from '@/lib/tools-meta'
import { themeForPath } from '@/lib/themes'

function greetingText() {
  const h = new Date().getHours()
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'
}

function TypedGreeting() {
  const [full, setFull] = useState('')
  const [n, setN] = useState(0)
  useEffect(() => setFull(greetingText()), [])
  useEffect(() => {
    if (!full) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return setN(full.length)
    if (n >= full.length) return
    const t = setTimeout(() => setN(x => x + 1), 55)
    return () => clearTimeout(t)
  }, [full, n])
  return <h1 className="greeting">{full.slice(0, n)}<span className="caret" aria-hidden="true" /></h1>
}

const PLATFORM_LABEL: Record<string, string> = { google: 'Google', tiktok: 'TikTok', instagram: 'Instagram', meta: 'Meta + Google' }

export default function Home() {
  const router = useRouter()
  const { runs } = useRuns(undefined, 200)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const latest = runs?.slice(0, 8)
  const running = runs?.filter(r => r.status === 'running').length ?? 0

  const launch: Launch = async (mode, input) => {
    setBusy(true)
    setError(null)
    try {
      const { id, cached } = await startRunApi('brand', mode, input)
      router.push(`/brand?run=${id}${cached ? '&cached=1' : ''}`)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setBusy(false)
    }
  }

  return (
    <>
      <Topbar title="Overview" sub="MajorForm intelligence suite" />
      <div className="content">
        <StorageWarning />
        <div>
          <TypedGreeting />
          <p className="intro">
            Build a brand report, or pick a single tool below.
            {running ? ` ${running} run${running > 1 ? 's are' : ' is'} in progress.` : ''}
          </p>
        </div>

        <section className="card" style={{ borderLeft: '4px solid var(--accent)' }} data-accent={themeForPath('/brand')}>
          <div className="card-head">
            <div>
              <h2 className="card-title">Brand report</h2>
              <div className="card-note">Runs every tool you have inputs for, then Claude writes one consolidated report for pitch prep.</div>
            </div>
            <Link href="/brand" className="btn sm">Saved reports</Link>
          </div>
          <BrandForm launch={launch} busy={busy} />
          {error ? <div style={{ marginTop: 12 }}><ErrorPanel title="Could not start the report">{error}</ErrorPanel></div> : null}
        </section>

        <div className="label" style={{ marginBottom: -8 }}>Single tools</div>
        <div className="tools-row">
          {SINGLE_TOOLS.map(t => {
            const n = runs?.filter(r => r.tool === t.id).length ?? 0
            return (
              <Link key={t.id} href={t.href} className="alert" title={t.description} data-accent={themeForPath(t.href)}>
                <div className="alert-body">
                  <div className="alert-top"><span className={`plat plat-${t.platform}`}>{PLATFORM_LABEL[t.platform ?? 'google']}</span><span className="ellipsis">{t.modes.map(m => m.label).join(' · ')}</span></div>
                  <div className="alert-name">{t.name}</div>
                </div>
                <span className="alert-tag muted">{runs === null ? '' : n ? `${n} saved` : 'No runs yet'}</span>
              </Link>
            )
          })}
        </div>

        <Card title="Latest runs" action={<Link href="/history" className="btn sm">All runs</Link>}>
          {latest === undefined ? (
            <div className="grid-2" style={{ gap: 8 }}><Skeleton h={64} /><Skeleton h={64} /></div>
          ) : latest.length ? (
            <div className="grid-2" style={{ gap: 8 }}>{latest.map(r => <RunRow key={r.id} r={r} showTool />)}</div>
          ) : (
            <Empty>No runs yet. Every run you start is saved here so the team can reopen it.</Empty>
          )}
        </Card>
      </div>
    </>
  )
}
