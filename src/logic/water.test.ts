import { describe, expect, it } from 'vitest'
import { suggestedWaterMl, waterGoalMl } from './water'
import { DEFAULT_SETTINGS } from '../db/defaults'

describe('water', () => {
  it('suggests 35 ml per kg plus the activity extra, rounded to 0.1 L', () => {
    expect(suggestedWaterMl(74.5, 'male', 'active')).toBe(3100)
    expect(suggestedWaterMl(74.5, 'male', 'light')).toBe(2600)
    expect(suggestedWaterMl(90, 'male', 'very')).toBe(4000)
  })

  it('never goes below the gender floor', () => {
    expect(suggestedWaterMl(45, 'female', 'light')).toBe(1600)
    expect(suggestedWaterMl(50, 'male', 'light')).toBe(2000)
  })

  it('needs weight, gender and activity', () => {
    expect(suggestedWaterMl(undefined, 'male', 'active')).toBeNull()
    expect(suggestedWaterMl(74.5, undefined, 'active')).toBeNull()
    expect(suggestedWaterMl(74.5, 'male', undefined)).toBeNull()
  })

  it('uses the suggestion only while on auto', () => {
    const s = { ...DEFAULT_SETTINGS, waterGoalMl: 10000, gender: 'male' as const, activity: 'active' as const }
    expect(waterGoalMl(s, 74.5)).toBe(10000)
    expect(waterGoalMl({ ...s, waterAuto: true }, 74.5)).toBe(3100)
    expect(waterGoalMl({ ...s, waterAuto: true }, 80)).toBe(3300)
    expect(waterGoalMl({ ...s, waterAuto: true, gender: undefined }, 80)).toBe(10000)
  })
})
