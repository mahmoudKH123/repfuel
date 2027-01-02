/* Where the foods lie on the black plate (ui/FoodPlate.tsx), in plate radii from its middle. */

export interface Spot { x: number; y: number; d: number }
/** wide: over the whole plate, while you write. close: in the middle, with the numbers round it. picks: the same, in the order of the row. row: along the top edge. */
export type Spread = 'wide' | 'close' | 'picks' | 'row'

const ring = (n: number, r: number, d: number, from = -90): Spot[] =>
  Array.from({ length: n }, (_, i) => { const a = ((from + (i * 360) / n) * Math.PI) / 180; return { x: r * Math.cos(a), y: r * Math.sin(a), d } })
const WIDE: Spot[][] = [
  [],
  [{ x: 0, y: 0, d: 1.16 }],
  [{ x: -0.37, y: 0, d: 0.7 }, { x: 0.37, y: 0, d: 0.7 }],
  [{ x: 0, y: -0.38, d: 0.64 }, { x: -0.36, y: 0.27, d: 0.64 }, { x: 0.36, y: 0.27, d: 0.64 }],
  [{ x: -0.34, y: -0.34, d: 0.6 }, { x: 0.34, y: -0.34, d: 0.6 }, { x: -0.34, y: 0.3, d: 0.6 }, { x: 0.34, y: 0.3, d: 0.6 }],
  ring(5, 0.46, 0.5),
  [...ring(5, 0.5, 0.45), { x: 0, y: 0, d: 0.45 }],
  [...ring(6, 0.5, 0.45), { x: 0, y: 0, d: 0.45 }],
  [...ring(7, 0.53, 0.42), { x: 0, y: 0, d: 0.42 }],
]
export const ROW_MAX = 6
export function spots(n: number, spread: Spread): Spot[] {
  if (spread === 'row') {
    // Closer together when there are more, so the outer ones stay clear of the letters.
    const step = Math.min(0.225, 0.68 / Math.max(1, n - 1))
    return Array.from({ length: n }, (_, i) => { const x = (i - (n - 1) / 2) * step; return { x, y: -0.675 + x * x * 0.3, d: 0.215 } })
  }
  const all = WIDE[n] ?? [...ring(Math.min(9, n - 3), 0.55, 0.36), ...ring(n - Math.min(9, n - 3), 0.2, 0.34)]
  if (spread === 'wide') return all
  // Under the calories and above the words at the bottom.
  const [k, d, y] = n > 5 ? [0.7, 0.76, 0.04] : [0.8, 0.84, 0.05]
  const near = n === 1 ? [{ x: 0, y: 0, d: 1.04 }] : all.map((s) => ({ x: s.x * k, y: s.y * k + y, d: s.d * d }))
  // From left to right, as they lie in the row they come from, so they don't cross each other on the way.
  return spread === 'close' ? near : near.sort((a, b) => (Math.abs(a.x - b.x) > 0.01 ? a.x - b.x : a.y - b.y))
}

/** Which food goes to which of `free` when one is added or taken off: together they move as little as they can, so they don't pass
    over each other. The foods that lay nowhere yet take what is left. */
export function settle(keys: string[], were: Map<string, Spot>, free: Spot[]): Spot[] {
  const at = free.map((_, i) => i), cost = (i: number, s: number) => { const w = were.get(keys[i]); return w ? Math.hypot(w.x - free[s].x, w.y - free[s].y) : 0 }
  for (let again = true; again;) {
    again = false
    for (let i = 0; i < at.length; i++) for (let j = i + 1; j < at.length; j++) {
      if (cost(i, at[j]) + cost(j, at[i]) < cost(i, at[i]) + cost(j, at[j]) - 1e-6) { [at[i], at[j]] = [at[j], at[i]]; again = true }
    }
  }
  return at.map((s) => free[s])
}
