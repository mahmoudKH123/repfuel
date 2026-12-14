import { useEffect, useState } from 'react'
import { exportBackup } from '../db/backup'
import { todayKey } from '../logic/dates'
import { snoozeUntil } from '../logic/backupDue'

// When the last backup was exported and until when the Today reminder is snoozed (date keys, this phone only).
const LAST_KEY = 'rf-last-backup'
const SNOOZE_KEY = 'rf-backup-snooze'
const EVENT = 'rf-backup'

const read = (k: string): string | null => { try { return localStorage.getItem(k) } catch { return null } }
const write = (k: string, v: string) => {
  try { localStorage.setItem(k, v) } catch { /* private mode: the reminder just shows again */ }
  window.dispatchEvent(new Event(EVENT))
}

/** Last backup date and snooze end, kept in step across screens. */
export function useBackupStamp(): { last: string | null; snoozed: string | null } {
  const get = () => ({ last: read(LAST_KEY), snoozed: read(SNOOZE_KEY) })
  const [s, setS] = useState(get)
  useEffect(() => {
    const sync = () => setS(get())
    window.addEventListener(EVENT, sync)
    return () => window.removeEventListener(EVENT, sync)
  }, [])
  return s
}

export function snoozeBackupReminder() {
  write(SNOOZE_KEY, snoozeUntil(todayKey()))
}

/**
 * Exports everything as a JSON file: the share sheet on iPhone (save to Files or iCloud Drive), a download elsewhere.
 * Returns false if the share sheet was closed without saving. A finished export records today's date.
 */
export async function shareBackup(): Promise<boolean> {
  const data = await exportBackup()
  const name = `repfuel-backup-${new Date().toISOString().slice(0, 10)}.json`
  const file = new File([JSON.stringify(data)], name, { type: 'application/json' })
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: 'RepFuel backup' }) } catch { return false }
  } else {
    const url = URL.createObjectURL(file)
    const a = Object.assign(document.createElement('a'), { href: url, download: name })
    a.click()
    URL.revokeObjectURL(url)
  }
  write(LAST_KEY, todayKey())
  return true
}
