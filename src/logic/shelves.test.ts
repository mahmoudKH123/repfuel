import { describe, expect, it } from 'vitest'
import type { Food } from '../db/types'
import { findFoods, foodsFor, shelves, topOf } from './shelves'
import { buildItems, itemMacros, keepChoices, plainMeal, plainName, portionOf, toFood, type AiMealItem } from './meal'
import { scaleFood } from './macros'

let at = 0
const food = (name: string, extra: Partial<Food> = {}): Food => ({ id: ++at, name, category: 'home', baseAmount: 1, unit: 'serving', estimate: false, kcal: 100, protein: 5, carbs: 10, fat: 3, createdAt: at, updatedAt: at, seedKey: name, ...extra })

describe('food groups on Add food', () => {
  it('leaves no food out and puts each in one kind', () => {
    const foods = [food('Eggs'), food('Grilled chicken'), food('Koshary'), food('Zzz thing'), food('My shake', { seedKey: undefined }), food('Ketchup', { needsReview: true })]
    const list = shelves(foods, [foods[1].id!, 999])
    expect(list.map((s) => s.id)).toEqual(['recent', 'yours', 'dairy', 'meat', 'meals', 'sauces', 'other', 'check'])
    const kinds = list.filter((s) => !['recent', 'check'].includes(s.id)).flatMap((s) => s.foods)
    expect(kinds.map((f) => f.id).sort()).toEqual(foods.map((f) => f.id).sort())
    expect(list[0].foods.map((f) => f.name)).toEqual(['Grilled chicken'])
  })

  it('keeps your newest foods in Yours and moves older ones we can place to their kind', () => {
    const mine = Array.from({ length: 20 }, (_, i) => food(i < 5 ? `Eggs ${i}` : `Dish ${i}`, { seedKey: undefined }))
    const odd = food('Aaa odd', { seedKey: undefined, createdAt: 0 })
    const list = shelves([...mine, odd], [])
    const yours = list.find((s) => s.id === 'yours')!.foods
    expect(yours[0].name).toBe('Dish 19')
    expect(yours).toContain(odd)
    expect(list.find((s) => s.id === 'dairy')!.foods).toHaveLength(5)
    expect(list.flatMap((s) => s.foods)).toHaveLength(21)
  })

  it('draws the top of the list first, in the same order', () => {
    const list = shelves([food('Eggs'), food('Boiled eggs'), food('Grilled chicken'), food('Koshary')], [])
    const names = (s: typeof list) => s.flatMap((x) => x.foods.map((f) => f.name))
    expect(names(topOf(list, 3))).toEqual(names(list).slice(0, 3))
    expect(topOf(list, 2).map((s) => s.id)).toEqual(['dairy'])
    expect(topOf(list, 99)).toEqual(list)
    expect(topOf(list, 0)).toEqual([])
  })

  it('finds by name, by typo and by what an Arabic word means', () => {
    const foods = [food('Fried eggs'), food('Chicken liver'), food('Rice')]
    expect(findFoods(foods, 'chiken').map((f) => f.name)).toEqual(['Chicken liver'])
    expect(findFoods(foods, 'بيض').map((f) => f.name)).toEqual(['Fried eggs'])
    expect(findFoods(foods, 'qqq')).toEqual([])
  })

  it('sends the AI only the saved foods the meal could be about', () => {
    const foods = [food('APN whey protein'), food('Ketchup'), food('Rice'), food('Baladi bread')]
    expect(foodsFor(foods, '2 scoops whey and a loaf of baladi bread').map((f) => f.name)).toEqual(['APN whey protein', 'Baladi bread'])
  })
})

describe('portions and photos', () => {
  const ai = (extra: Partial<AiMealItem> = {}): AiMealItem => ({ name: 'Baladi bread', matchId: 0, amount: 0, eatenGrams: 180, servingLabel: '1 loaf', gramsPerServing: 90, liquid: false, confidence: 'high', note: '', kcal: 480, protein: 16, carbs: 96, fat: 3, ...extra })

  it('a food saved from the AI shows the calories of the serving on its label', () => {
    const saved = { ...food('x'), ...toFood(buildItems({ name: 'Bread', items: [ai()] }, [])[0]) }
    expect(saved.servingLabel).toBe('1 loaf, 90g')
    const one = portionOf(saved)
    expect(one).toEqual({ unit: 'serving', size: 90, start: 90, step: 45 })
    expect(Math.round(scaleFood(saved, one.start).kcal)).toBe(240)
    expect(portionOf(food('Whey'))).toEqual({ unit: 'serving', size: 1, start: 1, step: 0.5 })
    expect(portionOf(food('Rice', { unit: 'g', baseAmount: 100, servingLabel: '100 g' }))).toEqual({ unit: 'g', size: 1, start: 100, step: 10 })
  })

  it('asks only when the photo shows another count of something counted in pieces', () => {
    const one = (extra: Partial<AiMealItem>) => buildItems({ name: 'm', items: [ai(extra)] }, [])[0]
    expect(one({ photoCount: 3 }).ask).toBe(3)
    expect(one({ photoCount: 2 }).ask).toBeUndefined()
    expect(one({ photoCount: 0 }).ask).toBeUndefined()
    expect(one({ photoCount: 3, statedWeight: true }).ask).toBeUndefined()
    expect(one({ photoCount: 3, gramsPerServing: 0 }).ask).toBeUndefined()
    // Picking the photo's count scales the numbers with it.
    expect(Math.round(itemMacros({ ...one({ photoCount: 3 }), amount: 3 }).kcal)).toBe(720)
  })

  it('takes a place in the photo only when it is inside it', () => {
    const spot = (x?: number, y?: number) => buildItems({ name: 'm', items: [ai({ x, y })] }, [])[0].spot
    expect(spot(25, 60)).toEqual({ u: 0.25, v: 0.6 })
    expect(spot(0, 0)).toBeUndefined()
    expect(spot(120, 50)).toBeUndefined()
    expect(spot()).toBeUndefined()
  })

  it('a fix keeps the pictures and choices of the foods it leaves on the list', () => {
    const [bread] = buildItems({ name: 'm', items: [ai({ x: 20, y: 30 })] }, [])
    const mine = { ...bread, pic: 'baladi', save: false }
    const after = keepChoices(buildItems({ name: 'm', items: [ai({ eatenGrams: 270 }), ai({ name: 'Tea' })] }, []), [mine])
    expect(after[0]).toMatchObject({ amount: 3, pic: 'baladi', save: false, spot: { u: 0.2, v: 0.3 } })
    expect(after[1].pic).toBeUndefined()
    // It was one of your saved foods and isn't any more: it counts as a new food again, so it is saved unless you say no.
    const [saved] = keepChoices(buildItems({ name: 'm', items: [ai({})] }, []), [{ ...mine, food: food('Baladi bread'), save: false }])
    expect(saved.save).toBe(true)
  })

  it('a cooked dish is saved as a dish and a product as a product, so its picture does not change', () => {
    const cat = (sourceType: AiMealItem['sourceType']) => toFood(buildItems({ name: 'm', items: [ai({ sourceType })] }, [])[0]).category
    expect([cat('restaurant'), cat('brand'), cat('label'), cat('database'), cat('estimate')]).toEqual(['restaurant', 'branded', 'branded', 'home', 'home'])
  })

  it('takes amounts out of names, so a changed count or a saved food never carries a wrong one', () => {
    // As the real AI wrote them (23/12/2026).
    expect(plainName('Fried eggs (3 large)')).toBe('Fried eggs')
    expect(plainName('Baladi bread (1 loaf, about 20 cm)')).toBe('Baladi bread')
    expect(plainName('Baladi bread (1/2 loaf, about 20 cm)')).toBe('Baladi bread')
    expect(plainName('White rice (about 250 g)')).toBe('White rice')
    expect(plainName('Baladi bread, 1 loaf (90 g)')).toBe('Baladi bread (90 g)')
    expect(plainName('Koshary, 1 medium box')).toBe('Koshary')
    expect(plainName('3 boiled eggs', 3)).toBe('Boiled eggs')
    for (const keep of ["McDonald's Big Mac (Egypt)", 'Milk (3% fat)', 'Minced beef (93/7 lean)', 'Almarai Protein Milk (400 ml)', 'Pizza (4 cheese)', 'Fried eggs (large)', 'Salad (lettuce, tomato, cucumber)', 'Grilled chicken breast, homemade', 'Koshary medium box (علبة وسط)', '7 Up']) expect(plainName(keep, 1)).toBe(keep)
    expect(buildItems({ name: 'm', items: [ai({ name: 'Fried eggs (3 large)', eatenGrams: 138, gramsPerServing: 46 })] }, [])[0]).toMatchObject({ name: 'Fried eggs', amount: 3 })
    expect(plainMeal('3 fried eggs and baladi bread')).toBe('Fried eggs and baladi bread')
    expect(plainMeal('Koshary with 2 eggs, 1 Pepsi and 7 Up')).toBe('Koshary with eggs, 1 Pepsi and 7 Up')
  })

  it('keeps the picture you chose when the food is saved', () => {
    const [i] = buildItems({ name: 'm', items: [ai({ pic: 'liver' })] }, [])
    expect(i.hint).toBe('liver')
    expect(toFood(i)).not.toHaveProperty('pic')
    expect(toFood({ ...i, pic: 'liver' })).toMatchObject({ pic: 'liver' })
    expect(toFood({ ...i, pic: 'liver', photo: 'data:x' })).toMatchObject({ photo: 'data:x' })
  })
})
