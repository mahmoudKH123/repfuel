import { describe, expect, it } from 'vitest'
import { settle, spots } from './plateLay'

const names = (n: number) => Array.from({ length: n }, (_, i) => `f${i}`)

describe('settle', () => {
  it('gives every food a spot of its own, whatever is taken off', () => {
    for (let n = 2; n <= 12; n++) for (let out = 0; out < n; out++) {
      const all = names(n), were = new Map(spots(n, 'picks').map((s, i) => [all[i], s]))
      const left = all.filter((_, i) => i !== out), free = spots(n - 1, 'picks'), got = settle(left, were, free)
      expect(new Set(got).size).toBe(n - 1)
      const far = (p: typeof free) => p.reduce((t, s, i) => { const w = were.get(left[i])!; return t + Math.hypot(w.x - s.x, w.y - s.y) }, 0)
      expect(far(got)).toBeLessThanOrEqual(far(free) + 1e-9)
    }
  })
  it('leaves foods where they are when nothing changed', () => {
    const all = names(6), was = spots(6, 'picks')
    expect(settle(all, new Map(was.map((s, i) => [all[i], s])), was)).toEqual(was)
  })
})
