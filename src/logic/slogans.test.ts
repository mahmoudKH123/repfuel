import { describe, expect, it } from 'vitest'
import { SLOGANS, nextSlogan } from './slogans'

const memory = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v) } } }

describe('slogans', () => {
  it('shows every line once before any repeats, and never the same line twice in a row', () => {
    const store = memory()
    const seen: string[] = []
    for (let i = 0; i < SLOGANS.length * 3; i++) seen.push(nextSlogan(SLOGANS, store))
    expect(new Set(seen.slice(0, SLOGANS.length)).size).toBe(SLOGANS.length)
    for (let i = 1; i < seen.length; i++) expect(seen[i]).not.toBe(seen[i - 1])
  })
  it('has a big list of unique, short lines', () => {
    expect(SLOGANS.length).toBe(100)
    expect(new Set(SLOGANS).size).toBe(SLOGANS.length)
    for (const s of SLOGANS) expect(s.length).toBeLessThanOrEqual(40)
  })
})
