import type { Life } from '../logic/day'

export type Unit = 'serving' | 'g' | 'ml' | 'spray'
export type FoodCategory = 'branded' | 'home' | 'combo' | 'restaurant' | 'custom'
export type DayType = 'training' | 'rest'

export interface Macros {
  kcal: number
  protein: number
  carbs: number
  fat: number
}

/** A saved food. Macros are for `baseAmount` of `unit` (e.g. 100 g, or 1 serving). */
export interface Food extends Macros {
  id?: number
  /** Stable key for foods that came from the built-in seed list, so later seed updates can find them. */
  seedKey?: string
  name: string
  category: FoodCategory
  baseAmount: number
  unit: Unit
  /** Human description of the base amount, e.g. "180g cup". */
  servingLabel?: string
  estimate: boolean
  needsReview?: boolean
  note?: string
  /** The picture you picked: a ready one (logic/foodArt.ts) or 'pack' for the plain pack. Unset = found from the name. */
  pic?: string
  /** Your own photo of it (240 px square, data URL). Wins over any ready picture. */
  photo?: string
  archived?: 0 | 1
  createdAt: number
  updatedAt: number
}

/** A logged item. Macros are a snapshot, so editing a food later never rewrites history. */
export interface Entry extends Macros {
  id?: number
  /** Local date, YYYY-MM-DD */
  date: string
  foodId?: number
  name: string
  amount: number
  unit: Unit
  estimate: boolean
  createdAt: number
}

/** Only stored when a day's type differs from the default schedule. */
export interface DayOverride {
  date: string
  type: DayType
}

export interface WeightLog {
  date: string
  kg: number
}

export interface Settings {
  targets: Record<DayType, Macros>
  /** JS weekday numbers (0 = Sunday) that are rest days by default. */
  defaultRestDays: number[]
  referenceWeightKg: number
  /** Name shown in the greeting. */
  name?: string
  /** Normal Sat..Fri training week (plan day ids or 'rest'); new weeks start from it. */
  trainingWeek?: string[]
  /** Water to drink a day, in ml (4 L if never set). */
  waterGoalMl?: number
  /** Profile picture: a photo (data URL) or a built-in avatar id; the initial shows when unset. */
  avatar?: string
  /** The photo behind a photo avatar (at most 1280 px) and how it was framed, so it can be adjusted again. */
  avatarPhoto?: AvatarPhoto
  /** Train page: tick each set and get a rest timer between sets (off = one check per exercise). */
  setTracking?: boolean
  /** Default rest between sets, in seconds (90 if never set). */
  restSec?: number
  /** A push notification when a rest ends, so the phone buzzes even when locked (ui/restPush.ts). Off unless switched on. */
  restNotify?: boolean
  /** Profile: used with your latest weigh-in to suggest water a day (logic/water.ts). */
  gender?: Gender
  activity?: Activity
  /** Water goal follows the suggestion (updates with your weight); off once you type your own amount. */
  waterAuto?: boolean
  /** My day: your work, sleep, gym and meals (logic/day.ts). Unset until you've answered the first questions. */
  life?: Life
}

export type Gender = 'male' | 'female'
export type Activity = 'light' | 'moderate' | 'active' | 'very'

/** u, v: centre of the kept circle as a share of the photo's width and height; zoom 1 = the circle just fits. */
export interface AvatarPhoto { src: string; u: number; v: number; zoom: number }

export interface SettingRow {
  key: 'settings'
  value: Settings
}

/* ---------- Training ---------- */

export type WeightUnit = 'kg' | 'lbs'

/** One set you did: the weight in the lift's own unit (0 = no weight set yet) and the reps you got (0 = to failure). */
export interface LoggedSet {
  w: number
  r: number
}

/** One lift. Shared by every plan day that lists it, so progress shows everywhere. */
export interface Exercise {
  id: string
  name: string
  sets: number
  /** Target reps per set; 0 means "to failure". */
  reps: number
  weight: number
  unit: WeightUnit
  /** Second weight for drop sets, e.g. wrist curls 55 then 30. */
  dropWeight?: number
  /** Rest between sets for this lift, in seconds; unset = the default from Settings. */
  restSec?: number
  /** No weight known yet (a new lift): shown empty until you set one at the gym. Cleared on the first weight saved. */
  noWeight?: boolean
  updatedAt: number
}

export interface PlanDay {
  id: string
  name: string
  short: string
  order: number
  exerciseIds: string[]
  /** Sets x reps for each lift on this day (a lift shared by two days can differ per day). Unset = the lift's own. */
  targets?: Record<string, { sets: number; reps: number }>
  /** Pairs done as a superset on this day: A then B with no rest, rest after B. */
  supersets?: [string, string][]
}

/** One row per calendar day you opened a workout on. */
export interface TrainSession {
  date: string
  /** Plan day id that was trained. */
  dayId: string
  done: string[]
  /** Sets ticked so far per exercise id. */
  sets?: Record<string, number>
  /** What you got in each of those sets, in order (from 24/12/2026). Moving up is worked out from this (logic/train.ts). */
  log?: Record<string, LoggedSet[]>
  /** Lifts that were ready for more weight, but you said not now. */
  stay?: string[]
  /** Picked in the middle of the lift: the weight it gets once its last set is in (or the next day, if that set never came). */
  up?: Record<string, number>
  finishedAt?: number
  /** Another workout started the same day, before you switched: kept whole, and back as it was if you switch back. */
  other?: Omit<TrainSession, 'date' | 'other'>[]
}

/** One Saturday-to-Friday week of the training schedule (created on first open, reshuffled on skips). */
export interface WeekPlan {
  /** Saturday, YYYY-MM-DD */
  week: string
  /** First day the app tracked this week; workouts before it are not owed. */
  startedOn: string
  /** Sat..Fri: plan day id or 'rest'. */
  days: string[]
  /** Workouts to fit into this week. */
  owed: string[]
  /** Workouts skipped this week after you confirmed. */
  dropped: string[]
  /** Day indexes you said you can't train. */
  blocked: number[]
  /** Day indexes already handled as missed (so they're not reshuffled twice). */
  missed: number[]
  /** You chose to sort out an overflow yourself; don't ask again this week. */
  declined?: boolean
}

/** Water drunk on a day. `sips` keeps each add in order so the last one can be undone. */
export interface WaterLog {
  date: string
  ml: number
  sips: number[]
}

/** The weekly check-in report (Sat → Fri). Only the current week is kept; older ones are removed once a new week starts. */
export interface WeeklyReport {
  /** Saturday the week starts on, YYYY-MM-DD */
  week: string
  /** Progress photos (JPEG data URLs, at most 1280 px). */
  photos: Partial<Record<ReportPhoto, string>>
  /** The diet followed this week, pasted as text. */
  oldDiet: string
  /** Leave the old diet out of the export (unset = included). */
  dietHidden?: boolean
  /** When the report was last exported (shared or saved); hides the report-day reminder. */
  exportedAt?: number
  /** Report-day reminder on Today closed by hand. */
  reminderOff?: boolean
  /** Days you woke up after 7-8 hours of sleep. */
  sleep: string[]
  /** Days you did cardio (10 min stair master, level 8). */
  cardio: string[]
  /** Per day: weighed after the toilet (true) or not. The weights themselves are the normal weigh-ins. */
  toilet: Record<string, boolean>
  /** Questions for the coach. */
  questions: string[]
  updatedAt: number
}

export type ReportPhoto = 'front' | 'side' | 'back'
