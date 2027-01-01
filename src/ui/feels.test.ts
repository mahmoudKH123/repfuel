import { expect, test } from 'vitest'
import { PAGES, SHARED, notch, type Pattern } from './feels'

const all: [string, Pattern][] = [
  ...Object.entries(PAGES).flatMap(([page, t]) => Object.entries(t).map(([k, v]) => [`${page} ${k}`, v] as [string, Pattern])),
  ...Object.entries(SHARED) as [string, Pattern][], ['notch fast', notch(30)], ['notch slow', notch(900)],
]
test.each(all)('%s is something the phone can play', (_, { beats, fade }) => {
  expect(beats.length).toBeGreaterThan(0)
  for (const [when, intensity, sharpness, length] of beats) {
    for (const v of [intensity, sharpness]) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1) }
    expect(when).toBeGreaterThanOrEqual(0)
    expect(length).toBeGreaterThanOrEqual(0)
  }
  fade?.forEach(([when, v], i) => { expect(v).toBeLessThanOrEqual(1); if (i) expect(when).toBeGreaterThan(fade[i - 1][0]) })
})
test('no two pages feel the same', () => {
  for (const touch of ['tap', 'tick', 'set'] as const) {
    const feels = Object.values(PAGES).map((t) => JSON.stringify(t[touch]))
    expect(new Set(feels).size).toBe(feels.length)
  }
})
test('the wheel clicks deeper as it slows', () => {
  expect(notch(300).beats[0][2]).toBeLessThan(notch(33).beats[0][2])
  expect(notch(300).beats[1][1]).toBeGreaterThan(notch(33).beats[1][1])
})
test('the slam is the strongest moment of the launch film, and short', () => {
  const most = (q: Pattern) => Math.max(...q.beats.map((b) => b[1]))
  for (const k of ['wind', 'touch', 'clink', 'land'] as const) expect(most(SHARED[k])).toBeLessThan(0.7)
  expect(most(SHARED.slam)).toBe(1)
  expect(Math.max(...SHARED.slam.beats.map((b) => b[0] + b[3]))).toBeLessThan(0.3)
})
