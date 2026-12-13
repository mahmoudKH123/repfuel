import { describe, expect, it } from 'vitest'
import { DEFAULT_WEEK, missedDays, monToSat, newWeek, reshuffle, restWeekdays, toSatWeeks, weekOf } from './schedule'

const W = '2026-11-14' // a Saturday
const plan = (over = {}) => ({ ...newWeek(W, W), ...over })
const count = (days: string[]) => days.filter((d) => d !== 'rest').length

describe('training week', () => {
  it('starts on Saturday and ends on Friday', () => {
    expect(weekOf('2026-11-14')).toBe('2026-11-14') // Sat
    expect(weekOf('2026-11-15')).toBe('2026-11-14') // Sun
    expect(weekOf('2026-11-20')).toBe('2026-11-14') // Fri
    expect(weekOf('2026-11-21')).toBe('2026-11-21') // next Sat
  })
  it('default week is Arms rest Push Pull Legs rest C&B (same weekdays as before)', () => {
    expect(newWeek(W, W).days).toEqual(DEFAULT_WEEK)
    expect(monToSat(['push', 'pull', 'legs', 'rest', 'chestback', 'arms', 'rest'])).toEqual(DEFAULT_WEEK)
    expect(restWeekdays(DEFAULT_WEEK).sort()).toEqual([0, 4]) // Sun, Thu
  })
  it('a week opened on Wednesday only owes Wednesday onwards', () => expect(newWeek(W, '2026-11-18').owed).toEqual(['legs', 'chestback']))

  it('skip Saturday: all 5 still fit Sun–Fri, nothing dropped', () => {
    const r = reshuffle(plan({ blocked: [0] }), 0, new Map())
    expect(r.drop).toEqual([])
    expect(r.days[0]).toBe('rest')
    expect(count(r.days)).toBe(5)
  })
  it('missed Pull on Tuesday: Pull moves later, done days stay', () => {
    const r = reshuffle(plan({ missed: [3] }), 4, new Map([[0, 'arms'], [2, 'push']]))
    expect(r.days.slice(0, 4)).toEqual(['arms', 'rest', 'push', 'pull']) // old label kept, shown crossed out
    expect(r.days.slice(4).filter((d) => d !== 'rest').sort()).toEqual(['chestback', 'legs', 'pull'])
  })
  it('no room: offers to skip Legs only', () => {
    // Trained Sat, then off Sun–Tue; Wed–Fri left for Push, Pull, Legs, C&B.
    const r = reshuffle(plan(), 4, new Map([[0, 'arms']]))
    expect(r.drop).toEqual(['legs'])
    expect(r.days.slice(4).filter((d) => d !== 'rest').sort()).toEqual(['chestback', 'pull', 'push'])
  })
  it('never schedules a dropped workout', () => {
    const r = reshuffle(plan({ dropped: ['legs'], blocked: [0] }), 0, new Map())
    expect(r.days).not.toContain('legs')
  })
  it('finds missed training days since the plan started', () => {
    expect(missedDays(plan(), 4, new Map([[0, 'arms']]))).toEqual([2, 3])
    expect(missedDays(newWeek(W, '2026-11-17'), 4, new Map())).toEqual([3])
  })
})

describe('switch from Mon–Sun weeks', () => {
  // Mon 07/12 – Sun 13/12, Pull moved to Sunday; opened on Tuesday, Monday handled as missed.
  const old = { week: '2026-12-07', startedOn: '2026-12-08', days: ['push', 'rest', 'legs', 'rest', 'chestback', 'arms', 'pull'], owed: ['pull', 'legs', 'chestback', 'arms'], dropped: [], blocked: [], missed: [0] }
  const out = toSatWeeks([old], DEFAULT_WEEK, '2026-12-13')

  it('every date keeps its workout', () => {
    expect(out.map((w) => w.week)).toEqual(['2026-12-05', '2026-12-12'])
    expect(out[0].days.slice(2)).toEqual(old.days.slice(0, 5)) // Mon–Fri of that week
    expect(out[1].days.slice(0, 2)).toEqual(['arms', 'pull']) // Sat, Sun (today)
    expect(out[1].days.slice(2)).toEqual(DEFAULT_WEEK.slice(2)) // Mon–Fri from the normal week
  })
  it('the new week counts from Monday, and Sunday\'s Pull does not cancel Tuesday\'s', () => {
    const w = out[1]
    expect(w.startedOn).toBe('2026-12-14')
    expect(w.owed).toEqual(['push', 'pull', 'legs', 'chestback'])
    const r = reshuffle({ ...w, blocked: [2] }, 1, new Map([[1, 'pull']]))
    expect(r.days.slice(2)).toContain('pull')
  })
  it('keeps the old week\'s start and missed days on the right dates', () => {
    expect(out[0].startedOn).toBe('2026-12-08')
    expect(out[0].missed).toEqual([])  // Monday was before the plan started
    expect(out[0].owed).toEqual(['legs', 'chestback'])
  })
})
