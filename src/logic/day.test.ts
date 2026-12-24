import { describe, expect, it } from 'vitest'
import { live, planDay, say, START, type Kind, type Life } from './day'

const T = { kcal: 2400, protein: 150 }
const show = (l: Life, k: Kind, ...r: unknown[]) => planDay(l, k, 'Push', T, ...(r as [])).blocks.map((b) => `${say(b.start)} ${b.name}${b.kcal ? ` ${b.kcal}` : ''}`)
const home: Life = { ...START, home: { from: 660, to: 1140 }, gym: 'before', gymLen: 120 }

describe('my day', () => {
  it('plans an office day', () => {
    expect(show(START, 'office')).toEqual([
      '7:00 AM Wake up', '7:45 AM Breakfast 560', '8:30 AM Leave for work', '9:00 AM Work', '12:15 PM Lunch 710', '4:30 PM Snack 280', '5:45 PM Push',
      '7:30 PM Dinner 850', '11:30 PM Sleep',
    ])
  })
  it('puts the gym on the other side of work when it can\u2019t be first', () => {
    const p = planDay(home, 'office', 'Push', T)
    expect([p.side, p.clash]).toEqual(['after', 'moved'])
    expect(planDay(home, 'home', 'Push', T).side).toBe('before')
  })
  it('has no gym on a rest day', () => {
    const p = planDay(START, 'office', null, T)
    expect([p.blocks.some((b) => b.id === 'gym'), p.clash]).toEqual([false, undefined])
  })
  it('holds for thousands of different lives', () => {
    let seed = 7
    const r = (a: number, b: number, step: number) => { seed = (seed * 48271) % 2147483647; return a + step * (seed % (Math.floor((b - a) / step) + 1)) }
    const bad: string[] = []
    let gyms = 0, all = 0
    for (let i = 0; i < 40000; i++) {
      const wake = r(270, 960, 15), from = wake + r(60, 300, 15), l: Life = {
        ...START, wake, office: { from: from % 1440, to: (from + r(240, 600, 15)) % 1440 }, commute: r(5, 60, 5), sleep: r(360, 540, 15),
        gym: (['before', 'after', 'either'] as const)[r(0, 2, 1)], gymLen: r(30, 120, 15), gymTrip: r(0, 30, 5), meals: r(2, 5, 1),
      }
      l.home = l.office
      const kind = (['office', 'home', 'off'] as const)[r(0, 2, 1)]
      const first = planDay(l, kind, 'Push', T), now = wake + r(0, 900, 5)
      const plans = [first, planDay(l, kind, 'Push', T, { workEnd: (from + r(300, 720, 15)) % 1440 }, { blocks: first.blocks, now }), planDay(l, kind, 'Push', T, { noGym: true }, { blocks: first.blocks, now })]
      plans.forEach((p, k) => {
        all++
        const say2 = () => `${k} ${kind} ${JSON.stringify(l)} now ${now}: ` + p.blocks.map((b) => `${b.start} ${b.name}`).join(', ')
        const meals = p.blocks.filter((b) => b.id.startsWith('meal')), gym = p.blocks.find((b) => b.id === 'gym'), work = p.blocks.find((b) => b.id === 'work'), sum = meals.reduce((s, m) => s + m.kcal!, 0)
        if (gym) gyms++
        if (sum !== T.kcal && meals.some((m) => m.start > now)) bad.push('kcal ' + sum + ' ' + say2())
        if (meals.length !== l.meals) bad.push('count ' + say2())
        if (meals.some((m, j) => j && m.start - meals[j - 1].start < 30)) bad.push('meals too close ' + say2())
        if (gym && work && gym.start < work.end && gym.end > work.start && gym.start > now) bad.push('gym in work ' + say2())
        if (gym && meals.some((m) => m.start > now && m.start > gym.start - 20 && m.start < gym.end)) bad.push('meal in gym ' + say2())
        if (gym && gym.end > p.bed - 30) bad.push('gym in bed ' + say2())
        if (k === 0 && meals.some((m) => m.start >= p.bed)) bad.push('meal in bed ' + say2())
      })
    }
    expect(all).toBe(120000)
    expect(gyms).toBeGreaterThan(50000)
    expect(bad.slice(0, 3)).toEqual([])
  })
})

describe('my day with what really happened', () => {
  const p = planDay(START, 'office', 'Push', T), meals = (q: { blocks: { id: string }[] }) => (q.blocks as ReturnType<typeof live>['blocks']).filter((b) => b.id.startsWith('meal'))
  const base = { target: T, trip: 10, gymLen: 75, workout: 'Push' }
  const [b, l, , d] = meals(p)
  it('ticks the meal you logged around its time and shares out the rest', () => {
    const q = live(p, { ...base, now: b.start + 30, ate: [{ at: b.start + 5, kcal: 900, protein: 50 }] }), m = meals(q)
    expect([m[0].done, m[0].kcal, m[1].done]).toEqual([true, 900, undefined])
    expect(m.slice(1).reduce((s, x) => s + x.kcal!, 0)).toBe(1500)
    expect(m.slice(1).reduce((s, x) => s + x.protein!, 0)).toBe(100)
  })
  it('gives a meal you didn\u2019t log to the ones left', () => {
    const m = meals(live(p, { ...base, now: l.start, ate: [] }))
    expect([m[0].missed, m[0].kcal]).toEqual([true, undefined])
    expect(m.slice(1).reduce((s, x) => s + x.kcal!, 0)).toBe(2400)
  })
  it('never goes below zero once the calories are used up', () => {
    const m = meals(live(p, { ...base, now: l.start + 20, ate: [{ at: l.start, kcal: 2700, protein: 170 }], saved: 800 }))
    expect(m.filter((x) => !x.done && !x.missed).map((x) => [x.kcal, x.protein])).toEqual([[0, 0], [0, 0]])
  })
  it('puts the gym where you really trained, and dinner after it', () => {
    const q = live(p, { ...base, now: d.start + 30, ate: [], trained: d.start + 25 }), gym = q.blocks.find((x) => x.id === 'gym')!, last = meals(q).at(-1)!
    expect([gym.end, gym.done]).toEqual([d.start + 25, true])
    expect(last.start).toBeGreaterThanOrEqual(gym.end + 10)
  })
  it('shows a workout done on a rest day', () => {
    const q = live(planDay(START, 'office', null, T), { ...base, now: 1300, ate: [], trained: 1200 })
    expect(q.blocks.find((x) => x.id === 'gym')?.end).toBe(1200)
  })
})
