import type { Exercise, LoggedSet, WeightUnit } from '../db/types'

/* ---------- Moving up (24/12/2026) ----------
   Every set aims for one rep more than the same set last time. Two sets at the break number (12 for a lift of 10, 15 for
   a lift of 12) and the lift gets heavier: you pick by how much. The new weight starts next workout, 2 reps under target. */

/** Reps that show the weight has become too light. */
export const breakAt = (reps: number) => reps + (reps < 12 ? 2 : 3)
/** Where a new, heavier weight starts. */
export const restartAt = (reps: number) => Math.max(1, reps - 2)
/** How many sets have to reach the break number. */
export const setsToBreak = (sets: number) => Math.min(2, sets)
/** The two plates you pick from. */
export const platesFor = (unit: WeightUnit): [number, number] => (unit === 'lbs' ? [5, 10] : [2.5, 5])

type Lift = Pick<Exercise, 'sets' | 'reps' | 'weight' | 'noWeight'>

/** Sets that reached the break number at the lift's weight. After moving up there are none, so it never counts twice. */
export const breaks = (e: Lift, log: LoggedSet[] = []) =>
  e.reps && !e.noWeight ? log.filter((s) => s.w === e.weight && s.r >= breakAt(e.reps)).length : 0

export const readyToMove = (e: Lift, log?: LoggedSet[]) => breaks(e, log) >= setsToBreak(e.sets) && e.reps > 0 && !e.noWeight

/** Last time you did this lift: your reps at the weight it has now, or whether the weight has gone up since. */
export interface LastTime { reps?: number[]; heavier: boolean }
export function lastTime(e: Lift, log: LoggedSet[] = []): LastTime {
  const reps = log.filter((s) => s.w === e.weight).map((s) => s.r)
  if (reps.length) return { reps, heavier: false }
  return { heavier: log.some((s) => s.w > 0) && log.every((s) => s.w < e.weight) }
}

/** What you got in set `k` (0-based) last time; a set you didn't do then goes by the last one you did. Nothing when it
 *  was done to failure back then (no reps were written down). */
export const lastReps = (k: number, last: LastTime) => last.reps?.[Math.min(k, last.reps.length - 1)] || undefined

/** Reps to aim for in set `k`: one more than last time, never past the break number. */
export function aimFor(e: Lift, k: number, last: LastTime): number {
  if (!e.reps) return 0
  const was = lastReps(k, last)
  if (was !== undefined) return Math.min(was + 1, breakAt(e.reps))
  return last.heavier ? restartAt(e.reps) : e.reps
}

export const fmtReps = (n: number) => `${n} ${n === 1 ? 'rep' : 'reps'}`
export const fmtWeight = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1))

/** A lift with a new weight. */
export const withWeight = <T extends Exercise>(e: T, weight: number, now = Date.now()): T => ({ ...e, weight, updatedAt: now })

export const DEFAULT_REST = 90

/** Rest between sets: the lift's own time, else the default from Settings, else 90 s. */
export function restFor(e: Pick<Exercise, 'restSec'>, defaultSec?: number): number {
  return e.restSec ?? defaultSec ?? DEFAULT_REST
}

/** Seconds left on a rest that ends at `endsAt` (ms), never below 0. */
export const restLeft = (endsAt: number, now = Date.now()) => Math.max(0, Math.ceil((endsAt - now) / 1000))

export const fmtClock = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`

/** Short words for what changed on an exercise, for the undo pill: "Bench 60 → 62.5 kg", "Bench 3 → 4 sets". */
export function describeChange(a: Exercise, b: Exercise): string {
  const u = b.unit
  if (a.name !== b.name) return `${a.name} → ${b.name}`
  const parts: string[] = []
  if (a.weight !== b.weight) parts.push(`${fmtWeight(a.weight)} → ${fmtWeight(b.weight)} ${u}`)
  if (a.sets !== b.sets) parts.push(`${a.sets} → ${b.sets} sets`)
  if (a.reps !== b.reps) parts.push(`${a.reps || 'fail'} → ${b.reps || 'fail'} reps`)
  if (parts.length) return `${b.name} ${parts.join(', ')}`
  if (a.restSec !== b.restSec) return `${b.name} rest time`
  return `Edited ${b.name}`
}
