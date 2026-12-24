import type { Food } from '../db/types'
import { GROUPS, fuzzyHas, groupOf, mentions, picFor } from './foodArt'
import { searchByName } from './search'

/** One group on Add food: its name and its foods, in order. */
export interface Shelf { id: string; name: string; foods: Food[] }

/** The most foods "Yours" shows; older ones we can place move to their own group, so it never becomes one long pile. */
const YOURS_MAX = 12
const RECENT_MAX = 6

/**
 * Your foods as named groups: what you log most first, then the foods you added (newest first), then everything by kind.
 * A food is in "Recent" as well as its own group, so it never disappears from where you expect it. No food is left out.
 */
export function shelves(foods: Food[], recentIds: number[]): Shelf[] {
  const byId = new Map(foods.map((f) => [f.id!, f]))
  const recent = recentIds.map((id) => byId.get(id)).filter((f): f is Food => !!f).slice(0, RECENT_MAX)
  const mine = foods.filter((f) => !f.seedKey).sort((a, b) => b.createdAt - a.createdAt || b.id! - a.id!)
  const place = new Map(foods.map((f) => [f, groupOf(f.name, f.category, f.pic)]))
  const yours = new Set([...mine.slice(0, YOURS_MAX), ...mine.slice(YOURS_MAX).filter((f) => place.get(f)!.id === 'other')])
  const kinds = [...GROUPS, { id: 'other', name: 'Other' }].map(({ id, name }) => ({
    id, name,
    foods: foods.filter((f) => !yours.has(f) && place.get(f)!.id === id)
      .sort((a, b) => place.get(a)!.order - place.get(b)!.order || a.name.localeCompare(b.name)),
  }))
  return [
    { id: 'recent', name: 'Recent', foods: recent },
    { id: 'yours', name: 'Yours', foods: mine.filter((f) => yours.has(f)) },
    ...kinds,
    { id: 'check', name: 'To check', foods: foods.filter((f) => f.needsReview) },
  ].filter((s) => s.foods.length > 0)
}

/** The first `max` foods of the list, still in their groups: what fits on the screen, drawn before the rest. */
export function topOf(list: Shelf[], max: number): Shelf[] {
  let room = max
  return list.flatMap((s) => {
    const foods = s.foods.slice(0, Math.max(0, room))
    room -= foods.length
    return foods.length ? [{ ...s, foods }] : []
  })
}

/** Search in your foods: best match first. Arabic, and names nothing matches by letters, go by what the food is ("فراخ"). */
export function findFoods(foods: Food[], query: string): Food[] {
  const byName = searchByName(foods, query)
  if (byName.length) return byName
  const close = foods.filter((f) => fuzzyHas(f.name, query))
  if (close.length) return close
  const pic = picFor(query)
  return pic ? foods.filter((f) => mentions(f.name, query)) : []
}

/** The saved foods a described meal could be about, so only those go to the AI (cheaper, and nothing else to mix up). */
export const foodsFor = (foods: Food[], text: string, max = 25): Food[] => foods.filter((f) => mentions(f.name, text)).slice(0, max)
