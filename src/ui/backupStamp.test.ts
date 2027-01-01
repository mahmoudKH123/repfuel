import { beforeEach, describe, expect, it, vi } from 'vitest'

const save = vi.fn()
vi.mock('./backupFolder', () => ({ hasBackupFolder: () => true, backupFolder: { save } }))
vi.mock('../db/backup', () => ({ exportBackup: async () => ({ app: 'repfuel', entries: [1, 2] }) }))

const store = new Map<string, string>()
vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v) } })
vi.stubGlobal('window', { dispatchEvent: () => true })

const { shareBackup } = await import('./backupStamp')

describe('backup in the iPhone app', () => {
  beforeEach(() => { store.clear(); save.mockReset() })

  it('hands over the whole backup, says where it went and records the date', async () => {
    save.mockResolvedValue({ name: 'Backup 3', folder: 'RepFuel › Backups' })
    expect(await shareBackup()).toBe('Saved as Backup 3 in RepFuel › Backups')
    expect(JSON.parse(save.mock.calls[0][0].data)).toEqual({ app: 'repfuel', entries: [1, 2] })
    expect(store.has('rf-last-backup')).toBe(true)
  })

  it('does not count as a backup when the folder picker is closed', async () => {
    save.mockResolvedValue({ cancelled: true })
    expect(await shareBackup()).toBeNull()
    expect(store.has('rf-last-backup')).toBe(false)
  })

  it('passes a failure on and does not count it as a backup', async () => {
    save.mockRejectedValue(new Error('The backup was not saved: no space.'))
    await expect(shareBackup()).rejects.toThrow('not saved')
    expect(store.has('rf-last-backup')).toBe(false)
  })
})
