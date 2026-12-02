'use client'

import { useMemo, useState, type ReactNode } from 'react'

export interface Column<T> {
  key: string
  label: string
  /** Value used for sorting */
  value?: (row: T) => number | string | null | undefined
  render?: (row: T) => ReactNode
  align?: 'right'
  /** Accent-tinted band for the metric that matters */
  highlight?: boolean
  width?: number | string
  title?: string
}

/**
 * The core table from DESIGN.md: sticky header and first column, click-to-sort,
 * "Show more (N left)" instead of pages, horizontal scroll inside the card.
 */
export function DataTable<T>({
  rows, columns, rowKey, initialSort, pageSize = 25, onRowClick, dim, empty = 'Nothing to show.', footer,
}: {
  rows: T[]
  columns: Column<T>[]
  rowKey: (row: T, i: number) => string
  initialSort?: { key: string; dir: 'asc' | 'desc' }
  pageSize?: number
  onRowClick?: (row: T) => void
  dim?: (row: T) => boolean
  empty?: string
  footer?: ReactNode
}) {
  const [sort, setSort] = useState(initialSort)
  const [shown, setShown] = useState(pageSize)

  const sorted = useMemo(() => {
    if (!sort) return rows
    const col = columns.find(c => c.key === sort.key)
    if (!col?.value) return rows
    const v = col.value
    return [...rows].sort((a, b) => {
      const x = v(a), y = v(b)
      if (x == null && y == null) return 0
      if (x == null) return 1
      if (y == null) return -1
      const c = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y))
      return sort.dir === 'asc' ? c : -c
    })
  }, [rows, columns, sort])

  const toggle = (key: string) => {
    setSort(s => (s?.key === key ? { key, dir: s.dir === 'desc' ? 'asc' : 'desc' } : { key, dir: 'desc' }))
  }

  if (!rows.length) return <div className="empty">{empty}</div>

  const left = sorted.length - shown
  return (
    <>
      <div className="table-wrap">
        <table className="dt">
          <thead>
            <tr>
              {columns.map(c => {
                const active = sort?.key === c.key
                return (
                  <th
                    key={c.key}
                    className={`${c.value ? 'sortable' : ''} ${c.align === 'right' ? 'r' : ''}`}
                    style={{ width: c.width }}
                    title={c.title}
                    aria-sort={active ? (sort!.dir === 'asc' ? 'ascending' : 'descending') : undefined}
                    onClick={c.value ? () => toggle(c.key) : undefined}
                  >
                    {c.label}{active ? (sort!.dir === 'asc' ? ' ↑' : ' ↓') : ''}
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {sorted.slice(0, shown).map((r, i) => (
              <tr key={rowKey(r, i)} className={`${onRowClick ? 'clickable' : ''} ${dim?.(r) ? 'dim' : ''}`} onClick={onRowClick ? () => onRowClick(r) : undefined}>
                {columns.map((c, ci) => (
                  <td key={c.key} className={`${c.align === 'right' ? 'r' : ''} ${ci === 0 ? 'name' : ''} ${c.highlight ? 'hl' : ''}`}>
                    {c.render ? c.render(r) : String(c.value?.(r) ?? '')}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
          {footer}
        </table>
      </div>
      {left > 0 ? (
        <div className="show-more">
          <button className="btn sm" onClick={() => setShown(s => s + pageSize)}>Show more ({left} left)</button>
        </div>
      ) : null}
    </>
  )
}
