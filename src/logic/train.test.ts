import { describe, expect, it } from 'vitest'
import { aimFor, breakAt, breaks, climbed, describeChange, fmtClock, fmtWeight, justBroke, lastReps, lastTime, pickedWeight, platesFor, readyToMove, restartAt, restFor, restLeft, startAt, withWeight } from './train'
import type { Exercise, LoggedSet } from '../db/types'

const press: Exercise = { id: 'cp', name: 'Chest Press', sets: 3, reps: 10, weight: 40, unit: 'kg', updatedAt: 0 }
const raise: Exercise = { ...press, id: 'lr', name: 'Lateral Raise', reps: 12, weight: 15 }
const at = (w: number, ...reps: number[]): LoggedSet[] => reps.map((r) => ({ w, r }))

describe('moving up', () => {
  it('a lift of 10 breaks at 12 and restarts at 8, a lift of 12 breaks at 15 and restarts at 10', () => {
    expect([breakAt(10), restartAt(10)]).toEqual([12, 8])
    expect([breakAt(12), restartAt(12)]).toEqual([15, 10])
    expect(restartAt(1)).toBe(1)
  })
  it('takes any two sets at the break number', () => {
    expect(readyToMove(press, at(40, 12, 11, 11))).toBe(false)
    expect(readyToMove(press, at(40, 12, 11, 12))).toBe(true)
    expect(readyToMove(press, at(40, 11, 13, 12))).toBe(true)
    expect(readyToMove(raise, at(15, 14, 14, 14))).toBe(false)
    expect(readyToMove(raise, at(15, 15, 15, 9))).toBe(true)
  })
  it('a lift with one set needs just that one', () => {
    expect(readyToMove({ ...press, sets: 1 }, at(40, 12))).toBe(true)
  })
  it('counts only sets at the weight the lift has now, so moving up never counts twice', () => {
    const log = at(40, 12, 12, 10)
    expect(breaks(press, log)).toBe(2)
    expect(breaks(withWeight(press, 45), log)).toBe(0)
    expect(readyToMove(press, [...at(35, 12), ...at(40, 12)])).toBe(false)
  })
  it('leaves lifts to failure and lifts with no weight alone', () => {
    expect(readyToMove({ ...press, reps: 0 }, at(40, 0, 0, 0))).toBe(false)
    expect(readyToMove({ ...press, weight: 0, noWeight: true }, at(0, 12, 12, 12))).toBe(false)
    expect(readyToMove(press, undefined)).toBe(false)
  })
  it('offers 2.5 or 5 kg, 5 or 10 lbs', () => {
    expect(platesFor('kg')).toEqual([2.5, 5])
    expect(platesFor('lbs')).toEqual([5, 10])
  })
})

describe('asking during the lift', () => {
  const twelve = { ...press, reps: 12, sets: 4 }
  it('asks right after the second set at the break number, any two sets', () => {
    expect(justBroke(press, at(40, 12))).toBe(false)
    expect(justBroke(press, at(40, 12, 12))).toBe(true)
    expect(justBroke(press, at(40, 12, 9, 12))).toBe(true)
    expect(justBroke(twelve, at(40, 14, 15, 14))).toBe(false)
    expect(justBroke(twelve, at(40, 15, 10, 15))).toBe(true)
  })
  it('asks once: not after the sets that follow', () => {
    expect(justBroke(press, at(40, 12, 12, 9))).toBe(false)
    expect(justBroke(press, at(40, 12, 12, 12))).toBe(false)
  })
  it('never for other weights, lifts to failure or lifts with no weight', () => {
    expect(justBroke(press, at(37.5, 12, 12))).toBe(false)
    expect(justBroke(press, [])).toBe(false)
    expect(justBroke({ ...press, reps: 0 }, at(40, 20, 20))).toBe(false)
    expect(justBroke({ ...press, noWeight: true, weight: 0 }, at(0, 12, 12))).toBe(false)
  })
  it('drops a picked weight once the lift has another one or a set is taken back', () => {
    expect(pickedWeight(press, at(40, 12, 12), 42.5)).toBe(42.5)
    expect(pickedWeight({ ...press, weight: 45 }, at(40, 12, 12), 42.5)).toBeUndefined()
    expect(pickedWeight(press, at(40, 12), 42.5)).toBeUndefined()
    expect(pickedWeight(press, at(40, 12, 12))).toBeUndefined()
  })
  it('the climb goes from the restart to the break', () => {
    expect([7, 8, 10, 12, 14].map((r) => climbed(press, r))).toEqual([0, 0.2, 0.6, 1, 1])
    expect([10, 15].map((r) => climbed(twelve, r))).toEqual([1 / 6, 1])
  })
  it('a set starts at the reps you just did, the first one at its aim', () => {
    const was = lastTime(press, at(40, 9, 9, 9))
    expect(startAt(press, 0, [], was)).toBe(10)
    expect(startAt(press, 1, at(40, 12), was)).toBe(12)
    expect(startAt({ ...press, weight: 35 }, 1, at(40, 12), was)).toBe(aimFor({ ...press, weight: 35 }, 1, was))
    expect(startAt({ ...press, reps: 0 }, 1, at(40, 0), was)).toBe(0)
  })
})

describe('reps to aim for', () => {
  it('starts at the target when there is no last time', () => {
    const last = lastTime(press, undefined)
    expect([0, 1, 2].map((k) => aimFor(press, k, last))).toEqual([10, 10, 10])
    expect(lastReps(0, last)).toBeUndefined()
  })
  it('asks for one more than the same set last time, never past the break number', () => {
    const last = lastTime(press, at(40, 12, 11, 9))
    expect([0, 1, 2].map((k) => aimFor(press, k, last))).toEqual([12, 12, 10])
    expect(lastReps(2, last)).toBe(9)
  })
  it('a set you did not do last time goes by the last one you did', () => {
    const last = lastTime(press, at(40, 10, 9))
    expect(aimFor(press, 2, last)).toBe(10)
    expect(lastReps(2, last)).toBe(9)
  })
  it('restarts low after the weight went up, and at the target after it went down', () => {
    expect(aimFor(press, 0, lastTime(press, at(35, 12, 12, 11)))).toBe(8)
    expect(aimFor(raise, 0, lastTime(raise, at(12.5, 15, 15, 12)))).toBe(10)
    expect(aimFor(press, 0, lastTime(press, at(45, 6, 6, 5)))).toBe(10)
  })
  it('a first weight on a new lift is not a move up', () => {
    expect(lastTime(press, at(0, 10, 10, 10))).toEqual({ heavier: false })
    expect(aimFor(press, 0, lastTime(press, at(0, 10, 10, 10)))).toBe(10)
  })
  it('has no aim for a lift to failure', () => expect(aimFor({ ...press, reps: 0 }, 0, lastTime(press, at(40, 9)))).toBe(0))
})

describe('rest', () => {
  it('uses the lift rest, then the default, then 90 s', () => {
    expect(restFor({ restSec: 120 }, 60)).toBe(120)
    expect(restFor({}, 60)).toBe(60)
    expect(restFor({})).toBe(90)
  })
  it('counts rest down in whole seconds and formats it', () => {
    expect(restLeft(10_500, 10_000)).toBe(1)
    expect(restLeft(9_000, 10_000)).toBe(0)
    expect(fmtClock(95)).toBe('1:35')
    expect(fmtClock(5)).toBe('0:05')
  })
})

describe('weights on screen', () => {
  it('keeps quarter kilos, and drops empty decimals', () => {
    expect([60, 62.5, 11.25, 8.75, 0].map(fmtWeight)).toEqual(['60', '62.5', '11.25', '8.75', '0'])
  })
  it('reads back as the same weight, so editing a lift never changes it', () => {
    for (let q = 0; q <= 400; q++) expect(Number(fmtWeight(q / 4))).toBe(q / 4)
  })
  it('hides the noise of adding decimals', () => expect(fmtWeight(0.1 + 0.2)).toBe('0.3'))
})

describe('undo labels', () => {
  const e: Exercise = { id: 'b', name: 'Bench', sets: 3, reps: 10, weight: 60, unit: 'kg', updatedAt: 0 }
  it('says what changed', () => {
    expect(describeChange(e, { ...e, weight: 62.5 })).toBe('Bench 60 → 62.5 kg')
    expect(describeChange(e, { ...e, sets: 4, reps: 8 })).toBe('Bench 3 → 4 sets, 10 → 8 reps')
    expect(describeChange(e, { ...e, name: 'Flat Bench' })).toBe('Bench → Flat Bench')
    expect(describeChange(e, { ...e, restSec: 60 })).toBe('Bench rest time')
    expect(describeChange(e, { ...e })).toBe('Edited Bench')
  })
})

describe('a lift that was to failure last time', () => {
  it('has no reps to beat: it starts at its target', () => {
    const e = { sets: 3, reps: 10, weight: 20 }
    const last = lastTime(e, [{ w: 20, r: 0 }, { w: 20, r: 0 }])
    expect(lastReps(0, last)).toBeUndefined()
    expect(aimFor(e, 0, last)).toBe(10)
  })
})
