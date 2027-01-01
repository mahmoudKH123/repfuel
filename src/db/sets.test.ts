import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { db } from './db'
import { exportBackup, parseBackup, restoreBackup } from './backup'
import { keepWeight, landPicked, pickWeight, setSetsDone } from './repo'
import type { Exercise } from './types'
import { undoable, undoLast } from './undo'

const all = ['a', 'b']
const at = (w: number, ...reps: number[]) => reps.map((r) => ({ w, r }))

describe('set tracking sessions', () => {
  it('ticks the exercise when all sets are done and un-ticks when one is taken back', async () => {
    expect(await setSetsDone('2026-11-16', 'push', 'a', 2, 3, all)).toBe(false)
    let s = await db.sessions.get('2026-11-16')
    expect(s?.sets).toEqual({ a: 2 })
    expect(s?.done).toEqual([])
    await setSetsDone('2026-11-16', 'push', 'a', 3, 3, all)
    expect((await db.sessions.get('2026-11-16'))?.done).toEqual(['a'])
    expect(await setSetsDone('2026-11-16', 'push', 'b', 4, 4, all)).toBe(true)
    await setSetsDone('2026-11-16', 'push', 'a', 1, 3, all)
    s = await db.sessions.get('2026-11-16')
    expect(s?.done).toEqual(['b'])
    expect(s?.finishedAt).toBeUndefined()
  })
  it('keeps the reps of each set, and drops them with the sets', async () => {
    const day = '2026-11-17'
    await setSetsDone(day, 'pull', 'a', 1, 3, all, at(40, 11))
    await setSetsDone(day, 'pull', 'a', 3, 3, all, at(40, 11, 12, 12))
    await setSetsDone(day, 'pull', 'b', 1, 2, all, at(15, 9))
    expect((await db.sessions.get(day))?.log).toEqual({ a: at(40, 11, 12, 12), b: at(15, 9) })
    // Sets changed without saying what they were: the ones that stay keep their reps.
    await setSetsDone(day, 'pull', 'a', 2, 3, all)
    expect((await db.sessions.get(day))?.log?.a).toEqual(at(40, 11, 12))
    await setSetsDone(day, 'pull', 'a', 0, 3, all)
    await setSetsDone(day, 'pull', 'b', 0, 2, all)
    const s = await db.sessions.get(day)
    expect([s?.done, s?.sets, s?.log]).toEqual([[], undefined, undefined])
  })
  it('another workout on the same day starts clean and keeps the first one, back as it was when you switch back', async () => {
    await setSetsDone('2026-11-18', 'push', 'a', 1, 3, all, at(40, 10))
    await setSetsDone('2026-11-18', 'legs', 'c', 1, 3, ['c'], at(80, 10))
    expect((await db.sessions.get('2026-11-18'))?.log).toEqual({ c: at(80, 10) })
    await keepWeight('2026-11-18', 'a', 'push')
    await setSetsDone('2026-11-18', 'push', 'a', 2, 3, all, at(40, 10, 9))
    const s = (await db.sessions.get('2026-11-18'))!
    expect([s.dayId, s.log, s.stay]).toEqual(['push', { a: at(40, 10, 9) }, ['a']])
    expect(s.other).toEqual([{ dayId: 'legs', done: [], sets: { c: 1 }, log: { c: at(80, 10) }, finishedAt: undefined }])
  })
  it('remembers "not now" until the lift is cleared', async () => {
    const day = '2026-11-19'
    await setSetsDone(day, 'push', 'a', 3, 3, all, at(40, 12, 12, 12))
    await keepWeight(day, 'a')
    await keepWeight(day, 'a')
    await setSetsDone(day, 'push', 'b', 1, 3, all, at(20, 10))
    expect((await db.sessions.get(day))?.stay).toEqual(['a'])
    await setSetsDone(day, 'push', 'a', 0, 3, all)
    expect((await db.sessions.get(day))?.stay).toBeUndefined()
  })
  it('undo takes a logged set back with its reps', async () => {
    const day = '2026-11-20'
    await setSetsDone(day, 'push', 'a', 1, 3, all, at(40, 11))
    await undoable('set 2', () => setSetsDone(day, 'push', 'a', 2, 3, all, at(40, 11, 7)))
    await undoLast()
    const s = await db.sessions.get(day)
    expect([s?.sets, s?.log]).toEqual([{ a: 1 }, { a: at(40, 11) }])
  })
  it('goes through a backup and back', async () => {
    const day = '2026-11-21'
    await setSetsDone(day, 'push', 'a', 2, 2, all, at(40, 12, 12))
    await keepWeight(day, 'a')
    const file = parseBackup(JSON.stringify(await exportBackup()))
    await db.sessions.clear()
    await restoreBackup(file)
    const s = await db.sessions.get(day)
    expect([s?.log, s?.stay]).toEqual([{ a: at(40, 12, 12) }, ['a']])
  })
})

describe('a weight picked in the middle of the lift', () => {
  const lift = (id: string): Exercise => ({ id, name: id, sets: 3, reps: 10, weight: 40, unit: 'kg', updatedAt: 1 })
  const kg = async (id: string) => (await db.exercises.get(id))?.weight
  const start = async (day: string) => {
    await db.sessions.clear()
    await db.exercises.bulkPut(all.map(lift))
    await setSetsDone(day, 'push', 'a', 2, 3, all, at(40, 12, 12))
    await pickWeight(day, 'a', 42.5)
  }
  it('waits for the last set, then goes on, and other lifts keep theirs', async () => {
    const day = '2026-11-22'
    await start(day)
    await setSetsDone(day, 'push', 'b', 1, 3, all, at(40, 9))
    expect([await kg('a'), (await db.sessions.get(day))?.up]).toEqual([40, { a: 42.5 }])
    await setSetsDone(day, 'push', 'a', 3, 3, all, at(40, 12, 12, 8))
    const s = await db.sessions.get(day)
    expect([await kg('a'), await kg('b'), s?.up, s?.log?.a]).toEqual([42.5, 40, undefined, at(40, 12, 12, 8)])
  })
  it("goes by the day's reps, not the lift's own, for a superset and for a workout that ended early", async () => {
    const day = '2026-12-05', targets = { a: { sets: 3, reps: 10 }, b: { sets: 3, reps: 10 } }
    await start(day)
    await db.exercises.bulkPut(all.map((id) => ({ ...lift(id), reps: 15 })))
    await db.plan.put({ id: 'push', name: 'Push', short: 'Push', order: 0, exerciseIds: all, targets, supersets: [['a', 'b']] })
    await setSetsDone(day, 'push', 'b', 2, 3, all, at(40, 12, 12))
    await pickWeight(day, 'b', 45)
    await setSetsDone(day, 'push', 'a', 3, 3, all, at(40, 12, 12, 12))
    expect([await kg('a'), await kg('b'), (await db.sessions.get(day))?.up]).toEqual([42.5, 40, { b: 45 }])
    await landPicked('2026-12-06')
    expect([await kg('b'), (await db.exercises.get('b'))?.reps, (await db.plan.get('push'))?.targets]).toEqual([45, 15, targets])
    await db.plan.delete('push')
  })
  it('one undo takes back the last set and the weight together', async () => {
    const day = '2026-11-23'
    await start(day)
    const before = await db.sessions.get(day)
    await undoable('set 3', () => setSetsDone(day, 'push', 'a', 3, 3, all, at(40, 12, 12, 8)))
    expect(await kg('a')).toBe(42.5)
    await undoLast()
    expect([await kg('a'), await db.sessions.get(day)]).toEqual([40, before])
  })
  it('undo of the pick itself leaves the sets alone', async () => {
    const day = '2026-11-24'
    await db.exercises.bulkPut(all.map(lift))
    await setSetsDone(day, 'push', 'a', 2, 3, all, at(40, 12, 12))
    await undoable('pick', () => pickWeight(day, 'a', 45))
    await undoLast()
    const s = await db.sessions.get(day)
    expect([s?.up, s?.log?.a]).toEqual([undefined, at(40, 12, 12)])
  })
  it('a weight you set yourself afterwards wins', async () => {
    const day = '2026-11-25'
    await start(day)
    await db.exercises.update('a', { weight: 50 })
    await setSetsDone(day, 'push', 'a', 3, 3, all, [...at(40, 12, 12), ...at(50, 6)])
    expect([await kg('a'), (await db.sessions.get(day))?.up]).toEqual([50, undefined])
  })
  it('clearing the lift forgets the pick', async () => {
    const day = '2026-11-26'
    await start(day)
    await setSetsDone(day, 'push', 'a', 0, 3, all)
    expect([await kg('a'), (await db.sessions.get(day))?.up]).toEqual([40, undefined])
  })
  it('lands the next day when the last set never came, once, and not on the same day', async () => {
    const day = '2026-11-27'
    await start(day)
    await landPicked(day)
    expect([await kg('a'), (await db.sessions.get(day))?.up]).toEqual([40, { a: 42.5 }])
    await landPicked('2026-11-28')
    const s = await db.sessions.get(day)
    expect([await kg('a'), s?.up, s?.log?.a]).toEqual([42.5, undefined, at(40, 12, 12)])
    await db.exercises.update('a', { weight: 40 })
    await landPicked('2026-11-29')
    expect(await kg('a')).toBe(40)
  })
  it('goes through a backup made in the middle of the lift, and still lands', async () => {
    const day = '2026-11-28'
    await start(day)
    const file = JSON.stringify(await exportBackup())
    await db.sessions.clear()
    await db.exercises.clear()
    await restoreBackup(parseBackup(file))
    expect([await kg('a'), (await db.sessions.get(day))?.up]).toEqual([40, { a: 42.5 }])
    await setSetsDone(day, 'push', 'a', 3, 3, all, at(40, 12, 12, 10))
    expect(await kg('a')).toBe(42.5)
  })
})
