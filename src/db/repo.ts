import { db } from './db'
import { DEFAULT_SETTINGS } from './defaults'
import type { DayType, Entry, Exercise, Food, Settings, WeekPlan, WeeklyReport } from './types'
import { linkPair, unlink, type DayExercise } from '../logic/plan'
import { defaultDayType } from '../logic/budget'
import { addDays, weekStart } from '../logic/dates'
import { DEFAULT_WEEK, dayIndex, weekOf, newWeek, restWeekdays } from '../logic/schedule'
import { scaleFood } from '../logic/macros'

/** All reads and writes the screens need. Screens never touch Dexie tables directly. */

export async function getSettings(): Promise<Settings> {
  return (await db.settings.get('settings'))?.value ?? DEFAULT_SETTINGS
}

export async function saveSettings(value: Settings): Promise<void> {
  await db.settings.put({ key: 'settings', value })
}

/**
 * Changes which weekdays are food rest days. Any past day that would flip (no override of its own) keeps its old type,
 * so targets you already logged against never change. This week's plan is re-applied so today and later follow it.
 */
export async function setRestDays(rest: number[], today: string): Promise<Settings> {
  const s = await getSettings()
  const old = s.defaultRestDays
  if (old.length === rest.length && old.every((d) => rest.includes(d))) return s
  const next = { ...s, defaultRestDays: rest }
  const first = await db.entries.orderBy('date').first()
  await db.transaction('rw', db.days, db.settings, async () => {
    if (first) {
      const pinned = new Set((await db.days.toArray()).map((d) => d.date))
      for (let d = weekStart(first.date); d < today; d = addDays(d, 1)) {
        const was = defaultDayType(d, s)
        if (!pinned.has(d) && was !== defaultDayType(d, next)) await db.days.put({ date: d, type: was })
      }
    }
    await db.settings.put({ key: 'settings', value: next })
  })
  const plan = await db.weeks.get(weekOf(today))
  if (plan) await saveWeek(plan, today)
  return next
}

/** Startup: food rest days always follow the training plan's normal week (also fixes installs from before the plan existed). */
export async function syncRestDays(today: string): Promise<void> {
  const s = await getSettings()
  await setRestDays(restWeekdays(s.trainingWeek ?? DEFAULT_WEEK), today)
}

export async function logFood(date: string, food: Food, amount: number): Promise<number> {
  return (await db.entries.add({
    date,
    foodId: food.id,
    name: food.name,
    amount,
    unit: food.unit,
    estimate: food.estimate,
    createdAt: Date.now(),
    ...scaleFood(food, amount),
  }))!
}

export async function logQuick(date: string, item: Omit<Entry, 'id' | 'date' | 'createdAt'>): Promise<number> {
  return (await db.entries.add({ ...item, date, createdAt: Date.now() }))!
}

/** Changes the amount of a logged item and rescales its macros from the stored snapshot. */
export async function updateEntryAmount(id: number, amount: number): Promise<void> {
  const e = await db.entries.get(id)
  if (!e || e.amount <= 0 || amount <= 0) return
  const r = amount / e.amount
  const round = (n: number) => Math.round(n * r * 10) / 10
  await db.entries.update(id, { amount, kcal: round(e.kcal), protein: round(e.protein), carbs: round(e.carbs), fat: round(e.fat) })
}

export async function deleteEntry(id: number): Promise<void> {
  await db.entries.delete(id)
}

/** Moves a logged item to another part of the day by changing its time (the day itself stays). */
export async function updateEntryTime(id: number, createdAt: number): Promise<void> {
  await db.entries.update(id, { createdAt })
}

/** Copies every item logged on `from` into `to`. Returns how many were copied. */
export async function copyDay(from: string, to: string): Promise<number> {
  const src = await db.entries.where('date').equals(from).sortBy('createdAt')
  const now = Date.now()
  await db.entries.bulkAdd(src.map(({ id: _id, ...e }, i) => ({ ...e, date: to, createdAt: now + i })))
  return src.length
}

export async function setDayType(date: string, type: DayType, defaultType: DayType): Promise<void> {
  if (type === defaultType) await db.days.delete(date)
  else await db.days.put({ date, type })
}

export async function saveFood(food: Omit<Food, 'createdAt' | 'updatedAt'> & Partial<Pick<Food, 'createdAt'>>): Promise<number> {
  const now = Date.now()
  if (food.id) {
    await db.foods.update(food.id, { ...food, updatedAt: now })
    return food.id
  }
  return (await db.foods.add({ ...food, archived: 0, createdAt: now, updatedAt: now }))!
}

/** Changes only a food's picture: your photo, a ready one, the plain pack, or (both empty) found from its name again. */
export async function setFoodPicture(id: number, look: Pick<Food, 'pic' | 'photo'>): Promise<void> {
  await db.foods.update(id, { pic: look.pic, photo: look.photo, updatedAt: Date.now() })
}

/** Soft delete: past log entries keep their snapshot and the built-in list won't re-add it. */
export async function archiveFood(id: number): Promise<void> {
  await db.foods.update(id, { archived: 1, updatedAt: Date.now() })
}

export async function logWeight(date: string, kg: number): Promise<void> {
  await db.weights.put({ date, kg })
}

export async function deleteWeight(date: string): Promise<void> {
  await db.weights.delete(date)
}

/* ---------- Training ---------- */

/**
 * Saves a lift. One taken from a day (it carries `dayId`) also saves its sets x reps as that day's target, so a lift
 * shared by two days keeps each day's numbers. The first real weight clears "no weight yet".
 */
export async function saveExercise(e: DayExercise): Promise<void> {
  const { dayId, ...ex } = e
  const row: Exercise = { ...ex, updatedAt: Date.now() }
  if (row.noWeight && row.weight > 0) delete row.noWeight
  await db.transaction('rw', db.exercises, db.plan, async () => {
    await db.exercises.put(row)
    const day = dayId ? await db.plan.get(dayId) : undefined
    if (day) await db.plan.update(day.id, { targets: { ...day.targets, [row.id]: { sets: row.sets, reps: row.reps } } })
  })
}

/** Superset on one day: pair `a` (done first) with `b`, or with `b` null take `a` out of its superset. */
export async function setSuperset(dayId: string, a: string, b: string | null): Promise<void> {
  const day = await db.plan.get(dayId)
  if (!day) return
  await db.plan.update(dayId, b ? linkPair(day, a, b) : unlink(day, a))
}

/** Ticks or unticks an exercise for today; marks the day finished when every exercise is done. */
export async function toggleExerciseDone(date: string, dayId: string, exerciseId: string, all: string[]): Promise<boolean> {
  return db.transaction('rw', db.sessions, async () => {
    const s = (await db.sessions.get(date)) ?? { date, dayId, done: [] }
    const set = new Set(s.dayId === dayId ? s.done : [])
    const sets = { ...(s.dayId === dayId ? s.sets : undefined) }
    if (set.has(exerciseId)) { set.delete(exerciseId); delete sets[exerciseId] }
    else set.add(exerciseId)
    const done = all.filter((id) => set.has(id))
    const finished = all.length > 0 && done.length === all.length
    const was = s.dayId === dayId ? s.finishedAt : undefined
    await db.sessions.put({ date, dayId, done, ...(Object.keys(sets).length ? { sets } : {}), finishedAt: finished ? (was ?? Date.now()) : undefined })
    return finished && !was
  })
}

/**
 * Set tracking: stores how many sets of an exercise are done. All sets done ticks the exercise,
 * fewer un-ticks it. Returns true when this finished the whole workout.
 */
export async function setSetsDone(date: string, dayId: string, exerciseId: string, count: number, total: number, all: string[]): Promise<boolean> {
  return db.transaction('rw', db.sessions, async () => {
    const s = (await db.sessions.get(date)) ?? { date, dayId, done: [] }
    const same = s.dayId === dayId
    const set = new Set(same ? s.done : [])
    const sets = { ...(same ? s.sets : undefined) }
    const n = Math.max(0, Math.min(count, total))
    if (n > 0) sets[exerciseId] = n
    else delete sets[exerciseId]
    if (n >= total) set.add(exerciseId)
    else set.delete(exerciseId)
    const done = all.filter((id) => set.has(id))
    const finished = all.length > 0 && done.length === all.length
    const was = same ? s.finishedAt : undefined
    await db.sessions.put({ date, dayId, done, ...(Object.keys(sets).length ? { sets } : {}), finishedAt: finished ? (was ?? Date.now()) : undefined })
    return finished && !was
  })
}

/** This week's schedule, created from the default week the first time it's opened. */
export async function ensureWeek(week: string, today: string): Promise<WeekPlan> {
  const have = await db.weeks.get(week)
  if (have) return have
  const plan = newWeek(week, today, (await getSettings()).trainingWeek)
  await saveWeek(plan, today)
  return plan
}

/**
 * Saves the week and makes Today/Week calorie targets follow it: rest in the plan = rest-day targets.
 * Only today and later are touched, so past days keep the targets they were logged against.
 */
export async function saveWeek(plan: WeekPlan, today: string): Promise<void> {
  const settings = await getSettings()
  await db.transaction('rw', db.weeks, db.days, async () => {
    await db.weeks.put(plan)
    for (let i = 0; i < 7; i++) {
      const date = addDays(plan.week, i)
      if (date < today) continue
      await setDayType(date, plan.days[i] === 'rest' ? 'rest' : 'training', defaultDayType(date, settings))
    }
  })
}

export async function addExerciseToDay(dayId: string, e: Exercise): Promise<void> {
  await db.transaction('rw', db.exercises, db.plan, async () => {
    const row: Exercise = { ...e, updatedAt: Date.now() }
    if (row.noWeight && row.weight > 0) delete row.noWeight
    await db.exercises.put(row)
    const day = await db.plan.get(dayId)
    if (day && !day.exerciseIds.includes(e.id)) {
      await db.plan.update(dayId, { exerciseIds: [...day.exerciseIds, e.id], targets: { ...day.targets, [e.id]: { sets: e.sets, reps: e.reps } } })
    }
  })
}

/** Removes an exercise from one day only; the lift and its progress stay for other days. */
export async function removeExerciseFromDay(dayId: string, exerciseId: string): Promise<void> {
  const day = await db.plan.get(dayId)
  if (!day) return
  const targets = { ...day.targets }
  delete targets[exerciseId]
  await db.plan.update(dayId, { exerciseIds: day.exerciseIds.filter((id) => id !== exerciseId), targets, ...unlink(day, exerciseId) })
}

/**
 * Saves your normal Sat–Fri week. Food rest days follow its rest days.
 * With `thisWeek`, today and the rest of this week switch to it too (days already trained stay).
 */
export async function saveTrainingWeek(days: string[], thisWeek: boolean, today: string): Promise<void> {
  const settings = await setRestDays(restWeekdays(days), today)
  await saveSettings({ ...settings, trainingWeek: days })
  if (!thisWeek) return
  const week = weekOf(today)
  const plan = await ensureWeek(week, today)
  const ti = dayIndex(week, today)
  const trained = new Set((await db.sessions.where('date').between(week, today, true, true).toArray()).filter((x) => x.done.length).map((x) => dayIndex(week, x.date)))
  const next = plan.days.map((d, i) => (i < ti || trained.has(i) ? d : days[i]))
  const start = Math.max(0, dayIndex(week, plan.startedOn))
  await saveWeek({ ...plan, days: next, owed: days.filter((d, i) => d !== 'rest' && i >= start), blocked: [], dropped: [], missed: plan.missed.filter((i) => i < ti), declined: false }, today)
}

/** Sets the order of a day's exercises. */
export async function reorderDay(id: string, exerciseIds: string[]): Promise<void> {
  await db.plan.update(id, { exerciseIds })
}

export async function renamePlanDay(id: string, name: string, short: string): Promise<void> {
  await db.plan.update(id, { name, short })
}

/** Adds a drink (ml) to a day's water. */
export async function addWater(date: string, ml: number): Promise<void> {
  await db.transaction('rw', db.water, async () => {
    const have = await db.water.get(date)
    await db.water.put({ date, ml: (have?.ml ?? 0) + ml, sips: [...(have?.sips ?? []), ml] })
  })
}

/* ---------- Weekly report ---------- */

const emptyReport = (week: string): WeeklyReport => ({ week, photos: {}, oldDiet: '', sleep: [], cardio: [], toilet: {}, questions: [], updatedAt: Date.now() })

/** Only the current week's report is kept: removes older ones. Background tidy-up, not undoable. */
export async function dropOldReports(week: string): Promise<void> {
  await db.reports.where('week').below(week).delete()
}

/** Changes part of a week's report, creating it the first time. */
export async function patchReport(week: string, change: (r: WeeklyReport) => Partial<WeeklyReport>): Promise<void> {
  await db.transaction('rw', db.reports, async () => {
    const r = (await db.reports.get(week)) ?? emptyReport(week)
    await db.reports.put({ ...r, ...change(r), week, updatedAt: Date.now() })
  })
}
