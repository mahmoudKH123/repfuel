import { afterEach, describe, expect, it } from 'vitest'
import { isNight, setWake, todayKey } from './dates'

const at = (h: number, m = 0, day = 5) => new Date(2027, 0, day, h, m)

describe('when a day starts', () => {
  afterEach(() => setWake(0))

  it('stays on the same day after midnight, until 2 hours before you get up', () => {
    setWake(420) // 7:00 AM
    expect(todayKey(at(23, 59, 4))).toBe('2027-01-04')
    expect(todayKey(at(0, 0))).toBe('2027-01-04')
    expect(todayKey(at(4, 59))).toBe('2027-01-04')
    expect(todayKey(at(5, 0))).toBe('2027-01-05')
    expect(todayKey(at(12))).toBe('2027-01-05')
  })

  it('follows a new wake-up time', () => {
    setWake(300)
    expect(todayKey(at(3, 30))).toBe('2027-01-05')
    setWake(600)
    expect(todayKey(at(3, 30))).toBe('2027-01-04')
    expect(todayKey(at(8, 0))).toBe('2027-01-05')
  })

  it('changes at midnight when you get up before 2 AM', () => {
    setWake(60)
    expect(isNight(at(0, 0))).toBe(false)
    expect(todayKey(at(0, 0))).toBe('2027-01-05')
  })

  it('goes back over a month and a year', () => {
    setWake(420)
    expect(todayKey(new Date(2027, 0, 1, 1, 0))).toBe('2026-12-31')
    expect(todayKey(new Date(2027, 2, 1, 1, 0))).toBe('2027-02-28')
  })
})
