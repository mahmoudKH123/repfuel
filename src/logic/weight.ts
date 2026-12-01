import type { WeightLog } from '../db/types'
import { weekStart } from './dates'

export interface WeekWeight {
  weekStart: string
  avgKg: number
  count: number
  /** Change vs the previous logged week; null for the oldest week. */
  vsPrev: number | null
}

/** Average weigh-ins per Sat→Fri week, newest first, each compared with the week before it. */
export function weeklyWeights(logs: WeightLog[]): WeekWeight[] {
  const groups = new Map<string, number[]>()
  for (const l of logs) {
    const k = weekStart(l.date)
    groups.set(k, [...(groups.get(k) ?? []), l.kg])
  }
  const weeks = [...groups.entries()]
    .map(([ws, kgs]) => ({ weekStart: ws, avgKg: Math.round((kgs.reduce((a, b) => a + b, 0) / kgs.length) * 10) / 10, count: kgs.length }))
    .sort((a, b) => (a.weekStart < b.weekStart ? 1 : -1))
  return weeks.map((w, i) => {
    const prev = weeks[i + 1]
    return { ...w, vsPrev: prev ? Math.round((w.avgKg - prev.avgKg) * 10) / 10 : null }
  })
}
