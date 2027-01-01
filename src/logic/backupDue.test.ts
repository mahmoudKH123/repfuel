import { describe, expect, it } from 'vitest'
import { backupAgo, backupDue, backupName, daysBetween, snoozeUntil } from './backupDue'

describe('backup file name', () => {
  it('uses the local date and time, also just after midnight', () => {
    expect(backupName(new Date(2027, 0, 1, 14, 44, 29))).toBe('repfuel-backup-2027-01-01-14-44-29.json')
    expect(backupName(new Date(2027, 0, 2, 0, 5, 3))).toBe('repfuel-backup-2027-01-02-00-05-03.json')
  })

  it('is different for two backups on the same day', () => {
    expect(backupName(new Date(2027, 0, 1, 14, 44, 29))).not.toBe(backupName(new Date(2027, 0, 1, 14, 44, 30)))
  })
})

describe('backup reminder', () => {
  it('counts whole days', () => {
    expect(daysBetween('2026-12-07', '2026-12-14')).toBe(7)
    expect(daysBetween('2026-12-14', '2026-12-14')).toBe(0)
    expect(daysBetween('2026-11-30', '2026-12-01')).toBe(1)
  })

  it('stays hidden with nothing to lose', () => {
    expect(backupDue('2026-12-14', null, null, false)).toBe(false)
  })

  it('shows when never backed up and there is data', () => {
    expect(backupDue('2026-12-14', null, null, true)).toBe(true)
  })

  it('shows from 7 days after the last backup', () => {
    expect(backupDue('2026-12-13', '2026-12-07', null, true)).toBe(false)
    expect(backupDue('2026-12-14', '2026-12-07', null, true)).toBe(true)
  })

  it('stays hidden while snoozed, then comes back', () => {
    const until = snoozeUntil('2026-12-14')
    expect(until).toBe('2026-12-21')
    expect(backupDue('2026-12-20', null, until, true)).toBe(false)
    expect(backupDue('2026-12-21', null, until, true)).toBe(true)
  })

  it('says how long ago', () => {
    expect(backupAgo('2026-12-14', null)).toBe('Never')
    expect(backupAgo('2026-12-14', '2026-12-14')).toBe('Today')
    expect(backupAgo('2026-12-14', '2026-12-13')).toBe('Yesterday')
    expect(backupAgo('2026-12-14', '2026-12-02')).toBe('12 days ago')
  })
})
