import { describe, expect, it } from 'vitest'
import { dietDay, isCheatDay, reportDue, reportScores, type ReportDay } from './report'

const T = { kcal: 2000, protein: 150, carbs: 200, fat: 60 }
const Z = { kcal: 0, protein: 0, carbs: 0, fat: 0 }
const dates = ['2026-12-05', '2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11']
const week = (f: (date: string, i: number) => Partial<ReportDay>): ReportDay[] =>
  dates.map((date, i) => ({ date, training: false, eaten: Z, target: T, waterMl: 0, workout: 0, ...f(date, i) }))

describe('report scores', () => {
  it('diet day: exact = 1, 10% off on everything = 0.9, way over never below 0', () => {
    expect(dietDay(T, T)).toBe(1)
    expect(dietDay({ kcal: 2200, protein: 135, carbs: 220, fat: 54 }, T)).toBeCloseTo(0.9)
    expect(dietDay({ kcal: 9000, protein: 900, carbs: 900, fat: 900 }, T)).toBe(0)
  })

  it('only days so far count; today only once something is logged', () => {
    const days = week((_, i) => ({ eaten: i < 2 ? T : Z, waterMl: i < 2 ? 3000 : 0 }))
    const s = reportScores(days, dates[2], 3000, [], [])
    expect(s.diet).toBe(100) // Sat + Sun on target, Mon (today) nothing yet
    expect(s.water).toBe(100) // Mon not counted until water is added
  })

  it('Friday is the cheat day: left out of Diet, report due Thursday', () => {
    const days = week((_, i) => ({ eaten: i === 6 ? { kcal: 4000, protein: 100, carbs: 500, fat: 150 } : T }))
    expect(reportScores(days, dates[6], 3000, [], []).diet).toBe(100)
    expect(isCheatDay(dates[6])).toBe(true)
    expect(isCheatDay(dates[5])).toBe(false)
    expect(reportDue(dates[0])).toBe(dates[5])
    expect(reportDue(dates[6])).toBe(dates[5])
  })

  it('a day with no food logged is skipped, not scored 0', () => {
    const days = week((_, i) => ({ eaten: i === 0 ? T : Z }))
    expect(reportScores(days, dates[6], 3000, [], []).diet).toBe(100)
  })

  it('water is capped per day, so one big day cannot cover a dry one', () => {
    const days = week((_, i) => ({ waterMl: i === 0 ? 9000 : 0 }))
    expect(reportScores(days, dates[2], 3000, [], []).water).toBe(50) // Sat 100% + Sun 0%
  })

  it('workout = share of training days done, today counted once started', () => {
    const days = week((_, i) => ({ training: i < 4, workout: i === 0 ? 1 : i === 1 ? 0.5 : 0 }))
    expect(reportScores(days, dates[2], 3000, [], []).workout).toBe(75) // Sat 1 + Sun 0.5 of 2; Mon today not started
    expect(reportScores(days, dates[6], 3000, [], []).workout).toBe(38) // 1.5 of 4
    expect(reportScores(week(() => ({})), dates[6], 3000, [], []).workout).toBeNull()
  })

  it('sleep is nights ticked out of days so far; ticks outside the week or in the future are ignored', () => {
    const s = reportScores(week(() => ({})), dates[3], 3000, [dates[0], dates[1], dates[5], '2026-11-30'], [])
    expect(s.sleep).toBe(50)
  })

  it('cardio is out of 5 a week, or out of the days so far early on, capped at 100', () => {
    const all = week(() => ({}))
    expect(reportScores(all, dates[0], 3000, [], [dates[0]]).cardio).toBe(100)
    expect(reportScores(all, dates[6], 3000, [], dates.slice(0, 3)).cardio).toBe(60)
    expect(reportScores(all, dates[6], 3000, [], dates).cardio).toBe(100)
  })
})
