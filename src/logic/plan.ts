import type { Exercise, PlanDay } from '../db/types'

/** A lift as it is on one day: that day's sets x reps, and the day it came from (so a save goes back to that day). */
export type DayExercise = Exercise & { dayId?: string }

/** The day's lifts in order, each with that day's sets x reps. */
export function dayList(day: PlanDay | undefined, byId: Map<string, Exercise>): DayExercise[] {
  if (!day) return []
  return day.exerciseIds.flatMap((id) => {
    const e = byId.get(id)
    if (!e) return []
    const t = day.targets?.[id]
    return [{ ...e, ...(t ? { sets: t.sets, reps: t.reps } : null), dayId: day.id }]
  })
}

/** The superset partner of `id` on this day, if any. A is first, B second. */
export function partnerOf(day: PlanDay | undefined, id: string): { other: string; first: boolean } | null {
  for (const [a, b] of day?.supersets ?? []) {
    if (a === id) return { other: b, first: true }
    if (b === id) return { other: a, first: false }
  }
  return null
}

/** The day in workout order as groups: one lift, or a superset pair [A, B] (placed where A is). */
export function groupsOf<T extends { id: string }>(day: PlanDay | undefined, list: T[]): T[][] {
  const byId = new Map(list.map((e) => [e.id, e]))
  const used = new Set<string>()
  const out: T[][] = []
  for (const e of list) {
    if (used.has(e.id)) continue
    const p = partnerOf(day, e.id)
    const other = p ? byId.get(p.other) : undefined
    if (p && other && !used.has(other.id)) {
      const pair = p.first ? [e, other] : [other, e]
      pair.forEach((x) => used.add(x.id))
      out.push(pair)
    } else {
      used.add(e.id)
      out.push([e])
    }
  }
  return out
}

/** The order sets are done in a superset: A1 B1, A2 B2 ... A lift with fewer sets drops out of the later rounds. */
export function supersetSteps<T extends { id: string; sets: number }>(group: T[]): { id: string; round: number }[] {
  const rounds = Math.max(...group.map((e) => e.sets))
  const out: { id: string; round: number }[] = []
  for (let r = 0; r < rounds; r++) for (const e of group) if (r < e.sets) out.push({ id: e.id, round: r })
  return out
}

/** The next set to do in a group, given the sets ticked per lift; null when the group is done. */
export function nextStep<T extends { id: string; sets: number }>(group: T[], setsDone: (e: T) => number): { e: T; round: number; index: number } | null {
  const steps = supersetSteps(group)
  for (let i = 0; i < steps.length; i++) {
    const e = group.find((x) => x.id === steps[i].id)!
    if (setsDone(e) <= steps[i].round) return { e, round: steps[i].round, index: i }
  }
  return null
}

/** Makes A and B a superset on this day: B moves to right after A. Either one leaves any superset it was in. */
export function linkPair(day: PlanDay, a: string, b: string): Pick<PlanDay, 'exerciseIds' | 'supersets'> {
  const supersets = (day.supersets ?? []).filter((p) => !p.includes(a) && !p.includes(b))
  supersets.push([a, b])
  const ids = day.exerciseIds.filter((id) => id !== b)
  ids.splice(ids.indexOf(a) + 1, 0, b)
  return { exerciseIds: ids, supersets }
}

/** Takes a lift out of its superset on this day (both become normal lifts again). */
export function unlink(day: PlanDay, id: string): Pick<PlanDay, 'supersets'> {
  return { supersets: (day.supersets ?? []).filter((p) => !p.includes(id)) }
}
