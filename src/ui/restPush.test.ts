import { beforeEach, describe, expect, it, vi } from 'vitest'

const phone = { allowed: vi.fn(), ask: vi.fn(), set: vi.fn(), cancel: vi.fn() }
const postRest = vi.fn()
vi.mock('./restAlert', () => ({ hasRestAlert: () => true, restAlert: phone }))
vi.mock('../logic/ai', () => ({ getPass: () => '', postRest }))

const { alertsBlocked, canNotify, enableRestPush, syncRestPush } = await import('./restPush')
const settled = () => new Promise((r) => setTimeout(r, 0))

describe('rest alerts in the iPhone app', () => {
  beforeEach(() => { for (const f of [...Object.values(phone), postRest]) f.mockReset().mockResolvedValue({}) })

  it('sets the alert on the phone for when the rest ends, without the server or a passcode', async () => {
    expect(canNotify()).toBe(true)
    syncRestPush({ endsAt: 1_800_000_000_000, total: 90, next: 'Set 2 of 3' })
    await settled()
    expect(phone.set).toHaveBeenCalledWith({ at: 1_800_000_000_000, title: 'Rest over', body: 'Go: Set 2 of 3' })
    expect(postRest).not.toHaveBeenCalled()
  })

  it('cancels it when the rest is skipped', async () => {
    syncRestPush(null)
    await settled()
    expect(phone.cancel).toHaveBeenCalledOnce()
    expect(phone.set).not.toHaveBeenCalled()
  })

  it('keeps the order: a skip right after a set ends with no alert', async () => {
    const calls: string[] = []
    phone.set.mockImplementation(async () => { await settled(); calls.push('set') })
    phone.cancel.mockImplementation(async () => { calls.push('cancel') })
    syncRestPush({ endsAt: 1, total: 90, next: '' })
    syncRestPush(null)
    await settled(); await settled(); await settled()
    expect(calls).toEqual(['set', 'cancel'])
  })

  it('goes on working after one alert fails', async () => {
    phone.set.mockRejectedValueOnce(new Error('no'))
    syncRestPush({ endsAt: 1, total: 90, next: '' })
    syncRestPush(null)
    await settled()
    expect(phone.cancel).toHaveBeenCalledOnce()
  })

  it('says where to turn them on when iPhone has them off', async () => {
    phone.ask.mockResolvedValue({ state: 'no' })
    expect(await enableRestPush()).toMatch(/iPhone Settings/)
    phone.ask.mockResolvedValue({ state: 'yes' })
    expect(await enableRestPush()).toBeNull()
  })

  it('counts as blocked only when iPhone said no', async () => {
    for (const [state, blocked] of [['no', true], ['yes', false], ['unasked', false]] as const) {
      phone.allowed.mockResolvedValue({ state })
      expect(await alertsBlocked()).toBe(blocked)
    }
  })
})
