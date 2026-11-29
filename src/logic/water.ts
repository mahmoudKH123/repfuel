import { DEFAULT_WATER_GOAL } from '../db/defaults'
import type { Activity, Gender, Settings } from '../db/types'

/** Extra water a day for how active you are, on top of the weight-based amount (roughly sweat lost training). */
export const ACTIVITY: { id: Activity; label: string; ml: number }[] = [
  { id: 'light', label: 'Light', ml: 0 },
  { id: 'moderate', label: 'Moderate', ml: 300 },
  { id: 'active', label: 'Active', ml: 500 },
  { id: 'very', label: 'Very active', ml: 800 },
]

/** Lowest suggestion by gender: EFSA's daily totals (2.5 L men, 2.0 L women) minus the ~20% that comes from food. */
const FLOOR: Record<Gender, number> = { male: 2000, female: 1600 }

/** Suggested drinking water a day, in ml: 35 ml per kg plus the activity extra, never below the gender floor,
 *  rounded to 0.1 L. The same every day (training and rest). Null until weight, gender and activity are all known. */
export function suggestedWaterMl(kg: number | undefined, gender: Gender | undefined, activity: Activity | undefined): number | null {
  if (!kg || kg <= 0 || !gender || !activity) return null
  const extra = ACTIVITY.find((a) => a.id === activity)?.ml ?? 0
  const ml = Math.max(FLOOR[gender], kg * 35 + extra)
  return Math.round(ml / 100) * 100
}

/** The day's water goal: the suggestion while water is on auto (and one can be made), else what you set (4 L if never). */
export function waterGoalMl(s: Settings, latestKg: number | undefined): number {
  if (s.waterAuto) {
    const auto = suggestedWaterMl(latestKg ?? s.referenceWeightKg, s.gender, s.activity)
    if (auto) return auto
  }
  return s.waterGoalMl ?? DEFAULT_WATER_GOAL
}
