import { expect, test, vi } from 'vitest'
vi.mock('./plateGL', () => ({ PI: Math.PI }))
import { metronome } from './introFilm'

const B = 1000 / 60
const steps = (gaps: number[], beat = B) => { const go = metronome(beat); let t = 1000; go(t); return gaps.map((g) => Math.round((go((t += g)) / beat) * 100) / 100) }

test('moves evenly when frames are asked for a little early or late', () => {
  expect(steps([16, 17, 19, 14, 17, 21, 12, 16, 17])).toEqual(Array(9).fill(1))
  expect(steps([26, 7, 17, 17])).toEqual([1, 1, 1, 1])
})
test('a missed picture counts for two, a long stall for no more', () => {
  expect(steps([16.7, 33.4, 16.7])).toEqual([1, 2, 1])
  expect(steps([16.7, 300, 16.7, 16.7])).toEqual([1, 2, 1, 1])
})
test('keeps to the clock, on 60, 30 and 120 pictures a second', () => {
  const sum = (a: number[]) => a.reduce((x, y) => x + y, 0)
  expect(sum(steps(Array(200).fill(16.9)))).toBeGreaterThanOrEqual(200)
  expect(sum(steps(Array(100).fill(33.3)))).toBe(200)
  expect(steps(Array(50).fill(8.33), 1000 / 120)).toEqual(Array(50).fill(1))
})
