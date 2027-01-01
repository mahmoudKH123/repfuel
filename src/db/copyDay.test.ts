import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { onDay, setWake, todayKey } from '../logic/dates'
import { newWeek, weekCount } from '../logic/schedule'
import { db } from './db'
import { copyDay, logQuick } from './repo'

const ms = (m: number, d: number, h: number, min = 0) => new Date(2026, m - 1, d, h, min).getTime()
const food = { name: 'x', amount: 1, unit: 'serving' as const, estimate: false, kcal: 100, protein: 1, carbs: 1, fat: 1 }

describe('times of copied food', () => {
  beforeEach(async () => { setWake(420); await db.entries.clear() })
  it('each item keeps its clock time on the new day, and a snack after midnight stays at the end of it', async () => {
    await db.entries.bulkAdd([ms(12, 20, 8), ms(12, 20, 13, 30), ms(12, 21, 1)].map((createdAt) => ({ ...food, date: '2026-12-20', createdAt })))
    expect(await copyDay('2026-12-20', '2026-12-21')).toBe(3)
    const got = (await db.entries.where('date').equals('2026-12-21').sortBy('createdAt')).map((e) => e.createdAt)
    expect(got).toEqual([ms(12, 21, 8), ms(12, 21, 13, 30), ms(12, 22, 1)])
  })
  it('food added to another day is stamped on that day; today is simply now', async () => {
    await logQuick('2026-12-20', food)
    const [e] = await db.entries.toArray()
    expect(todayKey(new Date(e.createdAt))).toBe('2026-12-20')
    const now = Date.now()
    expect(onDay(now, todayKey(new Date(now)))).toBe(now)
  })
})

it('the week counts what was planned: a moved workout once, a skipped one too, and only finished ones as done', () => {
  const wp = { ...newWeek('2026-12-26', '2026-12-26'), days: ['push', 'push', 'pull', 'rest', 'arms', 'legs', 'pull'], missed: [0, 1, 2, 4, 5], dropped: ['chestback'] }
  const s = { date: '2027-01-01', dayId: 'pull', done: ['a'] }
  expect(weekCount(wp, [s])).toEqual({ done: 0, total: 5 })
  expect(weekCount(wp, [{ ...s, finishedAt: 1 }])).toEqual({ done: 1, total: 5 })
  expect(weekCount(undefined, [])).toEqual({ done: 0, total: 5 })
})
