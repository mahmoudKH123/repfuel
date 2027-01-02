import 'fake-indexeddb/auto'
import { expect, test } from 'vitest'
import { db } from '../db/db'
import { addWater } from '../db/repo'
import { undoLast, undoable } from '../db/undo'
import { dragWater, stepWidth } from './waterDrag'

test('a step is as wide as it is drawn, and never under 6 px', () => {
  expect(stepWidth(210, 3000)).toBe(7)
  expect(stepWidth(210, 6000)).toBe(6)
  expect(stepWidth(210, 0)).toBe(6)
})
test('right adds, left takes away, in steps of 100 ml, never below empty', () => {
  expect(dragWater(500, 21, 7).ml).toBe(800)
  expect(dragWater(1000, -49, 7).ml).toBe(300)
  expect(dragWater(500, -300, 7)).toEqual({ exact: 0, ml: 0 })
  expect(dragWater(550, 1, 7).ml).toBe(550)
  expect(dragWater(3000, 70, 7).ml).toBe(4000)
})
test('two wrong taps go in one move, and one undo puts the whole move back', async () => {
  const day = '2027-01-02'
  await addWater(day, 600)
  await addWater(day, 500)
  await addWater(day, 500)
  await undoable('− 1.2 L water', () => addWater(day, -1200))
  expect(await db.water.get(day)).toEqual({ date: day, ml: 400, sips: [400] })
  await undoLast()
  expect(await db.water.get(day)).toEqual({ date: day, ml: 1600, sips: [600, 500, 500] })
  await addWater(day, -9000)
  expect(await db.water.get(day)).toEqual({ date: day, ml: 0, sips: [] })
})
