import { addDays, toKey } from './dates'

/** Days between backups before Today shows a reminder. */
export const BACKUP_EVERY = 7

/** Whole days from one date key to another (both YYYY-MM-DD). */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000)
}

/**
 * Today shows the backup reminder when there is something to lose (hasData), no backup in the last BACKUP_EVERY days,
 * and the reminder isn't snoozed (closing it hides it for BACKUP_EVERY days).
 */
export function backupDue(today: string, last: string | null, snoozedUntil: string | null, hasData: boolean): boolean {
  if (!hasData) return false
  if (snoozedUntil && today < snoozedUntil) return false
  return !last || daysBetween(last, today) >= BACKUP_EVERY
}

/** Snooze end date when the reminder is closed today. */
export function snoozeUntil(today: string): string {
  return addDays(today, BACKUP_EVERY)
}

/**
 * File name with the phone's own date and time, so no two backups share one: when names clash, Files on iOS 27.2
 * replaces the older backup even if you choose Keep Both.
 */
export function backupName(now: Date): string {
  const time = [now.getHours(), now.getMinutes(), now.getSeconds()].map((n) => String(n).padStart(2, '0')).join('-')
  return `repfuel-backup-${toKey(now)}-${time}.json`
}

/** "Today", "Yesterday", "12 days ago", or "Never". */
export function backupAgo(today: string, last: string | null): string {
  if (!last) return 'Never'
  const d = daysBetween(last, today)
  if (d <= 0) return 'Today'
  if (d === 1) return 'Yesterday'
  return `${d} days ago`
}
