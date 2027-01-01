import type { TrainSession, WeekPlan } from '../db/types'
import { addDays, fromKey, weekStart } from './dates'

/** Saturday-to-Friday training week (same week as the diet report). */
export const DEFAULT_WEEK = ['arms', 'rest', 'push', 'pull', 'legs', 'rest', 'chestback']
export const WORKOUT_ORDER = ['arms', 'push', 'pull', 'legs', 'chestback']
export const WEEKDAYS = ['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri']
export const FULL_DAY = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']

/** If the week can't fit everything, Legs is the one offered for skipping (user's rule). */
const DROP_ORDER = ['legs', 'arms', 'chestback', 'pull', 'push']

/** How much two workouts hit the same muscles (higher = worse back to back). */
const OVERLAP: Record<string, number> = {
  'push|chestback': 2, // chest
  'push|arms': 2, // shoulders, triceps
  'pull|chestback': 2, // back
  'pull|arms': 2, // biceps, rear delts
  'chestback|arms': 1, // forearms
  'push|pull': 1, // forearms
}
const overlap = (a: string, b: string) => OVERLAP[`${a}|${b}`] ?? OVERLAP[`${b}|${a}`] ?? 0
const isWorkout = (d: string) => d !== 'rest'

/** First day (Saturday) of the training week that holds this date. */
export const weekOf = weekStart
export const dayIndex = (week: string, date: string) => Math.round((fromKey(date).getTime() - fromKey(week).getTime()) / 86_400_000)

export function newWeek(week: string, startedOn: string, base: string[] = DEFAULT_WEEK): WeekPlan {
  const start = Math.max(0, dayIndex(week, startedOn))
  return {
    week, startedOn, days: [...base],
    owed: base.filter((d, i) => isWorkout(d) && i >= start),
    dropped: [], blocked: [], missed: [],
  }
}

/** Lower is better: muscle overlap on back-to-back days, long streaks, moving things far, breaking the usual order. */
function score(days: string[], original: string[]): number {
  let s = 0
  let streak = 0
  for (let i = 0; i < 7; i++) {
    if (isWorkout(days[i])) {
      streak++
      if (streak > 3) s += 15
      if (i > 0 && isWorkout(days[i - 1])) s += overlap(days[i - 1], days[i]) * 10
    } else streak = 0
  }
  const seq = days.filter(isWorkout)
  for (let a = 0; a < seq.length; a++) for (let b = a + 1; b < seq.length; b++) {
    if (WORKOUT_ORDER.indexOf(seq[a]) > WORKOUT_ORDER.indexOf(seq[b])) s += 1
  }
  days.forEach((d, i) => {
    if (!isWorkout(d)) return
    const was = original.indexOf(d)
    if (was >= 0) s += Math.abs(was - i) * 0.5
  })
  return s
}

function permutations<T>(xs: T[]): T[][] {
  if (xs.length <= 1) return [xs]
  return xs.flatMap((x, i) => permutations([...xs.slice(0, i), ...xs.slice(i + 1)]).map((p) => [x, ...p]))
}
function combinations(xs: number[], k: number): number[][] {
  if (k === 0) return [[]]
  if (xs.length < k) return []
  const [h, ...t] = xs
  return [...combinations(t, k - 1).map((c) => [h, ...c]), ...combinations(t, k)]
}

export interface Reshuffle {
  days: string[]
  /** Workouts that don't fit before the week ends on Friday; must be confirmed before applying. */
  drop: string[]
  /** What moved, for the toast, e.g. [{ id: 'pull', to: 3 }]. */
  moved: { id: string; to: number }[]
}

/**
 * Fits every workout still owed this week into the open days from `from` (today, or tomorrow if today is trained)
 * to Friday, never touching next week. Days before `from` keep what was trained there (or rest).
 */
export function reshuffle(plan: WeekPlan, from: number, trained: Map<number, string>): Reshuffle {
  // Only what was trained since this week's plan started counts (a switch-over week can hold an older week's days).
  const start = Math.max(0, dayIndex(plan.week, plan.startedOn))
  const done = new Set([...trained].filter(([i]) => i >= start).map(([, w]) => w))
  // Past days keep their label (shown faded / crossed out); for scoring, only what was trained counts.
  const past = plan.days.map((d, i) => (i < from ? (trained.get(i) ?? d) : null))
  const pastForScore = plan.days.map((_, i) => (i < from ? (trained.get(i) ?? 'rest') : 'rest'))
  const remaining = plan.owed.filter((w) => !done.has(w) && !plan.dropped.includes(w))
  const open: number[] = []
  for (let i = from; i < 7; i++) if (!plan.blocked.includes(i)) open.push(i)

  const drop: string[] = []
  const keep = [...remaining]
  for (const w of DROP_ORDER) {
    if (keep.length <= open.length) break
    const at = keep.indexOf(w)
    if (at >= 0) { keep.splice(at, 1); drop.push(w) }
  }

  let bestSlots: number[] = []
  let bestOrder: string[] = []
  let bestScore = Infinity
  for (const slots of combinations(open, keep.length)) {
    for (const order of permutations(keep)) {
      const trial = [...pastForScore]
      slots.forEach((slot, k) => { trial[slot] = order[k] })
      const sc = score(trial, plan.days)
      if (sc < bestScore) { bestScore = sc; bestSlots = slots; bestOrder = order }
    }
  }
  const days = past.map((d) => d ?? 'rest')
  bestSlots.forEach((slot, k) => { days[slot] = bestOrder[k] })
  const moved = days.flatMap((d, i) => (isWorkout(d) && plan.days[i] !== d && i >= from ? [{ id: d, to: i }] : []))
  return { days, drop, moved }
}

/** Every workout started in a session: the one it's on, then any you switched away from. */
export const partsOf = (s: TrainSession): Omit<TrainSession, 'date' | 'other'>[] => [s, ...(s.other ?? [])]

/** A day's session turned to one workout. Sets already in for another workout that day move to `other`, never away. */
export function turnTo(s: TrainSession | undefined, date: string, dayId: string): TrainSession {
  if (!s) return { date, dayId, done: [] }
  if (s.dayId === dayId) return s
  const { date: _date, other = [], ...now } = s
  const started = now.done.length > 0 || Object.keys(now.sets ?? {}).length > 0
  const kept = [...other.filter((o) => o.dayId !== dayId), ...(started ? [now] : [])]
  return { date, ...(other.find((o) => o.dayId === dayId) ?? { dayId, done: [] }), ...(kept.length ? { other: kept } : {}) }
}

/** The week's finished workouts, out of how many it was planned to have. One that was missed and moved counts once, a skipped one still counts. */
export function weekCount(plan: WeekPlan | undefined, sessions: TrainSession[], base: string[] = DEFAULT_WEEK): { done: number; total: number } {
  const done = sessions.flatMap(partsOf).filter((s) => s.finishedAt).length
  if (!plan) return { done, total: Math.max(done, base.filter(isWorkout).length) }
  const start = Math.max(0, dayIndex(plan.week, plan.startedOn))
  const now = plan.days.filter((d, i) => isWorkout(d) && i >= start && !plan.missed.includes(i)).length
  return { done, total: Math.max(done, plan.owed.length, now) }
}

/** Days of a week where something was ticked, and what was trained there. */
export function trainedDays(sessions: TrainSession[], week: string, today: string): Map<number, string> {
  const m = new Map<number, string>()
  for (const s of sessions) if (s.done.length > 0 && s.date <= today) m.set(dayIndex(week, s.date), s.dayId)
  return m
}

/** Training days before today (since the plan started) where nothing was ticked. */
export function missedDays(plan: WeekPlan, todayIdx: number, trained: Map<number, string>): number[] {
  const start = Math.max(0, dayIndex(plan.week, plan.startedOn))
  const out: number[] = []
  for (let i = start; i < Math.min(todayIdx, 7); i++) {
    if (isWorkout(plan.days[i]) && !trained.has(i) && !plan.missed.includes(i)) out.push(i)
  }
  return out
}

/** Where a workout sits from day `from` on (past days can still carry its old label). */
export const findFrom = (days: string[], id: string, from: number) => days.findIndex((d, i) => i >= from && d === id)

/** First day that can still change: today, or tomorrow once you've trained. All of a week that hasn't started. */
export const openFrom = (todayIdx: number, trained: Map<number, string>) => Math.max(0, trained.has(todayIdx) ? todayIdx + 1 : todayIdx)

/** Training days that passed with nothing ticked are marked as missed, unless you chose to sort the week out yourself. */
const withMissed = (plan: WeekPlan, todayIdx: number, trained: Map<number, string>): WeekPlan =>
  plan.declined ? plan : { ...plan, missed: [...plan.missed, ...missedDays(plan, todayIdx, trained)] }

/** Rest on a day = can't train: everything still owed is re-fitted into the open days. */
export function restOn(plan: WeekPlan, i: number, todayIdx: number, trained: Map<number, string>): { plan: WeekPlan; r: Reshuffle } {
  const next = { ...withMissed(plan, todayIdx, trained), blocked: [...new Set([...plan.blocked, i])], declined: false }
  return { plan: next, r: reshuffle(next, openFrom(todayIdx, trained), trained) }
}

/** Put a workout on a day; if it's already on another day (from `from` on) the two swap. */
export function putOn(plan: WeekPlan, i: number, id: string, from: number): WeekPlan {
  const days = [...plan.days]
  const j = findFrom(days, id, from)
  if (j >= 0 && j !== i) days[j] = days[i]
  days[i] = id
  return {
    ...plan, days, blocked: plan.blocked.filter((b) => b !== i),
    owed: plan.owed.includes(id) ? plan.owed : [...plan.owed, id], dropped: plan.dropped.filter((x) => x !== id),
  }
}

/**
 * A rest day becomes a training day: `pick`, or else the next workout of the week comes forward to it.
 * Missed workouts are fitted in first, so the check for missed ones (fitMissed) doesn't move the day again.
 * Null when no workout is left after that day: you have to pick one.
 */
export function trainOn(plan: WeekPlan, i: number, todayIdx: number, trained: Map<number, string>, pick?: string): WeekPlan | null {
  const from = openFrom(todayIdx, trained)
  let p = withMissed(plan, todayIdx, trained)
  if (p.missed.length > plan.missed.length) {
    const r = reshuffle(p, from, trained)
    p = r.drop.length ? plan : { ...p, days: r.days } // too many for the days left: the app asks which to skip
  }
  if (pick) return putOn(p, i, pick, from)
  if (isWorkout(p.days[i])) return p
  const next = p.days.slice(i + 1).find(isWorkout)
  return next ? putOn(p, i, next, i + 1) : null
}

/** JS weekday numbers (0 = Sunday) of the rest days in a Sat..Fri week. */
export const restWeekdays = (days: string[]) => days.flatMap((d, i) => (d === 'rest' ? [(i + 6) % 7] : []))

/** A normal week saved in the old Mon..Sun order, put into Sat..Fri order (each weekday keeps its workout). */
export const monToSat = (days: string[]) => [days[5], days[6], ...days.slice(0, 5)]

/**
 * Turns weeks saved Mon..Sun into Sat..Fri weeks. Each Sat week takes Sat/Sun from the Mon week before it and Mon..Fri
 * from its own Mon week (or the normal week if that one was never opened), so every date keeps the workout it had.
 * The week counts from Monday: Sat/Sun belonged to the old week, so what's owed, missed and skipped comes from Mon..Fri.
 */
export function toSatWeeks(old: WeekPlan[], base: string[], today: string): WeekPlan[] {
  const byMon = new Map(old.map((w) => [w.week, w]))
  const sats = [...new Set(old.flatMap((w) => [addDays(w.week, -2), addDays(w.week, 5)]))].sort()
  return sats.map((sat) => {
    const prev = byMon.get(addDays(sat, -5))
    const cur = byMon.get(addDays(sat, 2))
    const days = [prev?.days[5] ?? base[0], prev?.days[6] ?? base[1], ...(cur ? cur.days.slice(0, 5) : base.slice(2))]
    const mon = addDays(sat, 2)
    const startedOn = cur ? (cur.startedOn > mon ? cur.startedOn : mon) : (today > mon ? today : mon)
    const start = dayIndex(sat, startedOn)
    const shift = (xs: number[] = []) => xs.filter((i) => i < 5).map((i) => i + 2).filter((i) => i >= start)
    const owed = [...new Set(days.filter((d, i) => isWorkout(d) && i >= start))]
    return {
      week: sat, startedOn, days, owed,
      dropped: cur?.dropped ?? [], blocked: shift(cur?.blocked), missed: shift(cur?.missed),
      ...(cur?.declined ? { declined: true } : {}),
    }
  })
}
