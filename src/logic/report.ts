import type { Macros } from '../db/types'
import { weekDays } from './dates'

/** One day of the week as the report scores it. */
export interface ReportDay {
  date: string
  training: boolean
  eaten: Macros
  target: Macros
  waterMl: number
  /** Share of that day's workout done (0..1); 0 when nothing was trained. */
  workout: number
}

export interface ReportScores {
  diet: number | null
  sleep: number | null
  water: number | null
  workout: number | null
  cardio: number | null
}

/** Day 6 of the Sat-Fri week (Thursday): the report goes to the coach that morning. Index into weekDays(). */
export const REPORT_DAY = 5
/** Day 7 (Friday) is the cheat meal day, so it's left out of the Diet score. Index into weekDays(). */
export const CHEAT_DAY = 6

export const reportDue = (date: string) => weekDays(date)[REPORT_DAY]
export const isCheatDay = (date: string) => weekDays(date)[CHEAT_DAY] === date

/** Cardio goal: 10 minutes on the stair master, 5 days a week. */
export const CARDIO_DAYS = 5

const pct = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 100)
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null)

/** How close a day's calories and macros came to target: 1 = exactly on, 0 = off by 100% or more (averaged over kcal, P, C, F). */
export function dietDay(eaten: Macros, target: Macros): number {
  const parts = (['kcal', 'protein', 'carbs', 'fat'] as const).filter((k) => target[k] > 0)
  return mean(parts.map((k) => Math.max(0, 1 - Math.abs(eaten[k] - target[k]) / target[k]))) ?? 0
}

/**
 * The week's scores so far, 0..100 (null = nothing to score yet). Days after today don't count, and today counts
 * only once something is in for it, so the numbers are fair mid-week and final on Friday night.
 * - Diet: closeness to target on days with food logged, except the cheat day (Friday).
 * - Sleep: nights ticked out of days so far.
 * - Water: each day's water against the goal (capped at 100%).
 * - Workout: share of each training day's workout done; workouts done on rest days count too.
 * - Cardio: sessions ticked out of 5 a week (or out of the days so far, early in the week).
 */
export function reportScores(days: ReportDay[], today: string, waterGoalMl: number, sleep: string[], cardio: string[]): ReportScores {
  const past = days.filter((d) => d.date < today)
  const now = days.find((d) => d.date === today)
  const sofar = days.filter((d) => d.date <= today).length

  const logged = days.filter((d) => d.date <= today && d.eaten.kcal > 0 && !isCheatDay(d.date))
  const diet = mean(logged.map((d) => dietDay(d.eaten, d.target)))

  const waterDays = [...past, ...(now && now.waterMl > 0 ? [now] : [])]
  const water = waterGoalMl > 0 ? mean(waterDays.map((d) => Math.min(1, d.waterMl / waterGoalMl))) : null

  const trainDays = days.filter((d) => d.training && (d.date < today || (d.date === today && d.workout > 0))).length
  const done = days.filter((d) => d.date <= today).reduce((a, d) => a + d.workout, 0)
  const workout = trainDays ? done / trainDays : done > 0 ? 1 : null

  const inWeek = (list: string[]) => list.filter((x) => x <= today && days.some((d) => d.date === x)).length
  return {
    diet: diet === null ? null : pct(diet),
    sleep: sofar ? pct(inWeek(sleep) / sofar) : null,
    water: water === null ? null : pct(water),
    workout: workout === null ? null : pct(workout),
    cardio: sofar ? pct(inWeek(cardio) / Math.min(CARDIO_DAYS, sofar)) : null,
  }
}
