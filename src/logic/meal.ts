import type { Food, FoodCategory, Macros, Unit } from '../db/types'
import { defaultAmount, scaleFood, sum } from './macros'
import { STEP, availableUnits, convert, gramsFromLabel, toBase, type AmountUnit, type UnitInfo } from './units'

/** One item as the AI Worker returns it (meal mode). */
export interface AiMealItem extends Macros {
  name: string
  /** Id of the matching saved food, or 0. */
  matchId: number
  /** For matches: how much was eaten, in the saved food's unit. */
  amount: number
  /** For new items: total grams (ml for drinks) eaten. Macros are for this whole amount. */
  eatenGrams: number
  servingLabel: string
  gramsPerServing?: number
  liquid: boolean
  /** You wrote this item's amount in g/ml, so the row shows it that way too. */
  statedWeight?: boolean
  confidence: 'high' | 'medium' | 'low'
  note: string
  /** Site the numbers came from (web search), or empty when the AI estimated. */
  source?: string
  /** The exact page the numbers came from (only real search results are kept). */
  sourceUrl?: string
  /** What kind of source it was, for the source line under the result. */
  sourceType?: SourceType
  /** Words and photo disagree on how many: how many the photo shows (0 or missing = no conflict). */
  photoCount?: number
  /** Where it sits in the photo, in % from the left and top (0, 0 = not in the photo). */
  x?: number
  y?: number
  /** The ready picture that looks like it (logic/foodArt.ts), as a suggestion only. */
  pic?: string
}

export type SourceType = 'restaurant' | 'brand' | 'database' | 'label' | 'user' | 'estimate' | 'other'

export interface AiMeal {
  name: string
  items: AiMealItem[]
}

/** An item row on the meal screen. Macros in `base` are per `baseAmount` of `baseUnit`. */
export interface MealItem {
  key: string
  name: string
  /** Set when the item is one of your saved foods (your numbers are used, not the AI's). */
  food?: Food
  base: Macros
  baseAmount: number
  baseUnit: Unit
  servingLabel: string
  gramsPerServing?: number
  liquid: boolean
  unit: AmountUnit
  amount: number
  on: boolean
  save: boolean
  estimate: boolean
  confidence: 'high' | 'medium' | 'low'
  note: string
  /** Site the AI took the numbers from, when it found the item online. */
  source?: string
  sourceUrl?: string
  sourceType?: SourceType
  /** You wrote one count and the photo shows this many: asked before it can be added. */
  ask?: number
  /** Where it is in the photo, as a share of its width and height. */
  spot?: { u: number; v: number }
  /** A ready picture the AI thinks looks like it. Never used without your yes. */
  hint?: string
  /** The picture it gets (and keeps when saved): a ready one or a photo. */
  pic?: string
  photo?: string
}

/** Serving weight for saved foods: from the label ("1 scoop, 36g"), or the base amount for gram/ml foods. */
export function labelGrams(f: Food): { gramsPerServing?: number; liquid?: boolean } {
  const fromLabel = gramsFromLabel(f.servingLabel)
  if (f.unit === 'serving') return fromLabel ? { gramsPerServing: fromLabel.amount, liquid: fromLabel.liquid } : {}
  if (f.unit === 'g' || f.unit === 'ml') return { liquid: f.unit === 'ml', gramsPerServing: fromLabel && f.servingLabel && !/^\s*\d+\s*(g|ml)\s*$/i.test(f.servingLabel) ? fromLabel.amount : undefined }
  return {}
}

/**
 * How a saved food is counted in the list. A food kept per 100 g whose serving weight is known ("1 loaf, 90g") goes by the
 * serving, so the calories next to it are for what its label says. `size` = one of `unit` in the food's own unit.
 */
export function portionOf(f: Food): { unit: AmountUnit; size: number; start: number; step: number } {
  const gps = f.unit === 'g' || f.unit === 'ml' ? labelGrams(f).gramsPerServing : undefined
  if (gps) return { unit: 'serving', size: gps, start: gps, step: gps * STEP.serving }
  return { unit: f.unit, size: 1, start: defaultAmount(f), step: STEP[f.unit] }
}

/** After a fix: a food still on the list keeps the picture you gave it, its place in the photo and whether you save it. */
export function keepChoices(next: MealItem[], before: MealItem[]): MealItem[] {
  const was = new Map(before.map((i) => [i.name.toLowerCase(), i]))
  return next.map((i) => {
    const old = was.get(i.name.toLowerCase())
    return old && !old.food && !i.food ? { ...i, pic: old.pic, photo: old.photo, hint: old.hint, spot: i.spot ?? old.spot, save: old.save } : i
  })
}

const r1 = (n: number) => Math.round(n * 10) / 10

/** Your saved foods as short lines for the AI, so it can match items and reuse your numbers. */
export function foodsContext(foods: Food[], maxChars = 15_000): string {
  const lines: string[] = []
  let size = 0
  for (const f of foods) {
    if (!f.id || f.archived) continue
    const per = f.unit === 'serving' || f.unit === 'spray'
      ? `per ${f.baseAmount} ${f.unit}${f.servingLabel ? ` (${f.servingLabel})` : ''}`
      : `per ${f.baseAmount} ${f.unit}`
    const line = `#${f.id} | ${f.name} | ${per} | ${r1(f.kcal)} kcal, P ${r1(f.protein)} C ${r1(f.carbs)} F ${r1(f.fat)}`
    if (size + line.length + 1 > maxChars) break
    lines.push(line)
    size += line.length + 1
  }
  return lines.join('\n')
}

/** What the photo adds to an item: where it is, and a different count than you wrote (only for things counted in pieces). */
function inPhoto(i: AiMealItem, pieces: number): Pick<MealItem, 'ask' | 'spot' | 'hint'> {
  const x = i.x ?? 0, y = i.y ?? 0
  return {
    ask: pieces && i.photoCount && i.photoCount > 0 && Number.isInteger(i.photoCount) && i.photoCount !== pieces ? i.photoCount : undefined,
    spot: x > 0 && y > 0 && x < 100 && y < 100 ? { u: x / 100, v: y / 100 } : undefined,
    hint: i.pic || undefined,
  }
}

const COUNT = String.raw`(?:\d+(?:\.\d+)?|1\/[234]|3\/4|[½¼¾])`
const PIECES = String.raw`(?:${COUNT}|half|one|two|three)\s+(?:an?\s+)?(?:large|medium|small|whole|loaf|loaves|pieces?|pcs|eggs?|slices?|cups?|plates?|bowls?|sandwich(?:es)?|servings?|portions?|cans?|box(?:es)?|glass(?:es)?|scoops?|spoons?|tbsp|tsp|bars?|packs?|dates?)\b`
/** "(3 large)", "(about 250 g)" or ", 1 loaf" at the end of a name. */
const AMOUNT_IN_NAME = new RegExp(String.raw`\s*\((?:(?:about|approx\.?|around|~|≈)\s*\d|${PIECES})[^()]*\)|\s*,\s*${PIECES}[^,()]*?(?=\s*(?:$|\())`, 'gi')
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/**
 * A food's name without the amount the AI sometimes writes in it: "Fried eggs (3 large)" is wrong as soon as the count
 * changes, and would be saved like that. What says which food it is stays: "(Egypt)", "(3% fat)", "(400 ml)".
 */
export function plainName(name: string, count = 0): string {
  const s = name.replace(AMOUNT_IN_NAME, '').replace(new RegExp(`^(${COUNT})\\s+`), (all, n) => (Number(n) === count ? '' : all)).trim()
  return s ? capital(s) : name
}

/** A meal's name without counts, for when an amount is no longer the one in it: "3 fried eggs and bread" -> "Fried eggs and bread". */
export const plainMeal = (name: string): string =>
  capital(name.replace(new RegExp(String.raw`(^|,\s*|[+&]\s*|\b(?:and|with)\s+)${COUNT}\s+(?=[a-z])`, 'g'), '$1'))

/** Turns the AI reply into item rows. Matched items use the saved food's own numbers. */
export function buildItems(meal: AiMeal, foods: Food[]): MealItem[] {
  const byId = new Map(foods.filter((f) => f.id && !f.archived).map((f) => [f.id!, f]))
  return meal.items.map((i, n) => {
    const food = i.matchId ? byId.get(i.matchId) : undefined
    if (food) {
      const g = labelGrams(food)
      const liquid = !!g.liquid || food.unit === 'ml'
      // Gram/ml foods take the AI's total weight (its "amount" is sometimes in portions, e.g. 1.3 of "per 160 g").
      const byWeight = food.unit === 'g' || food.unit === 'ml'
      const amount = byWeight && i.eatenGrams > 0 ? i.eatenGrams : i.amount > 0 ? i.amount : defaultAmount(food)
      // Written in grams ("40g whey") on a per-scoop food: show grams when the scoop weight is known.
      const asWeight = i.statedWeight && food.unit === 'serving' && g.gramsPerServing
      return {
        key: `${n}-${food.id}`, name: food.name, food,
        base: { kcal: food.kcal, protein: food.protein, carbs: food.carbs, fat: food.fat },
        baseAmount: food.baseAmount, baseUnit: food.unit,
        servingLabel: food.servingLabel ?? `${food.baseAmount} ${food.unit}`,
        gramsPerServing: g.gramsPerServing, liquid,
        unit: asWeight ? (liquid ? 'ml' : 'g') : food.unit, amount: asWeight ? (i.eatenGrams > 0 ? i.eatenGrams : Math.round(amount * g.gramsPerServing!)) : amount,
        on: true, save: false, estimate: food.estimate, confidence: i.confidence, note: '', pic: food.pic, photo: food.photo, ...inPhoto(i, asWeight ? 0 : food.unit === 'serving' ? amount : 0),
      }
    }
    const base = { kcal: i.kcal, protein: i.protein, carbs: i.carbs, fat: i.fat }
    const source = i.source?.trim() || undefined
    // Found online = real numbers, not an estimate.
    const common = { key: `${n}-ai`, name: plainName(i.name, i.gramsPerServing && i.gramsPerServing > 0 ? Math.round((i.eatenGrams / i.gramsPerServing) * 4) / 4 : 0), base, servingLabel: i.servingLabel || '1 serving', liquid: i.liquid, on: true, save: true, estimate: !source, confidence: i.confidence, note: i.note, source, sourceUrl: i.sourceUrl || undefined, sourceType: i.sourceType || undefined }
    // No weight: the numbers are taken as one serving.
    if (!(i.eatenGrams > 0)) return { ...common, ...inPhoto(i, 0), baseAmount: 1, baseUnit: 'serving' as Unit, unit: 'serving' as AmountUnit, amount: 1 }
    const w: 'g' | 'ml' = i.liquid ? 'ml' : 'g'
    const gps = i.gramsPerServing && i.gramsPerServing > 0 ? i.gramsPerServing : undefined
    const pieces = gps && !i.statedWeight ? Math.max(0.25, Math.round((i.eatenGrams / gps) * 4) / 4) : 0
    return {
      ...common, ...inPhoto(i, pieces), baseAmount: i.eatenGrams, baseUnit: w, gramsPerServing: gps,
      // Countable things show as pieces ("3 eggs"), unless you wrote grams; the rest by weight.
      ...(pieces ? { unit: 'serving' as AmountUnit, amount: pieces } : { unit: w as AmountUnit, amount: i.eatenGrams }),
    }
  })
}

export const itemInfo = (i: MealItem): UnitInfo => ({ base: i.baseUnit, gramsPerServing: i.gramsPerServing, liquid: i.liquid })

export function itemMacros(i: MealItem): Macros {
  return scaleFood({ ...i.base, baseAmount: i.baseAmount }, toBase(i.amount, i.unit, itemInfo(i)))
}

/** Totals of the ticked items. */
export const mealTotals = (items: MealItem[]): Macros => sum(items.filter((i) => i.on).map(itemMacros))

/** Next unit in the row's unit button (servings -> g -> servings…), with the amount converted. */
export function cycleUnit(i: MealItem): Pick<MealItem, 'unit' | 'amount'> {
  const units = availableUnits(itemInfo(i)).filter((u): boolean => u !== 'l')
  if (units.length < 2) return { unit: i.unit, amount: i.amount }
  const next = units[(units.indexOf(i.unit) + 1) % units.length]
  return { unit: next, amount: i.amount > 0 ? convert(i.amount, i.unit, next, itemInfo(i)) : i.amount }
}

/** What kind of food an AI item is, from where its numbers came from: a pack is shown as a pack, a cooked dish on a plate. */
export const kindOf = (i: Pick<MealItem, 'food' | 'sourceType'>): FoodCategory =>
  i.food?.category ?? (i.sourceType === 'restaurant' ? 'restaurant' : i.sourceType === 'brand' || i.sourceType === 'label' ? 'branded' : 'home')

/** A new AI item as a saved food: per 100 g/ml (or per serving when there is no weight), serving weight kept in the label. */
export function toFood(i: MealItem): Omit<Food, 'createdAt' | 'updatedAt'> {
  const common = { name: i.name.trim(), category: kindOf(i), ...(i.photo ? { photo: i.photo } : i.pic ? { pic: i.pic } : {}), estimate: i.estimate, note: [i.source ? `From ${i.source}.` : '', i.note].filter(Boolean).join(' ') || undefined }
  if (i.baseUnit === 'serving') return { ...common, baseAmount: 1, unit: 'serving', servingLabel: i.servingLabel, ...i.base }
  const per100 = scaleFood({ ...i.base, baseAmount: i.baseAmount }, 100)
  const r = (n: number) => Math.round(n * 10) / 10
  const gps = i.gramsPerServing
  const label = gps ? `${i.servingLabel}, ${Math.round(gps)}${i.baseUnit}` : `100 ${i.baseUnit}`
  return { ...common, baseAmount: 100, unit: i.baseUnit, servingLabel: label, kcal: r(per100.kcal), protein: r(per100.protein), carbs: r(per100.carbs), fat: r(per100.fat) }
}
