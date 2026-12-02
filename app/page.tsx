'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { Topbar } from '@/components/Shell'
import { Card, Empty, Skeleton } from '@/components/ui'
import { RunRow, useRuns } from '@/components/run'
import { TOOLS } from '@/lib/tools-meta'
import { ago } from '@/lib/format'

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
  const { runs } = useRuns(undefined, 200)
  const latest = runs?.slice(0, 8)
  const running = runs?.filter(r => r.status === 'running').length ?? 0

  return (
    <>
      <Topbar title="Overview" sub="MajorForm intelligence suite" />
      <div className="content">
        <div>
          <TypedGreeting />
          <p className="intro">
            Pick a tool to research a category, a competitor or a platform.
            {running ? ` ${running} run${running > 1 ? 's are' : ' is'} in progress.` : ''}
          </p>
        </div>

        <div className="grid-2" style={{ gap: 12 }}>
          {TOOLS.map(t => {
            const mine = runs?.filter(r => r.tool === t.id) ?? []
            const last = mine.find(r => r.status === 'complete')
            return (
              <Link key={t.id} href={t.href} className="alert">
                <div className="alert-body">
                  <div className="alert-top">
                    <span className={`plat plat-${t.platform === 'meta' ? 'meta' : t.platform}`}>{PLATFORM_LABEL[t.platform ?? 'google']}</span>
                    <span>{t.modes.map(m => m.label).join(' · ')}</span>
                  </div>
                  <div className="alert-name">{t.name}</div>
                  <div className="alert-detail">{t.description}</div>
                </div>
                <span className="alert-tag muted" style={{ textAlign: 'right' }}>
                  {runs === null ? '' : mine.length ? <>{mine.length} saved<br /><span style={{ fontWeight: 500 }}>last {ago(last?.createdAt ?? mine[0].createdAt)}</span></> : 'No runs yet'}
                </span>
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
