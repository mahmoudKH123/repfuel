import type { Exercise, PlanDay } from './types'

/** Plan copied from the Apple Notes workout days (13/11/2026). Shared lifts use the lower numbers. */
type Seed = Omit<Exercise, 'updatedAt'>
const x = (id: string, name: string, sets: number, reps: number, weight: number, extra: Partial<Seed> = {}): Seed =>
  ({ id, name, sets, reps, weight, unit: 'kg', ...extra })

export const SEED_EXERCISES: Seed[] = [
  x('incline-smith', 'Incline Smith Barbell Press', 3, 10, 25, { next: { weight: 30, reps: 8 } }),
  x('shoulder-press', 'Shoulder Press Machine', 3, 10, 55, { next: { weight: 60, reps: 8 } }),
  x('chest-fly', 'Chest Fly', 2, 10, 60),
  x('converging-press', 'Converging Chest Press', 2, 10, 40),
  x('lateral-raise', 'Cable Lateral Raises', 3, 12, 15, { next: { weight: 20, reps: 8 } }),
  x('v-tricep', 'V Tricep Overhead', 3, 12, 60, { next: { weight: 65, reps: 10 } }),
  x('tricep-pushdown', 'Unilateral Tricep Pushdown', 3, 10, 35, { next: { weight: 40, reps: 8 } }),
  x('reverse-curl', 'Cable Reverse Curls', 3, 12, 45),
  x('wrist-curl', 'Cable Wrist Curls', 3, 20, 55, { dropWeight: 30 }),
  x('lat-pulldown', 'Wide Grip Lat Pulldown', 3, 10, 70, { next: { weight: 75, reps: 8 } }),
  x('tbar-row', 'T-Bar Cable Rows', 3, 10, 40),
  x('vbar-row', 'V-Bar Cable Rows', 3, 10, 60),
  x('lat-pullover', 'Cable Lat Pullover', 3, 10, 45),
  x('rear-delt', 'Rear Delt Cable Fly', 3, 12, 15, { next: { weight: 20, reps: 8 } }),
  x('kelso-shrug', 'Kelso Shrugs', 3, 10, 40),
  x('bicep-curl', 'Machine Bicep Curls', 3, 10, 30, { next: { weight: 35, reps: 8 } }),
  x('preacher-curl', 'Machine Preacher Curls', 3, 10, 30, { next: { weight: 35, reps: 8 } }),
  x('hammer-curl', 'Cable Rope Hammer Curls', 3, 10, 35),
  x('hip-thrust', 'Hip Thrusts', 3, 12, 40, { next: { weight: 45, reps: 10 } }),
  x('leg-press', 'Leg Press', 3, 12, 55),
  x('leg-curl', 'Seated Leg Curl', 3, 10, 70),
  x('leg-ext', 'Leg Extensions', 3, 12, 155, { unit: 'lbs' }),
  x('back-ext', 'Weighted Back Extensions', 3, 12, 15),
  x('adductor', 'Internal Abductors', 3, 10, 44),
  x('abductor', 'External Abductors', 3, 10, 52),
  x('calf-raise', 'Calf Raises', 3, 20, 55),
  x('incline-crunch', 'Weighted Incline Crunches', 3, 0, 10),
]

export const SEED_PLAN: PlanDay[] = [
  { id: 'push', name: 'Push Day', short: 'Push', order: 0, exerciseIds: ['incline-smith', 'shoulder-press', 'chest-fly', 'converging-press', 'lateral-raise', 'v-tricep', 'tricep-pushdown', 'reverse-curl', 'wrist-curl'] },
  { id: 'pull', name: 'Pull Day', short: 'Pull', order: 1, exerciseIds: ['lat-pulldown', 'tbar-row', 'vbar-row', 'lat-pullover', 'rear-delt', 'kelso-shrug', 'bicep-curl', 'preacher-curl', 'hammer-curl'] },
  { id: 'legs', name: 'Leg Day', short: 'Legs', order: 2, exerciseIds: ['hip-thrust', 'leg-press', 'leg-curl', 'leg-ext', 'back-ext', 'adductor', 'abductor', 'calf-raise', 'incline-crunch'] },
  { id: 'chestback', name: 'Chest & Back', short: 'C&B', order: 3, exerciseIds: ['incline-smith', 'chest-fly', 'converging-press', 'lat-pulldown', 'tbar-row', 'vbar-row', 'lat-pullover', 'kelso-shrug', 'reverse-curl'] },
  { id: 'arms', name: 'Arms & Shoulders', short: 'Arms', order: 4, exerciseIds: ['shoulder-press', 'lateral-raise', 'rear-delt', 'v-tricep', 'tricep-pushdown', 'bicep-curl', 'preacher-curl', 'hammer-curl', 'wrist-curl'] },
]

/* ---------- Final split (13/12/2026) ---------- */

type FinalLift = { id: string; name: string; from?: string[] }

/**
 * Every lift in the final split. `from`: the lift it replaces under a new name (same exercise, so its weight and
 * progress carry over). A lift that matches nothing is new and starts with no weight.
 */
export const FINAL_LIFTS: FinalLift[] = [
  { id: 'incline-chest-machine', name: 'Incline Chest Press Machine' },
  { id: 'converging-press', name: 'Converging Chest Press' },
  { id: 'chest-fly', name: 'Chest Fly' },
  { id: 'lateral-machine', name: 'Lateral Raises Machine' },
  { id: 'ez-overhead', name: 'EZ Bar Tricep Overhead' },
  { id: 'tricep-machine', name: 'Tricep Pushdown Machine' },
  { id: 'abs-crunch', name: 'Abs Crunch Machine' },
  { id: 'wrist-curl', name: 'Cable Wrist Curls' },
  { id: 'lat-pulldown', name: 'Wide Grip Lat Pulldown' },
  { id: 'vbar-row', name: 'V-Bar Seated Rows' },
  { id: 'lat-pullover', name: 'Cable Lat Pullover' },
  { id: 'rear-delt', name: 'Rear Delt Cable Fly' },
  { id: 'preacher-curl', name: 'Machine Preacher Curls' },
  { id: 'hammer-curl', name: 'Cable Rope Hammer Curls' },
  { id: 'leg-press', name: 'Leg Press' },
  { id: 'leg-curl', name: 'Seated Leg Curl' },
  { id: 'hip-thrust', name: 'Hip Thrusts' },
  { id: 'leg-ext', name: 'Leg Extensions' },
  { id: 'back-ext', name: 'Weighted Back Extension' },
  { id: 'adductor', name: 'Hip Adduction Machine', from: ['Internal Abductors'] },
  { id: 'abductor', name: 'Hip Abduction Machine', from: ['External Abductors'] },
  { id: 'calf-raise', name: 'Calf Raises' },
  { id: 'incline-crunch', name: 'Weighted Incline Crunch Machine' },
  { id: 'tbar-row', name: 'T-Bar Cable Rows' },
  { id: 'vbar-pulldown', name: 'V-Bar Lat Pulldown' },
  { id: 'kelso-shrug', name: 'Kelso Shrugs' },
  { id: 'back-ext-machine', name: 'Back Extension Machine' },
  { id: 'reverse-curl', name: 'Cable Reverse Curls' },
  { id: 'shoulder-press', name: 'Shoulder Press Machine' },
  { id: 'ez-curl', name: 'EZ Bar Curl' },
  { id: 'bicep-curl', name: 'Machine Bicep Curl' },
  { id: 'tricep-pushdown', name: 'Unilateral Triceps Pushdown' },
]

type FinalDay = { id: string; name: string; short: string; order: number; lifts: [string, number, number][]; supersets?: [string, string][] }

/** The five days: lift id, sets, reps. */
export const FINAL_DAYS: FinalDay[] = [
  { id: 'push', name: 'Push Day', short: 'Push', order: 0, lifts: [
    ['incline-chest-machine', 3, 10], ['converging-press', 3, 10], ['chest-fly', 2, 10], ['lateral-machine', 4, 12],
    ['ez-overhead', 3, 12], ['tricep-machine', 3, 10], ['abs-crunch', 3, 12], ['wrist-curl', 3, 12]] },
  { id: 'pull', name: 'Pull Day', short: 'Pull', order: 1, lifts: [
    ['lat-pulldown', 4, 10], ['vbar-row', 3, 10], ['lat-pullover', 3, 10], ['rear-delt', 4, 12],
    ['lateral-machine', 3, 12], ['preacher-curl', 3, 10], ['hammer-curl', 3, 12], ['abs-crunch', 3, 12]] },
  { id: 'legs', name: 'Leg Day', short: 'Legs', order: 2, lifts: [
    ['leg-press', 4, 10], ['leg-curl', 4, 10], ['hip-thrust', 3, 12], ['leg-ext', 3, 10], ['back-ext', 3, 10],
    ['adductor', 3, 10], ['abductor', 3, 10], ['calf-raise', 4, 12], ['incline-crunch', 3, 12]],
    supersets: [['adductor', 'abductor']] },
  { id: 'chestback', name: 'Chest & Back', short: 'C&B', order: 3, lifts: [
    ['converging-press', 3, 10], ['tbar-row', 3, 10], ['incline-chest-machine', 3, 10], ['vbar-pulldown', 3, 10],
    ['kelso-shrug', 3, 10], ['chest-fly', 2, 12], ['back-ext-machine', 3, 12], ['reverse-curl', 3, 12]] },
  { id: 'arms', name: 'Shoulders & Arms', short: 'Arms', order: 4, lifts: [
    ['shoulder-press', 3, 10], ['lateral-machine', 4, 12], ['rear-delt', 4, 12], ['ez-overhead', 3, 12], ['ez-curl', 3, 12],
    ['bicep-curl', 3, 12], ['tricep-pushdown', 3, 12], ['wrist-curl', 3, 12]],
    supersets: [['ez-overhead', 'ez-curl']] },
]

/** Names compared loosely: case, spaces, dashes and a plural s don't matter. */
export const sameName = (a: string, b: string) => {
  const k = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '').replace(/s$/, '')
  return k(a) === k(b)
}

/* ---------- Plan update (14/12/2026) ---------- */

/**
 * Lifts the 14/12 plan names differently, or adds. `from`: the lift it is, under its old name, so weight and progress
 * carry over. Every other lift keeps its FINAL_LIFTS name.
 */
export const DEC14_LIFTS: FinalLift[] = [
  { id: 'tbar-row', name: 'Upper Back Row', from: ['T-Bar Cable Rows'] },
  { id: 'wrist-curl', name: 'Straight Bar Wrist Curl', from: ['Cable Wrist Curls'] },
  { id: 'reverse-curl', name: 'Reverse Curls', from: ['Cable Reverse Curls'] },
  { id: 'reverse-wrist-curl', name: 'Reverse Wrist Curl' },
]

/** The four upper days of the 14/12 plan (Legs is unchanged): lift id, sets, reps. */
export const DEC14_DAYS: Omit<FinalDay, 'name' | 'short' | 'order'>[] = [
  { id: 'push', lifts: [
    ['incline-chest-machine', 3, 10], ['converging-press', 3, 10], ['chest-fly', 2, 10], ['lateral-machine', 4, 12],
    ['ez-overhead', 3, 12], ['tricep-machine', 3, 10], ['wrist-curl', 3, 15], ['abs-crunch', 3, 12]] },
  { id: 'pull', lifts: [
    ['lat-pulldown', 4, 10], ['tbar-row', 3, 10], ['kelso-shrug', 3, 10], ['vbar-row', 3, 10], ['lat-pullover', 3, 10],
    ['lateral-machine', 3, 12], ['rear-delt', 4, 12], ['preacher-curl', 3, 10], ['hammer-curl', 3, 12]],
    supersets: [['tbar-row', 'kelso-shrug']] },
  { id: 'chestback', lifts: [
    ['converging-press', 3, 10], ['tbar-row', 3, 10], ['kelso-shrug', 3, 10], ['incline-chest-machine', 3, 10],
    ['vbar-pulldown', 3, 10], ['chest-fly', 2, 12], ['lat-pullover', 3, 10], ['back-ext-machine', 3, 12],
    ['reverse-curl', 3, 12], ['reverse-wrist-curl', 3, 12]],
    supersets: [['tbar-row', 'kelso-shrug'], ['reverse-curl', 'reverse-wrist-curl']] },
  { id: 'arms', lifts: [
    ['shoulder-press', 3, 10], ['lateral-machine', 4, 12], ['rear-delt', 4, 12], ['ez-overhead', 3, 12], ['ez-curl', 3, 12],
    ['bicep-curl', 3, 12], ['tricep-pushdown', 3, 12], ['wrist-curl', 3, 15], ['abs-crunch', 3, 12]],
    supersets: [['ez-overhead', 'ez-curl']] },
]
