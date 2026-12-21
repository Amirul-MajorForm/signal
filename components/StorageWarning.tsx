'use client'

import { useEffect, useState } from 'react'

/** Shown only when saved runs would be lost on the next deploy (Railway without a volume). */
export function StorageWarning() {
  const [note, setNote] = useState<string | null>(null)
  useEffect(() => {
    fetch('/api/health', { cache: 'no-store' })
      .then(r => r.json())
      .then(h => { if (h?.storage && !h.storage.persistent) setNote(h.storage.note) })
      .catch(() => {})
  }, [])
  if (!note) return null
  return (
    <div className="callout warn" role="status">
      <div className="label">Runs are not being kept</div>
      <div className="callout-text" style={{ fontSize: 13.5 }}>
        {note} In Railway, add a volume to this service with mount path <code>/data</code>. Signal uses it automatically after the next deploy.
      </div>
    </div>
  )
}
