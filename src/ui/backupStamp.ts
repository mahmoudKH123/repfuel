import { useEffect, useState } from 'react'
import { exportBackup } from '../db/backup'
import { todayKey } from '../logic/dates'
import { backupName, snoozeUntil } from '../logic/backupDue'
import { backupFolder, hasBackupFolder } from './backupFolder'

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
 * Exports everything as a JSON file. The iPhone app saves the next "Backup 3" in the folder picked once; a browser
 * uses its share sheet or a download. Returns what to tell the user, or null if it was closed without saving, and
 * throws if the backup could not be saved. A finished export records today's date.
 */
export async function shareBackup(): Promise<string | null> {
  const data = await exportBackup()
  if (hasBackupFolder()) {
    const saved = await backupFolder.save({ data: JSON.stringify(data) })
    if (!saved.name) return null
    write(LAST_KEY, todayKey())
    return `Saved as ${saved.name} in ${saved.folder}`
  }
  const name = backupName(new Date())
  const file = new File([JSON.stringify(data)], name, { type: 'application/json' })
  if (navigator.canShare?.({ files: [file] })) {
    // No title: iOS saves it as a second file, text.txt, and a folder that already has one makes Save do nothing.
    try { await navigator.share({ files: [file] }) } catch { return null }
  } else {
    const url = URL.createObjectURL(file)
    const a = Object.assign(document.createElement('a'), { href: url, download: name })
    a.click()
    URL.revokeObjectURL(url)
  }
  write(LAST_KEY, todayKey())
  return 'Backup exported'
}
