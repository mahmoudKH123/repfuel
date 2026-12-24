import { db, type RepFuelDB } from './db'
import type { DayOverride, Entry, Exercise, Food, PlanDay, SettingRow, TrainSession, WaterLog, WeekPlan, WeeklyReport, WeightLog } from './types'
import type { DayChange } from '../logic/day'
import { monToSat } from '../logic/schedule'

export const BACKUP_APP = 'repfuel'
/** 2 (23/12/2026): also has training and the weekly report. An older app refuses a newer file instead of losing them. */
export const BACKUP_SCHEMA = 2

export interface Backup {
  app: typeof BACKUP_APP
  schema: number
  exportedAt: string
  foods: Food[]
  entries: Entry[]
  days: DayOverride[]
  weights: WeightLog[]
  settings: SettingRow[]
  meta: { key: string; value: number }[]
  /** Added later; older backups don't have these. A list a file doesn't have is left as it is on the phone. */
  water?: WaterLog[]
  exercises?: Exercise[]
  plan?: PlanDay[]
  sessions?: TrainSession[]
  weeks?: WeekPlan[]
  reports?: WeeklyReport[]
  changes?: DayChange[]
}

const NEEDED = ['foods', 'entries', 'days', 'weights', 'settings', 'meta'] as const
const ADDED = ['water', 'exercises', 'plan', 'sessions', 'weeks', 'reports', 'changes'] as const
const TRAINING = ['exercises', 'plan', 'sessions', 'weeks'] as const
/** One-time changes to the training plan that already ran on this phone (db.ts). They go with the plan. */
const TRAINING_FLAGS = ['workoutSeed', 'lateralMachine', 'planDec14']

/** True when the file has the whole training part: the lifts, the plan, every workout done and the weeks. */
export const hasTraining = (b: Backup) => TRAINING.every((k) => Array.isArray(b[k]))

export async function exportBackup(database: RepFuelDB = db): Promise<Backup> {
  return database.transaction('r', database.tables, async () => ({
    app: BACKUP_APP,
    schema: BACKUP_SCHEMA,
    exportedAt: new Date().toISOString(),
    foods: await database.foods.toArray(),
    entries: await database.entries.toArray(),
    days: await database.days.toArray(),
    weights: await database.weights.toArray(),
    settings: await database.settings.toArray(),
    meta: await database.meta.toArray(),
    water: await database.water.toArray(),
    exercises: await database.exercises.toArray(),
    plan: await database.plan.toArray(),
    sessions: await database.sessions.toArray(),
    weeks: await database.weeks.toArray(),
    reports: await database.reports.toArray(),
    changes: await database.changes.toArray(),
  }))
}

export function parseBackup(text: string): Backup {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error("This file isn't a RepFuel backup. Choose a .json file exported from RepFuel.")
  }
  const b = data as Partial<Backup>
  if (b?.app !== BACKUP_APP) throw new Error("This file isn't a RepFuel backup. Choose a .json file exported from RepFuel.")
  if (typeof b.schema !== 'number' || b.schema > BACKUP_SCHEMA) throw new Error('This backup is from a newer version of RepFuel. Update the app, then import again.')
  for (const k of NEEDED) {
    if (!Array.isArray(b[k])) throw new Error(`This backup is missing its ${k} list, so it can't be imported.`)
  }
  for (const k of ADDED) {
    if (b[k] !== undefined && !Array.isArray(b[k])) throw new Error(`The ${k} list in this backup is damaged, so it can't be imported.`)
  }
  return b as Backup
}

/**
 * Replaces what the file has, all-or-nothing. A list the file doesn't have (files made before 23/12/2026 have no
 * training or report, the oldest no water) is left alone: importing an old backup never deletes it.
 */
export async function restoreBackup(backup: Backup, database: RepFuelDB = db): Promise<void> {
  const training = hasTraining(backup)
  await database.transaction('rw', database.tables, async () => {
    const keep = training ? [] : (await database.meta.bulkGet([...TRAINING_FLAGS, 'satWeek'])).filter((m) => m !== undefined)
    const put = async (name: (typeof NEEDED)[number] | (typeof ADDED)[number], rows: unknown[]) => {
      const t = database.table(name)
      await t.clear()
      await t.bulkPut(rows)
    }
    for (const k of NEEDED) await put(k, backup[k])
    for (const k of ADDED) {
      if (!backup[k] || (!training && (TRAINING as readonly string[]).includes(k))) continue
      await put(k, backup[k])
    }
    if (training) return
    // The plan on this phone stays, so what was already done to it must not run again.
    await database.meta.bulkPut(keep)
    // A file from before the Saturday week (13/12/2026) has its normal week Monday first, while the weeks here are already
    // moved: turn only the file's own part round.
    const row = await database.settings.get('settings')
    if (keep.some((m) => m.key === 'satWeek' && m.value) && row?.value.trainingWeek && !backup.meta.some((m) => m.key === 'satWeek' && m.value)) {
      await database.settings.put({ key: 'settings', value: { ...row.value, trainingWeek: monToSat(row.value.trainingWeek) } })
    }
  })
}
