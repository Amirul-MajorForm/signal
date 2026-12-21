'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { SINGLE_TOOLS } from '@/lib/tools-meta'
import { faviconSvg, themeForPath } from '@/lib/themes'
import {
  IconAds, IconHistory, IconReport, IconHome, IconInstagram, IconMenu, IconMoon, IconSearch, IconStar, IconSun, IconTikTok, IconTrends, LogoMark,
} from './icons'

const ICONS: Record<string, (p: object) => ReactNode> = {
  reviews: IconStar, search: IconSearch, trends: IconTrends, tiktok: IconTikTok, instagram: IconInstagram, ads: IconAds,
}

const NavCtx = createContext<{ open: () => void }>({ open: () => {} })

export function Shell({ children }: { children: ReactNode }) {
  const path = usePathname()
  const [open, setOpen] = useState(false)
  const [theme, setTheme] = useState<'light' | 'dark'>('light')

  useEffect(() => setOpen(false), [path])
  // Each section has its own colour: sidebar tint, accent, logo and favicon follow the page.
  useEffect(() => {
    const id = themeForPath(path)
    document.documentElement.dataset.accent = id
    const link = document.getElementById('favicon') as HTMLLinkElement | null
    if (link) link.href = `data:image/svg+xml,${encodeURIComponent(faviconSvg(id))}`
  }, [path])
  useEffect(() => {
    setTheme(document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light')
  }, [])

  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark'
    setTheme(next)
    document.documentElement.dataset.theme = next
    try { localStorage.setItem('signal-theme', next) } catch { /* private mode */ }
  }

  const isActive = (href: string) => (href === '/' ? path === '/' : path.startsWith(href))

  return (
    <NavCtx.Provider value={{ open: () => setOpen(true) }}>
      <div className="shell">
        <aside className={`sidebar${open ? ' open' : ''}`} aria-label="Main navigation">
          <Link href="/" className="sb-logo">
            <span className="sb-logo-mark"><LogoMark /></span>
            <span className="sb-wordmark">Signal<small>MajorForm intelligence</small></span>
          </Link>
          <div className="sb-label">Main menu</div>
          <nav className="sb-nav">
            <Link href="/" className={`sb-item${isActive('/') ? ' active' : ''}`} aria-current={isActive('/') ? 'page' : undefined}>
              <IconHome /> Overview
            </Link>
            {SINGLE_TOOLS.map(t => {
              const Icon = ICONS[t.id]
              return (
                <Link key={t.id} href={t.href} className={`sb-item${isActive(t.href) ? ' active' : ''}`} aria-current={isActive(t.href) ? 'page' : undefined}>
                  <Icon /> {t.name}
                </Link>
              )
            })}
          </nav>
          <div className="sb-label">Saved</div>
          <nav className="sb-nav">
            <Link href="/brand" className={`sb-item${isActive('/brand') ? ' active' : ''}`}>
              <IconReport /> Brand reports
            </Link>
            <Link href="/history" className={`sb-item${isActive('/history') ? ' active' : ''}`}>
              <IconHistory /> Run history
            </Link>
          </nav>
          <div className="sb-bottom">
            <button className="sb-item" onClick={toggleTheme} aria-pressed={theme === 'dark'}>
              {theme === 'dark' ? <IconSun /> : <IconMoon />} {theme === 'dark' ? 'Light mode' : 'Dark mode'}
            </button>
          </div>
        </aside>
        <div className={`sb-scrim${open ? ' open' : ''}`} onClick={() => setOpen(false)} aria-hidden="true" />
        <div className="main">{children}</div>
      </div>
    </NavCtx.Provider>
  )
}

export function Topbar({ title, sub, children }: { title: ReactNode; sub?: ReactNode; children?: ReactNode }) {
  const nav = useContext(NavCtx)
  return (
    <header className="topbar">
      <button className="btn icon menu-btn" onClick={nav.open} aria-label="Open menu"><IconMenu /></button>
      <div className="topbar-title">
        <h1 className="ellipsis">{title}</h1>
        {sub ? <div className="sub ellipsis">{sub}</div> : null}
      </div>
      {children ? <div className="topbar-actions">{children}</div> : null}
    </header>
  )
}
