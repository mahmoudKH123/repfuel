import { describe, expect, it } from 'vitest'
import type { Exercise, PlanDay } from '../db/types'
import { dayList, groupsOf, linkPair, nextStep, supersetSteps, unlink } from './plan'

const ex = (id: string, sets = 3, reps = 10): Exercise => ({ id, name: id, sets, reps, weight: 10, unit: 'kg', updatedAt: 0 })
const day = (ids: string[], extra: Partial<PlanDay> = {}): PlanDay => ({ id: 'd', name: 'D', short: 'D', order: 0, exerciseIds: ids, ...extra })

describe('plan days', () => {
  it("uses the day's own sets and reps, and remembers the day", () => {
    const byId = new Map([['a', ex('a', 3, 10)]])
    const [a] = dayList(day(['a'], { targets: { a: { sets: 4, reps: 12 } } }), byId)
    expect([a.sets, a.reps, a.dayId]).toEqual([4, 12, 'd'])
  })

  it('groups a superset where A is, A first, even if B comes earlier in the list', () => {
    const d = day(['b', 'x', 'a', 'y'], { supersets: [['a', 'b']] })
    const g = groupsOf(d, ['b', 'x', 'a', 'y'].map((id) => ex(id)))
    expect(g.map((p) => p.map((e) => e.id).join('+'))).toEqual(['a+b', 'x', 'y'])
  })

  it('does sets A1 B1 A2 B2, and a lift with fewer sets drops out', () => {
    expect(supersetSteps([ex('a', 2), ex('b', 3)]).map((s) => `${s.id}${s.round + 1}`)).toEqual(['a1', 'b1', 'a2', 'b2', 'b3'])
  })

  it('finds the next set from the sets ticked', () => {
    const g = [ex('a'), ex('b')]
    const done: Record<string, number> = { a: 1, b: 0 }
    expect(nextStep(g, (e) => done[e.id])).toMatchObject({ e: { id: 'b' }, round: 0 })
    done.b = 1
    expect(nextStep(g, (e) => done[e.id])).toMatchObject({ e: { id: 'a' }, round: 1 })
    done.a = 3; done.b = 3
    expect(nextStep(g, (e) => done[e.id])).toBeNull()
  })

  it('pairing moves B right after A and takes both out of other pairs; unlink splits', () => {
    const d = day(['a', 'x', 'b', 'c'], { supersets: [['b', 'c']] })
    const r = linkPair(d, 'a', 'b')
    expect(r.exerciseIds).toEqual(['a', 'b', 'x', 'c'])
    expect(r.supersets).toEqual([['a', 'b']])
    expect(unlink({ ...d, ...r }, 'b').supersets).toEqual([])
  })
})
