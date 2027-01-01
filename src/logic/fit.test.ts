import { describe, expect, it } from 'vitest'
import { SEED_FOODS } from '../db/seedFoods'
import type { Food } from '../db/types'
import { fitFood, fitFoods, leftTarget, maxPortion, overAllowance, portions, scoreFit, targetKcal } from './fit'

const foods: Food[] = SEED_FOODS.map((f, i) => ({ ...f, id: i + 1, estimate: !!f.estimate, archived: 0, createdAt: 0, updatedAt: 0 }))
const food = (key: string) => foods.find((f) => f.seedKey === key)!
const m = (protein: number, carbs: number, fat: number) => ({ kcal: protein * 4 + carbs * 4 + fat * 9, protein, carbs, fat })

describe('macro fit', () => {
  it('scores an exact match as 1 and a miss lower', () => {
    const t = { protein: 10, carbs: 50, fat: 2 }
    expect(scoreFit(m(10, 50, 2), t)!.score).toBe(1)
    expect(scoreFit(m(5, 50, 2), t)!.score).toBeLessThan(1)
    expect(scoreFit(m(10, 25, 2), t)!.score).toBeLessThan(scoreFit(m(5, 50, 2), t)!.score)
  })

  it('allows a little over, marks it, and rejects more', () => {
    const t = { protein: 10, carbs: 50, fat: 2 }
    expect(overAllowance(2)).toBe(3)
    expect(overAllowance(50)).toBe(5)
    expect(scoreFit(m(10, 50, 4), t)!.over).toEqual([{ key: 'fat', by: 2 }])
    expect(scoreFit(m(10, 50, 6), t)).toBeNull()
    expect(scoreFit(m(10, 56, 2), t)).toBeNull()
  })

  it('ignores macros with no limit, but prefers fewer extra calories', () => {
    const t = { protein: 8, carbs: null, fat: null }
    const lean = scoreFit(m(8, 0, 1), t)!
    const heavy = scoreFit(m(8, 40, 15), t)!
    expect(lean.score).toBeGreaterThan(heavy.score)
    expect(targetKcal(t)).toBe(32)
    expect(scoreFit(m(8, 0, 0), { protein: null, carbs: null, fat: null })).toBeNull()
  })

  it('scales a food to the portion that fits', () => {
    const whey = fitFood(food('apn-whey'), { protein: 27, carbs: null, fat: null })!
    expect(whey.amount).toBe(1)
    const chicken = fitFood(food('chicken-batch'), { protein: 30, carbs: 10, fat: 10 })!
    expect(chicken.amount).toBeGreaterThan(80)
    expect(chicken.amount).toBeLessThan(120)
    expect(chicken.macros.protein).toBeLessThanOrEqual(30 + overAllowance(30))
  })

  it('never shows a restaurant meal more than twice over', () => {
    const fit = fitFood(food('better-bbq-bowl'), { protein: 300, carbs: 400, fat: 100 })!
    expect(fit.amount).toBeLessThanOrEqual(2)
  })

  it('keeps portions sensible: about 3 servings by weight', () => {
    expect(maxPortion(food('chicken-batch'))).toBe(390)
    expect(maxPortion(food('apn-whey'))).toBe(4)
    for (const f of fitFoods(foods, { protein: 150, carbs: 315, fat: 60 })) expect(f.amount).toBeLessThanOrEqual(maxPortion(f.food))
  })

  it('ranks foods by fit, best first, and keeps every result within the margin', () => {
    const t = { protein: 10, carbs: 50, fat: 2 }
    const list = fitFoods(foods, t)
    expect(list.length).toBeGreaterThan(0)
    for (let i = 1; i < list.length; i++) expect(list[i - 1].score).toBeGreaterThanOrEqual(list[i].score)
    for (const f of list) {
      expect(f.macros.fat).toBeLessThanOrEqual(2 + overAllowance(2))
      expect(f.macros.carbs).toBeLessThanOrEqual(50 + overAllowance(50))
    }
  })

  it('returns nothing when no macro has a number', () => {
    expect(fitFoods(foods, { protein: null, carbs: null, fat: null })).toEqual([])
  })

  it('starts from what is left, in whole grams as on Home, never below 0', () => {
    expect(leftTarget({ kcal: 300, protein: 10.7, carbs: 49.2, fat: -3 })).toEqual({ protein: 11, carbs: 49, fat: 0 })
  })

  it('tries sensible portions for each unit', () => {
    expect(portions('serving')).toEqual([0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4])
    expect(portions('g')[0]).toBe(10)
    expect(portions('g').at(-1)).toBe(500)
    expect(portions('ml').at(-1)).toBe(750)
  })
})
