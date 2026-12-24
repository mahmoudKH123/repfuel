import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { db, ensureSeeded } from './db'
import { ensureWeek, fitMissed, getSettings, saveTrainingWeek, saveWeek, weekState } from './repo'
import { summarizeDay } from '../logic/budget'
import { addDays } from '../logic/dates'
import { DEFAULT_WEEK, dayIndex, newWeek, openFrom, putOn, restOn, trainOn } from '../logic/schedule'

// Sat 19/12 – Fri 25/12/2026. Normal week: Arms, rest, Push, Pull, Legs, rest, C&B.
const W = '2026-12-19'
const NEXT = '2026-12-26'
const none = new Map<number, string>()
const count = (days: string[]) => days.filter((d) => d !== 'rest').length

describe('rest on a training day', () => {
  it('moves the workout to a day left this week, and nothing is lost', () => {
    const { plan, r } = restOn(newWeek(W, W), 4, 4, new Map([[0, 'arms'], [2, 'push'], [3, 'pull']])) // Wednesday, Legs
    expect(r.drop).toEqual([])
    expect(r.days[4]).toBe('rest')
    expect(r.days.slice(5).sort()).toEqual(['chestback', 'legs'])
    expect(plan.blocked).toEqual([4])
  })
  it('asks what to skip when the days left are full', () => {
    const { r } = restOn(newWeek(W, W), 6, 6, new Map([[0, 'arms'], [2, 'push'], [3, 'pull'], [4, 'legs']])) // Friday
    expect(r.drop).toEqual(['chestback'])
  })
  it('counts a workout missed since Train was last open', () => {
    const { plan, r } = restOn(newWeek(W, W), 4, 4, new Map([[0, 'arms'], [2, 'push']])) // Pull missed on Tuesday
    expect(plan.missed).toEqual([3])
    expect(r.drop).toEqual(['legs'])
    expect(r.days.slice(5).sort()).toEqual(['chestback', 'pull'])
  })
})

describe('training on a rest day', () => {
  const trained = new Map([[0, 'arms'], [2, 'push'], [3, 'pull'], [4, 'legs']])
  it('brings the next workout forward, the two days swap', () => {
    expect(trainOn(newWeek(W, W), 5, 5, trained)?.days).toEqual(['arms', 'rest', 'push', 'pull', 'legs', 'chestback', 'rest'])
  })
  it('switching a day to rest and back gives it its workout again', () => {
    const { plan, r } = restOn(newWeek(W, W), 4, 4, new Map([[0, 'arms'], [2, 'push'], [3, 'pull']]))
    const back = trainOn({ ...plan, days: r.days }, 4, 4, new Map([[0, 'arms'], [2, 'push'], [3, 'pull']]))!
    expect(back.days[4]).not.toBe('rest')
    expect(back.blocked).toEqual([])
    expect(back.days.slice(4).filter((d) => d !== 'rest').sort()).toEqual(['chestback', 'legs'])
  })
  it('asks which one when none is left, then uses your pick', () => {
    const plan = { ...newWeek(W, W), days: ['arms', 'rest', 'push', 'pull', 'legs', 'chestback', 'rest'] }
    const done = new Map([...trained, [5, 'chestback']])
    expect(trainOn(plan, 6, 6, done)).toBeNull()
    const picked = trainOn({ ...plan, dropped: ['legs'] }, 6, 6, done, 'legs')!
    expect(picked.days[6]).toBe('legs')
    expect(picked.days[4]).toBe('legs') // what was done on Wednesday stays
    expect(picked.dropped).toEqual([])
  })
  it('fits a missed workout in first, so the day keeps its workout when Train opens', () => {
    const next = trainOn(newWeek(W, W), 5, 5, new Map([[0, 'arms'], [2, 'push'], [3, 'pull']]))! // Legs missed on Wednesday
    expect(next.missed).toEqual([4])
    expect(next.days.slice(5).sort()).toEqual(['chestback', 'legs'])
  })
  it('a day that already has a workout in the plan keeps it', () => {
    expect(trainOn(newWeek(W, W), 6, 5, trained)?.days).toEqual(DEFAULT_WEEK)
  })
})

it('only today (or tomorrow once trained) and later can change; a later week is all open', () => {
  expect(openFrom(3, none)).toBe(3)
  expect(openFrom(3, new Map([[3, 'pull']]))).toBe(4)
  expect(openFrom(-4, none)).toBe(0)
  expect(putOn(newWeek(W, W), 6, 'legs', 5).days).toEqual(['arms', 'rest', 'push', 'pull', 'legs', 'rest', 'legs'])
})

describe('the calories follow the plan', () => {
  beforeEach(async () => { await ensureSeeded(); await Promise.all([db.weeks.clear(), db.days.clear(), db.sessions.clear()]) })
  const type = async (date: string) => summarizeDay(date, [], await db.days.toArray(), await getSettings()).type
  /** Every day from `from` on: the plan and the calories say the same. */
  const agree = async (week: string, from: number, today: string) => {
    const { plan } = await weekState(week, today)
    for (let i = from; i < 7; i++) expect([i, await type(addDays(week, i))]).toEqual([i, plan.days[i] === 'rest' ? 'rest' : 'training'])
  }

  it('this week: rest, then training again', async () => {
    const today = '2026-12-23'
    await ensureWeek(W, today)
    const s = await weekState(W, today)
    const { plan, r } = restOn(s.plan, 4, dayIndex(W, today), s.trained)
    await saveWeek({ ...plan, days: r.days }, today)
    expect(await type(today)).toBe('rest')
    await agree(W, 4, today)
    await saveWeek(trainOn((await weekState(W, today)).plan, 4, 4, none)!, today)
    expect(await type(today)).toBe('training')
    await agree(W, 4, today)
  })

  it('looking at a later week saves nothing; changing it holds when that week starts', async () => {
    const today = '2026-12-23'
    const s = await weekState(NEXT, today)
    expect(s.plan.days).toEqual(DEFAULT_WEEK)
    expect(await db.weeks.count()).toBe(0)
    const { plan, r } = restOn(s.plan, 2, dayIndex(NEXT, today), s.trained)
    expect(r.drop).toEqual([])
    await saveWeek({ ...plan, days: r.days }, today)
    await agree(NEXT, 0, today)
    expect((await ensureWeek(NEXT, NEXT)).days).toEqual(r.days)
  })

  it('a new normal week reaches later weeks you changed, and keeps the days you can\'t train', async () => {
    const today = '2026-12-23'
    await ensureWeek(W, today)
    const s = await weekState(NEXT, today)
    const { plan, r } = restOn(s.plan, 2, dayIndex(NEXT, today), s.trained)
    await saveWeek({ ...plan, days: r.days }, today)
    const third = addDays(NEXT, 7)
    await saveWeek(putOn(newWeek(third, today), 1, 'legs', 0), today)
    const normal = ['push', 'pull', 'rest', 'legs', 'chestback', 'rest', 'arms']
    await saveTrainingWeek(normal, false, today)
    const next = (await weekState(NEXT, today)).plan
    expect(next.days[2]).toBe('rest')
    expect(count(next.days)).toBe(5)
    expect((await weekState(third, today)).plan.days).toEqual(normal)
    expect((await weekState(W, today)).plan.days).toEqual(DEFAULT_WEEK) // this week wasn't asked to change
    await agree(NEXT, 0, today)
    await agree(third, 0, today)
    await saveTrainingWeek(DEFAULT_WEEK, false, today)
  })

  it('a missed workout moves as soon as the app opens, once', async () => {
    const today = '2026-12-24' // Thursday, a rest day; Legs was missed on Wednesday
    await saveWeek(newWeek(W, '2026-12-23'), '2026-12-23')
    expect(await type(today)).toBe('rest')
    const m = await fitMissed(today)
    expect(m?.missed).toEqual(['legs'])
    expect(m?.r.drop).toEqual([])
    expect((await weekState(W, today)).plan.days.slice(4)).toEqual(['legs', 'legs', 'chestback'])
    expect(await type(today)).toBe('training')
    await agree(W, 5, today)
    expect(await fitMissed(today)).toBeNull()
  })

  it('a full week saves nothing and says what to skip; sorting it out yourself stops the question', async () => {
    const today = '2026-12-25' // Friday, C&B; Legs was missed on Wednesday
    const plan = newWeek(W, '2026-12-23')
    await saveWeek(plan, '2026-12-23')
    const m = await fitMissed(today)
    expect(m?.r.drop).toEqual(['legs'])
    expect((await weekState(W, today)).plan).toEqual(plan)
    await saveWeek({ ...plan, declined: true }, today)
    expect(await fitMissed(today)).toBeNull()
  })

  it('nothing moves when the workout was done', async () => {
    await saveWeek(newWeek(W, '2026-12-23'), '2026-12-23')
    await db.sessions.put({ date: '2026-12-23', dayId: 'legs', done: ['x'] })
    expect(await fitMissed('2026-12-24')).toBeNull()
  })
})
