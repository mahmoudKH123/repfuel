import type { Food, Macros, Unit } from '../db/types'
import { scaleFood } from './macros'
import { labelGrams, type MealItem } from './meal'

export const FIT_KEYS = ['protein', 'carbs', 'fat'] as const
export type FitKey = (typeof FIT_KEYS)[number]

/** Grams of each macro to aim for. null = no limit (that macro is ignored when matching). */
export type FitTarget = Record<FitKey, number | null>

export interface FitScore {
  /** 0..1: how much of the target this fills, with going over counted against it. */
  score: number
  /** Macros that go over the target (within the allowed margin), and by how many grams. */
  over: { key: FitKey; by: number }[]
}

export interface FoodFit extends FitScore {
  food: Food
  /** Portion that fits best, in the food's own unit. */
  amount: number
  macros: Macros
}

const KCAL: Record<FitKey, number> = { protein: 4, carbs: 4, fat: 9 }

/** How far over a macro may go and still be shown (marked as over): 10% or 3 g, whichever is more. */
export const overAllowance = (target: number) => Math.max(3, target * 0.1)

/** True when at least one macro has a number to aim for. */
export const hasTarget = (t: FitTarget) => FIT_KEYS.some((k) => t[k] !== null)

/** Calories of the macros that have a number (4/4/9). */
export const targetKcal = (t: FitTarget) => FIT_KEYS.reduce((s, k) => s + (t[k] ?? 0) * KCAL[k], 0)

/**
 * Scores some macros against the target, or null when a macro goes over by more than the allowed margin.
 * Under a target costs its calories, over costs double, and calories from macros with no limit cost a little
 * (so "8 g protein" prefers lean chicken over a pizza slice that also has 8 g).
 */
export function scoreFit(m: Macros, t: FitTarget): FitScore | null {
  let aim = 0, miss = 0, free = 0
  const over: FitScore['over'] = []
  for (const k of FIT_KEYS) {
    const goal = t[k]
    if (goal === null) { free += m[k] * KCAL[k]; continue }
    aim += goal * KCAL[k]
    const d = m[k] - goal
    if (d > overAllowance(goal)) return null
    if (d > 0.5) over.push({ key: k, by: Math.round(d) })
    miss += d > 0 ? d * KCAL[k] * 2 : -d * KCAL[k]
  }
  if (!hasTarget(t)) return null
  // A tiny target (e.g. "2 g fat") still needs a fair scale to judge against.
  const scale = Math.max(aim, 40)
  return { score: Math.max(0, Math.min(1, 1 - (miss + free * 0.2) / scale)), over }
}

/** Sensible portions to try for a unit: from a small portion to a big one. */
export function portions(unit: Unit): number[] {
  const out: number[] = []
  const run = (from: number, to: number, step: number) => { for (let a = from; a <= to + 1e-9; a += step) out.push(Math.round(a * 100) / 100) }
  if (unit === 'serving') run(0.5, 4, 0.5)
  else if (unit === 'spray') run(1, 10, 1)
  else if (unit === 'ml') { run(25, 300, 25); run(350, 750, 50) }
  else { run(10, 50, 5); run(60, 300, 10); run(325, 500, 25) }
  return out
}

/**
 * Biggest portion worth suggesting: a restaurant meal or combo at most twice, other foods up to 4 servings,
 * and by weight about 3 normal servings (at least 100 g/ml), never more than 500.
 */
export function maxPortion(food: Food): number {
  if (food.unit === 'serving') return food.category === 'restaurant' || food.category === 'combo' ? 2 : 4
  if (food.unit === 'spray') return 10
  const serving = labelGrams(food).gramsPerServing ?? food.baseAmount
  return Math.min(food.unit === 'ml' ? 750 : 500, Math.max(100, serving * 3))
}

/** The portion of one food that fits the target best, or null if no sensible portion fits. */
export function fitFood(food: Food, t: FitTarget): FoodFit | null {
  if (!(food.baseAmount > 0)) return null
  let best: FoodFit | null = null
  const top = maxPortion(food)
  for (const amount of portions(food.unit)) {
    if (amount > top) break
    const macros = scaleFood(food, amount)
    const s = scoreFit(macros, t)
    // Ties keep the smaller portion (tried first).
    if (s && (!best || s.score > best.score + 1e-6)) best = { food, amount, macros, ...s }
  }
  return best
}

/** Saved foods that fit the target, best first. Weak matches (under `min`) are left out. */
export function fitFoods(foods: Food[], t: FitTarget, min = 0.3, limit = 30): FoodFit[] {
  if (!hasTarget(t)) return []
  const out: FoodFit[] = []
  for (const f of foods) {
    const fit = fitFood(f, t)
    if (fit && fit.score >= min) out.push(fit)
  }
  return out.sort((a, b) => b.score - a.score || a.over.length - b.over.length || a.macros.kcal - b.macros.kcal).slice(0, limit)
}

/** What's left today as whole grams (never below 0, rounded as on Home), to start the finder from. */
export function leftTarget(left: Macros): FitTarget {
  const g = (n: number) => Math.max(0, Math.round(n))
  return { protein: g(left.protein), carbs: g(left.carbs), fat: g(left.fat) }
}

/** The finder's state, kept by the Add page so it survives opening a result and coming back. */
export interface FitState {
  /** What you typed per macro ('' = no limit). */
  values: Record<FitKey, string>
  /** What was left today when the finder opened, for Reset. */
  left: FitTarget
  tab: 'mine' | 'ai'
  craving: string
  busy: boolean
  error: string
  /** The AI's last ideas, and the numbers and craving they were asked for. */
  ideas?: { items: MealItem[]; asked: string }
}

export const fitStart = (left: FitTarget, prev?: FitState): FitState => ({
  values: toValues(left), left, tab: prev?.tab ?? 'mine', craving: prev?.craving ?? '', busy: prev?.busy ?? false, error: '',
  ideas: prev?.ideas,
})

export const toValues = (t: FitTarget) => Object.fromEntries(FIT_KEYS.map((k) => [k, t[k] === null ? '' : String(t[k])])) as Record<FitKey, string>

export function readTarget(v: Record<FitKey, string>): FitTarget {
  const n = (s: string) => {
    if (s.trim() === '') return null
    const x = Number(s)
    return Number.isFinite(x) && x >= 0 ? Math.min(x, 2000) : null
  }
  return { protein: n(v.protein), carbs: n(v.carbs), fat: n(v.fat) }
}

