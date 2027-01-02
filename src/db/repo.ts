import type { DayChange, Life } from '../logic/day'
import { db } from './db'
import { DEFAULT_SETTINGS } from './defaults'
import type { DayType, Entry, Exercise, Food, LoggedSet, Settings, TrainSession, WeeklyReport, WeekPlan } from './types'
import { dayList, linkPair, unlink, type DayExercise } from '../logic/plan'
import { defaultDayType } from '../logic/budget'
import { addDays, onDay, weekStart } from '../logic/dates'
import { DEFAULT_WEEK, dayIndex, weekOf, newWeek, openFrom, missedDays, partsOf, reshuffle, restWeekdays, trainedDays, turnTo, type Reshuffle } from '../logic/schedule'
import { scaleFood } from '../logic/macros'
import { pickedWeight, withWeight } from '../logic/train'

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

let logAt: number | null = null
/** Food added from an earlier meal on My day is logged at that meal's time. Null = now, as everywhere else. */
export const logFoodAt = (at: number | null) => { logAt = at }
/** Food for another day gets the time it is now, on that day. */
const stamp = (date: string) => logAt ?? onDay(Date.now(), date)

export async function logFood(date: string, food: Food, amount: number): Promise<number> {
  return (await db.entries.add({
    date,
    foodId: food.id,
    name: food.name,
    amount,
    unit: food.unit,
    estimate: food.estimate,
    createdAt: stamp(date),
    ...scaleFood(food, amount),
  }))!
}

export async function logQuick(date: string, item: Omit<Entry, 'id' | 'date' | 'createdAt'>): Promise<number> {
  return (await db.entries.add({ ...item, date, createdAt: stamp(date) }))!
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

/** Copies every item logged on `from` into `to`, each at the time it had. Returns how many were copied. */
export async function copyDay(from: string, to: string): Promise<number> {
  const src = await db.entries.where('date').equals(from).sortBy('createdAt')
  await db.entries.bulkAdd(src.map(({ id: _id, ...e }) => ({ ...e, date: to, createdAt: onDay(e.createdAt, to) })))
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

/**
 * Stores how many sets of an exercise are done and, with `log`, what each one was (without it, what's already there is
 * kept for the sets that stay). All sets done ticks the exercise, fewer un-ticks it. Returns true when this finished
 * the whole workout.
 */
export async function setSetsDone(date: string, dayId: string, exerciseId: string, count: number, total: number, all: string[], log?: LoggedSet[]): Promise<boolean> {
  return db.transaction('rw', db.sessions, db.exercises, db.plan, async () => {
    const s: TrainSession = turnTo(await db.sessions.get(date), date, dayId)
    const set = new Set(s.done)
    const sets = { ...s.sets }
    const logs = { ...s.log }
    const n = Math.max(0, Math.min(count, total))
    if (n > 0) sets[exerciseId] = n
    else delete sets[exerciseId]
    const mine = (log ?? logs[exerciseId] ?? []).slice(0, n)
    if (mine.length) logs[exerciseId] = mine
    else delete logs[exerciseId]
    // Cleared and done again: it may ask about more weight again.
    const stay = (s.stay ?? []).filter((id) => n > 0 || id !== exerciseId)
    if (n >= total) set.add(exerciseId)
    else set.delete(exerciseId)
    const up = { ...s.up }
    if (n >= total && up[exerciseId]) await moveUp(dayId, exerciseId, up[exerciseId], mine)
    if (!n || n >= total) delete up[exerciseId]
    const done = all.filter((id) => set.has(id))
    const finished = all.length > 0 && done.length === all.length
    const was = s.finishedAt
    await db.sessions.put({
      date, dayId, done,
      ...(Object.keys(sets).length ? { sets } : {}), ...(Object.keys(logs).length ? { log: logs } : {}), ...(stay.length ? { stay } : {}), ...(Object.keys(up).length ? { up } : {}),
      finishedAt: finished ? (was ?? Date.now()) : undefined,
      ...(s.other ? { other: s.other } : {}),
    })
    return finished && !was
  })
}

/** Not now: the lift stays at its weight, and that workout doesn't ask again. */
export async function keepWeight(date: string, exerciseId: string, dayId?: string): Promise<void> {
  const stay = <T extends { stay?: string[] }>(x: T): T => ({ ...x, stay: [...new Set([...(x.stay ?? []), exerciseId])] })
  const s = await db.sessions.get(date)
  if (!s) return
  if (!dayId || s.dayId === dayId) await db.sessions.put(stay(s))
  else if (s.other) await db.sessions.put({ ...s, other: s.other.map((o) => (o.dayId === dayId ? stay(o) : o)) })
}

/** The heavier weight you picked goes on the lift, unless you changed the weight yourself since. What counts as a break is
 *  that day's sets x reps: a lift shared by two days can have other numbers on each. */
async function moveUp(dayId: string, exerciseId: string, to: number, log: LoggedSet[]): Promise<void> {
  const e = await db.exercises.get(exerciseId)
  if (!e) return
  const onDay = dayList(await db.plan.get(dayId), new Map([[e.id, e]])).find((x) => x.id === e.id) ?? e
  if (pickedWeight(onDay, log, to)) await db.exercises.put(withWeight(e, to))
}

/** Picked with sets still to go: remembered with the workout, so the sets left stay at the old weight. */
export async function pickWeight(date: string, exerciseId: string, to: number, dayId?: string): Promise<void> {
  const up = <T extends { up?: Record<string, number> }>(x: T): T => ({ ...x, up: { ...x.up, [exerciseId]: to } })
  const s = await db.sessions.get(date)
  if (!s) return
  if (!dayId || s.dayId === dayId) await db.sessions.put(up(s))
  else if (s.other) await db.sessions.put({ ...s, other: s.other.map((o) => (o.dayId === dayId ? up(o) : o)) })
}

/** Workouts before today that ended before the last set: what you picked in them goes on now. Runs when the app opens. */
export async function landPicked(today: string): Promise<void> {
  await db.transaction('rw', db.sessions, db.exercises, db.plan, async () => {
    const land = async <T extends Omit<TrainSession, 'date' | 'other'>>({ up, ...s }: T) => {
      for (const [id, to] of Object.entries(up ?? {})) await moveUp(s.dayId, id, to, s.log?.[id] ?? [])
      return s
    }
    for (const s of await db.sessions.where('date').below(today).filter((x) => partsOf(x).some((p) => !!p.up)).toArray()) {
      const other = []
      for (const o of s.other ?? []) other.push(await land(o))
      await db.sessions.put({ ...(await land(s)), ...(other.length ? { other } : {}) })
    }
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

/** A week as it stands: its plan (your normal week if it was never opened; nothing is saved) and what was trained on which day. */
export async function weekState(week: string, today: string): Promise<{ plan: WeekPlan; trained: Map<number, string>; sessions: TrainSession[] }> {
  const [have, settings, sessions] = await Promise.all([
    db.weeks.get(week), getSettings(), db.sessions.where('date').between(week, addDays(week, 6), true, true).toArray(),
  ])
  return { plan: have ?? newWeek(week, today, settings.trainingWeek), trained: trainedDays(sessions, week, today), sessions }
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

/**
 * Training days of this week that passed with nothing ticked: their workouts are fitted into the days left and saved.
 * When they don't all fit nothing is saved (`r.drop`: what to skip, for you to answer). Null when nothing was missed,
 * or you chose to sort the week out yourself.
 */
export async function fitMissed(today: string): Promise<{ missed: string[]; plan: WeekPlan; r: Reshuffle } | null> {
  return db.transaction('rw', db.weeks, db.days, db.sessions, db.settings, async () => {
    const week = weekOf(today), ti = dayIndex(week, today)
    await ensureWeek(week, today)
    const { plan: wp, trained } = await weekState(week, today)
    const missed = wp.declined ? [] : missedDays(wp, ti, trained)
    if (!missed.length) return null
    const plan = { ...wp, missed: [...wp.missed, ...missed] }
    const r = reshuffle(plan, openFrom(ti, trained), trained)
    if (!r.drop.length) await saveWeek({ ...plan, days: r.days }, today)
    return { missed: missed.map((i) => wp.days[i]), plan, r }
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
  // Later weeks you already changed start again from the new normal week, keeping the days you can't train.
  for (const w of await db.weeks.where('week').above(weekOf(today)).toArray()) {
    const fresh = { ...newWeek(w.week, w.startedOn, days), blocked: w.blocked }
    const r = w.blocked.length ? reshuffle(fresh, 0, new Map()) : null
    await saveWeek(r ? { ...fresh, days: r.days, dropped: r.drop } : fresh, today)
  }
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

/** Adds a drink (ml) to a day's water, or takes some away (below 0): the last drinks go first, never past an empty day. */
export async function addWater(date: string, ml: number): Promise<void> {
  await db.transaction('rw', db.water, async () => {
    const have = await db.water.get(date)
    const total = Math.max(0, (have?.ml ?? 0) + ml)
    const sips = [...(have?.sips ?? [])]
    if (ml >= 0) sips.push(ml)
    else {
      let off = -ml
      while (off > 0 && sips.length) {
        const sip = sips.pop()!
        if (sip > off) sips.push(sip - off)
        off -= sip
      }
    }
    await db.water.put({ date, ml: total, sips })
  })
}

/* ---------- Weekly report ---------- */

const emptyReport = (week: string): WeeklyReport => ({ week, photos: {}, oldDiet: '', sleep: [], cardio: [], toilet: {}, questions: [], updatedAt: Date.now() })

/** Only the current week's report is kept: removes older ones. Background tidy-up, not undoable. */
export async function dropOldReports(week: string): Promise<void> {
  await db.reports.where('week').below(week).delete()
}

/** Your answers for My day. Today's changes were made for the old ones, so they go. */
export async function saveLife(life: Life): Promise<void> {
  await db.transaction('rw', db.settings, db.changes, async () => {
    await saveSettings({ ...(await getSettings()), life })
    await db.changes.clear()
  })
}

/** Something about a day on My day changed. Only that day is kept: what was changed last week is of no use. */
export async function saveDayChange(c: DayChange): Promise<void> {
  await db.transaction('rw', db.changes, async () => {
    await db.changes.where('date').notEqual(c.date).delete()
    await db.changes.put(c)
  })
}

/** Changes part of a week's report, creating it the first time. */
export async function patchReport(week: string, change: (r: WeeklyReport) => Partial<WeeklyReport>): Promise<void> {
  await db.transaction('rw', db.reports, async () => {
    const r = (await db.reports.get(week)) ?? emptyReport(week)
    await db.reports.put({ ...r, ...change(r), week, updatedAt: Date.now() })
  })
}
