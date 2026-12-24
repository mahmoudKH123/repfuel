import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { db } from './db'
import { exportBackup, parseBackup, restoreBackup } from './backup'
import { keepWeight, setSetsDone } from './repo'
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
  it('starts clean when the day changes to another workout', async () => {
    await setSetsDone('2026-11-18', 'push', 'a', 1, 3, all, at(40, 10))
    await setSetsDone('2026-11-18', 'legs', 'c', 1, 3, ['c'], at(80, 10))
    expect((await db.sessions.get('2026-11-18'))?.log).toEqual({ c: at(80, 10) })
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
