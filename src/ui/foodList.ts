import { useEffect } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import type { Food } from '../db/types'
import type { WeekSummary } from '../logic/budget'
import { shelves, topOf } from '../logic/shelves'
import { rowPic, wayUrl } from './FoodPic'
import { useWeek } from './hooks'
import { makeSmall } from './smallPics'

/* What Add food's list is made of. It is kept up to date while you are on the other pages too (KeepFoods in App.tsx), so the
   list is there the moment you open it, like every other page, and not while the tab bar's bubble is on its way. */

const kept: { stored?: Food[]; logged?: number[]; week?: WeekSummary; of?: string } = {}

const ROW = 67 // a food's row, px (add.css)
/** How many foods fit on the screen: they are drawn first. */
export const screenful = () => Math.ceil(window.innerHeight / ROW)
/** How many of them fit under the top of the page: only these are drawn while the plate is on its way. */
export const firstRows = () => Math.ceil((window.innerHeight - 400) / ROW)

/** Your foods by name, the ids of the ones you log, most logged first, and the week. Undefined until they are loaded. */
export function useFoodList(date: string, today: string) {
  const stored = useLiveQuery(() => db.foods.where('archived').equals(0).sortBy('name'), [], kept.stored)
  const logged = useLiveQuery(async () => {
    const counts = new Map<number, number>()
    for (const e of await db.entries.orderBy('createdAt').reverse().limit(300).toArray()) {
      if (e.foodId) counts.set(e.foodId, (counts.get(e.foodId) ?? 0) + 1)
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id)
  }, [], kept.logged)
  const of = `${date} ${today}`, fresh = useWeek(date, today)
  const week = fresh ?? (kept.of === of ? kept.week : undefined)
  useEffect(() => {
    if (stored) kept.stored = stored
    if (logged) kept.logged = logged
    if (fresh) Object.assign(kept, { week: fresh, of })
  }, [stored, logged, fresh, of])
  return { stored, logged, week }
}

/** Keeps the list ready from any other page: what's in it, each food's group (slow only the first time), and its first pictures. */
export function KeepFoods({ date, today }: { date: string; today: string }) {
  const { stored, logged } = useFoodList(date, today)
  useEffect(() => {
    if (!stored || !logged) return
    return makeSmall([wayUrl('describe'), wayUrl('macros'), ...topOf(shelves(stored, logged), screenful()).flatMap((s) => s.foods.flatMap((f) => rowPic(f) ?? []))])
  }, [stored, logged])
  return null
}
