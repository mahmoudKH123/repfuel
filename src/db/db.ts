import Dexie, { type EntityTable } from 'dexie'
import type { DayChange } from '../logic/day'
import type { DayOverride, Entry, Exercise, Food, PlanDay, SettingRow, TrainSession, WaterLog, WeekPlan, WeeklyReport, WeightLog } from './types'
import { DEC14_DAYS, DEC14_LIFTS, FINAL_DAYS, FINAL_LIFTS, SEED_EXERCISES, SEED_PLAN, sameName } from './workoutSeed'
import { REMOVED_SEED_KEYS, SEED_FOODS, SEED_VERSION } from './seedFoods'
import { DEFAULT_SETTINGS } from './defaults'
import { undoMiddleware } from './undo'
import { DEFAULT_WEEK, monToSat, toSatWeeks } from '../logic/schedule'
import { todayKey } from '../logic/dates'

export class RepFuelDB extends Dexie {
  foods!: EntityTable<Food, 'id'>
  entries!: EntityTable<Entry, 'id'>
  days!: EntityTable<DayOverride, 'date'>
  weights!: EntityTable<WeightLog, 'date'>
  settings!: EntityTable<SettingRow, 'key'>
  meta!: EntityTable<{ key: string; value: number }, 'key'>
  exercises!: EntityTable<Exercise, 'id'>
  plan!: EntityTable<PlanDay, 'id'>
  sessions!: EntityTable<TrainSession, 'date'>
  weeks!: EntityTable<WeekPlan, 'week'>
  water!: EntityTable<WaterLog, 'date'>
  reports!: EntityTable<WeeklyReport, 'week'>
  changes!: EntityTable<DayChange, 'date'>

  constructor(name = 'repfuel') {
    super(name)
    // Schema v1. To change the schema later, add this.version(2).stores({...}).upgrade(...) — never edit v1.
    this.version(1).stores({
      foods: '++id, &seedKey, name, category, archived',
      entries: '++id, date, foodId, createdAt',
      days: 'date',
      weights: 'date',
      settings: 'key',
      meta: 'key',
    })
    // v2: training plan (exercises shared across days), one session per trained day, one schedule per Mon–Sun week.
    this.version(2).stores({
      exercises: 'id',
      plan: 'id, order',
      sessions: 'date',
      weeks: 'week',
    })
    // v3: water drunk per day. Adds a table only; nothing existing changes.
    this.version(3).stores({ water: 'date' })
    // v4: the weekly check-in report. Adds a table only; nothing existing changes.
    this.version(4).stores({ reports: 'week' })
    // v5: what was changed about today on My day. Adds a table only; nothing existing changes.
    this.version(5).stores({ changes: 'date' })
    // Undo: remembers what a user action changed so it can be put back (see undo.ts). Not a schema change.
    this.use(undoMiddleware(this))
  }
}

export const db = new RepFuelDB()

/**
 * Adds any built-in foods that aren't in the database yet. Safe to run on every launch:
 * it never overwrites foods the user has edited and never re-adds ones they deleted.
 */
export async function ensureSeeded(database: RepFuelDB = db): Promise<void> {
  await ensureWorkoutSeeded(database)
  await applyFinalSplit(database)
  await swapToLateralMachine(database)
  await moveToSaturdayWeeks(database)
  await applyDec14Plan(database)
  await database.transaction('rw', database.foods, database.settings, database.meta, async () => {
    const seeded = (await database.meta.get('seedVersion'))?.value ?? 0
    if (!(await database.settings.get('settings'))) {
      await database.settings.put({ key: 'settings', value: DEFAULT_SETTINGS })
    }
    if (seeded >= SEED_VERSION) return

    // Deleted foods are archived (soft-deleted), so they still count as existing here and won't come back.
    const existing = new Set((await database.foods.toArray()).map((x) => x.seedKey).filter(Boolean))
    const now = Date.now()
    const toAdd: Food[] = SEED_FOODS.filter((s) => !existing.has(s.seedKey)).map((s) => ({
      ...s,
      estimate: s.estimate ?? false,
      archived: 0,
      createdAt: now,
      updatedAt: now,
    }))
    if (toAdd.length) await database.foods.bulkAdd(toAdd)

    // Hide built-in foods that were taken out of the list, but keep any the user has edited themselves.
    const removed = await database.foods.where('seedKey').anyOf(REMOVED_SEED_KEYS).toArray()
    for (const food of removed) {
      if (food.archived !== 1 && food.updatedAt === food.createdAt) {
        await database.foods.update(food.id!, { archived: 1, updatedAt: now })
      }
    }
    await database.meta.put({ key: 'seedVersion', value: SEED_VERSION })
  })
}

/** Adds the workout plan once. Never overwrites edits; runs again only if the plan was wiped (e.g. old backup restored). */
export async function ensureWorkoutSeeded(database: RepFuelDB = db): Promise<void> {
  await database.transaction('rw', database.exercises, database.plan, database.meta, async () => {
    if ((await database.meta.get('workoutSeed'))?.value && (await database.plan.count())) return
    if (!(await database.plan.count())) {
      const now = Date.now()
      await database.exercises.bulkPut(SEED_EXERCISES.map((e) => ({ ...e, updatedAt: now })))
      await database.plan.bulkPut(SEED_PLAN)
    }
    await database.meta.put({ key: 'workoutSeed', value: 1 })
  })
}

/**
 * Moves the plan to the final split once (13/12/2026). Lifts that are already in the app keep their id, weight and
 * progress (renamed where the name changed); new lifts start with no weight. Each day gets its sets x reps and its
 * supersets. Lifts no longer on any day stay saved. Runs again only on a plan without per-day targets (e.g. reseeded).
 */
export async function applyFinalSplit(database: RepFuelDB = db): Promise<void> {
  await database.transaction('rw', database.exercises, database.plan, async () => {
    const days = await database.plan.toArray()
    if (days.some((d) => d.targets)) return
    const all = await database.exercises.toArray()
    try {
      // A copy of the plan as it was, in case anything needs to be put back by hand.
      localStorage.setItem('rf-plan-before-final', JSON.stringify({ at: new Date().toISOString(), days, exercises: all }))
    } catch { /* no storage (tests): fine */ }
    const now = Date.now()
    const first = new Map<string, { sets: number; reps: number }>()
    for (const d of FINAL_DAYS) for (const [id, sets, reps] of d.lifts) if (!first.has(id)) first.set(id, { sets, reps })
    const real = new Map<string, string>()
    const taken = new Set<string>()
    for (const l of FINAL_LIFTS) {
      const found = all.find((e) => e.id === l.id && !taken.has(e.id))
        ?? all.find((e) => !taken.has(e.id) && [l.name, ...(l.from ?? [])].some((n) => sameName(e.name, n)))
      const t = first.get(l.id)!
      if (found) {
        taken.add(found.id)
        real.set(l.id, found.id)
        const row = { ...found, name: l.name, sets: t.sets, reps: t.reps, updatedAt: now }
        if (!(row.weight > 0)) row.noWeight = true
        await database.exercises.put(row)
      } else {
        real.set(l.id, l.id)
        await database.exercises.put({ id: l.id, name: l.name, sets: t.sets, reps: t.reps, weight: 0, unit: 'kg', noWeight: true, updatedAt: now })
      }
    }
    for (const d of FINAL_DAYS) {
      const was = days.find((x) => x.id === d.id)
      const ids = d.lifts.map(([id]) => real.get(id)!)
      await database.plan.put({
        id: d.id, name: d.name, short: was?.short ?? d.short, order: was?.order ?? d.order, exerciseIds: ids,
        targets: Object.fromEntries(d.lifts.map(([id, sets, reps]) => [real.get(id)!, { sets, reps }])),
        supersets: (d.supersets ?? []).map(([a, b]) => [real.get(a)!, real.get(b)!] as [string, string]),
      })
    }
  })
}

/**
 * Once (13/12/2026): every day that has Cable Lateral Raises gets Lateral Raises Machine in its place, with that day's
 * sets x reps and superset. The machine keeps its own weight (empty until set at the gym). The cable lift stays saved.
 */
export async function swapToLateralMachine(database: RepFuelDB = db): Promise<void> {
  await database.transaction('rw', database.exercises, database.plan, database.meta, async () => {
    if ((await database.meta.get('lateralMachine'))?.value) return
    const all = await database.exercises.toArray()
    const cable = new Set(all.filter((e) => e.id === 'lateral-raise' || sameName(e.name, 'Cable Lateral Raises')).map((e) => e.id))
    const machine = all.find((e) => e.id === 'lateral-machine') ?? all.find((e) => sameName(e.name, 'Lateral Raises Machine'))
    const id = machine?.id ?? 'lateral-machine'
    const days = (await database.plan.toArray()).filter((d) => d.exerciseIds.some((x) => cable.has(x)))
    if (days.length && !machine) {
      await database.exercises.put({ id, name: 'Lateral Raises Machine', sets: 3, reps: 12, weight: 0, unit: 'kg', noWeight: true, updatedAt: Date.now() })
    }
    for (const d of days) {
      const had = d.exerciseIds.includes(id)
      const exerciseIds = d.exerciseIds.flatMap((x) => (cable.has(x) ? (had ? [] : [id]) : [x])).filter((x, i, a) => a.indexOf(x) === i)
      const targets = d.targets ? { ...d.targets } : undefined
      if (targets) {
        for (const c of cable) {
          if (targets[c] && !targets[id]) targets[id] = targets[c]
          delete targets[c]
        }
      }
      const supersets = d.supersets
        ?.map(([a, b]) => [cable.has(a) ? id : a, cable.has(b) ? id : b] as [string, string])
        .filter(([a, b]) => a !== b)
      await database.plan.put({ ...d, exerciseIds, ...(targets ? { targets } : null), ...(supersets ? { supersets } : null) })
    }
    await database.meta.put({ key: 'lateralMachine', value: 1 })
  })
}

/**
 * Once (14/12/2026): Push, Pull, Chest & Back and Shoulders & Arms get the 14/12 plan (Legs unchanged). Lifts already in
 * the app keep their id, weight and progress (renamed where the plan names them differently); new lifts start with no
 * weight. Each of those days gets its order, sets x reps and supersets. Lifts no longer on a day stay saved.
 */
export async function applyDec14Plan(database: RepFuelDB = db): Promise<void> {
  await database.transaction('rw', database.exercises, database.plan, database.meta, async () => {
    if ((await database.meta.get('planDec14'))?.value) return
    const days = await database.plan.toArray()
    const all = await database.exercises.toArray()
    try {
      localStorage.setItem('rf-plan-before-dec14', JSON.stringify({ at: new Date().toISOString(), days, exercises: all }))
    } catch { /* no storage (tests): fine */ }
    const now = Date.now()
    const lift = (id: string) => DEC14_LIFTS.find((l) => l.id === id) ?? FINAL_LIFTS.find((l) => l.id === id)!
    const first = new Map<string, { sets: number; reps: number }>()
    for (const d of DEC14_DAYS) for (const [id, sets, reps] of d.lifts) if (!first.has(id)) first.set(id, { sets, reps })
    const real = new Map<string, string>()
    const taken = new Set(first.keys())
    for (const [id, t] of first) {
      const l = lift(id)
      const found = all.find((e) => e.id === id)
        ?? all.find((e) => !taken.has(e.id) && [l.name, ...(l.from ?? [])].some((n) => sameName(e.name, n)))
      if (found) {
        taken.add(found.id)
        real.set(id, found.id)
        if (found.name !== l.name) await database.exercises.put({ ...found, name: l.name, updatedAt: now })
      } else {
        real.set(id, id)
        await database.exercises.put({ id, name: l.name, sets: t.sets, reps: t.reps, weight: 0, unit: 'kg', noWeight: true, updatedAt: now })
      }
    }
    for (const d of DEC14_DAYS) {
      const was = days.find((x) => x.id === d.id)
      if (!was) continue
      await database.plan.put({
        ...was,
        exerciseIds: d.lifts.map(([id]) => real.get(id)!),
        targets: Object.fromEntries(d.lifts.map(([id, sets, reps]) => [real.get(id)!, { sets, reps }])),
        supersets: (d.supersets ?? []).map(([a, b]) => [real.get(a)!, real.get(b)!] as [string, string]),
      })
    }
    await database.meta.put({ key: 'planDec14', value: 1 })
  })
}

/**
 * Once (13/12/2026): the training week runs Saturday to Friday instead of Monday to Sunday. The saved normal week and
 * every saved week are re-ordered so each date keeps its workout; nothing trained or logged changes.
 */
export async function moveToSaturdayWeeks(database: RepFuelDB = db, today: string = todayKey()): Promise<void> {
  await database.transaction('rw', database.weeks, database.settings, database.meta, async () => {
    if ((await database.meta.get('satWeek'))?.value) return
    const row = await database.settings.get('settings')
    const had = row?.value.trainingWeek
    const base = had ? monToSat(had) : DEFAULT_WEEK
    if (row && had) await database.settings.put({ key: 'settings', value: { ...row.value, trainingWeek: base } })
    const old = await database.weeks.toArray()
    if (old.length) {
      await database.weeks.bulkDelete(old.map((w) => w.week))
      await database.weeks.bulkPut(toSatWeeks(old, base, today))
    }
    await database.meta.put({ key: 'satWeek', value: 1 })
  })
}
