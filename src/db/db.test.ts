import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { RepFuelDB, ensureSeeded, moveToSaturdayWeeks } from './db'
import { REMOVED_SEED_KEYS, SEED_FOODS } from './seedFoods'
import { exportBackup, parseBackup, restoreBackup } from './backup'

let n = 0
let database: RepFuelDB
beforeEach(() => {
  database = new RepFuelDB(`test-${n++}`)
})

describe('database', () => {
  it('seeds the food list and default settings once', async () => {
    await ensureSeeded(database)
    await ensureSeeded(database)
    expect(await database.foods.count()).toBe(SEED_FOODS.length)
    expect((await database.settings.get('settings'))?.value.targets.training.kcal).toBe(2400)
  })

  it('does not bring back an archived food', async () => {
    await ensureSeeded(database)
    const tuna = await database.foods.where('seedKey').equals('sunshine-tuna').first()
    await database.foods.update(tuna!.id!, { archived: 1 })
    await database.meta.put({ key: 'seedVersion', value: 0 })
    await ensureSeeded(database)
    expect(await database.foods.where('seedKey').equals('sunshine-tuna').count()).toBe(1)
  })

  it('hides removed built-in foods on existing installs, but keeps ones the user edited', async () => {
    const now = 1
    const old = (seedKey: string, updatedAt: number) => ({
      seedKey, name: seedKey, category: 'branded' as const, baseAmount: 1, unit: 'serving' as const,
      kcal: 1, protein: 1, carbs: 1, fat: 1, estimate: false, archived: 0 as const, createdAt: now, updatedAt,
    })
    // Simulate a phone that installed the v1 list, then the user fixed the pesto sandwich themselves.
    await database.foods.bulkAdd([old('reef-protein-bread', now), old('bf-pesto-chicken', 5)])
    await database.meta.put({ key: 'seedVersion', value: 1 })
    await ensureSeeded(database)
    expect((await database.foods.where('seedKey').equals('reef-protein-bread').first())?.archived).toBe(1)
    expect((await database.foods.where('seedKey').equals('bf-pesto-chicken').first())?.archived).toBe(0)
    expect(SEED_FOODS.some((s) => REMOVED_SEED_KEYS.includes(s.seedKey))).toBe(false)
  })

  it('round-trips a backup', async () => {
    await ensureSeeded(database)
    await database.entries.add({ date: '2026-11-12', name: 'Shake', amount: 1, unit: 'serving', estimate: false, createdAt: 1, kcal: 194, protein: 31, carbs: 14, fat: 2 })
    await database.weights.put({ date: '2026-11-12', kg: 74.6 })
    const json = JSON.stringify(await exportBackup(database))

    const other = new RepFuelDB(`test-${n++}`)
    await restoreBackup(parseBackup(json), other)
    expect(await other.entries.count()).toBe(1)
    expect(await other.foods.count()).toBe(SEED_FOODS.length)
    expect((await other.weights.get('2026-11-12'))?.kg).toBe(74.6)
  })

  /** A phone with food, training, water and a report on it. */
  const full = async (d: RepFuelDB, tag: string) => {
    await ensureSeeded(d)
    await d.entries.add({ date: '2026-12-20', name: `Lunch ${tag}`, amount: 1, unit: 'serving', estimate: false, createdAt: 1, kcal: 600, protein: 40, carbs: 60, fat: 20 })
    await d.exercises.update((await d.exercises.toCollection().first())!.id, { weight: tag === 'a' ? 62.5 : 80, noWeight: false })
    await d.plan.update('legs', { name: `Legs ${tag}` })
    await d.sessions.put({ date: '2026-12-21', dayId: 'legs', done: ['adductor'], sets: { adductor: 3 }, finishedAt: 5 })
    await d.weeks.put({ week: '2026-12-19', startedOn: '2026-12-19', days: ['push', 'rest', 'legs', 'pull', 'rest', 'arms', 'rest'], owed: [tag], dropped: [], blocked: [], missed: [] })
    await d.water.put({ date: '2026-12-21', ml: 2500, sips: [500, 2000] })
    await d.reports.put({ week: '2026-12-19', photos: { front: 'data:image/jpeg;base64,AAAA' }, oldDiet: tag, sleep: [], cardio: [], toilet: {}, questions: ['q'], updatedAt: 1 })
    await d.changes.put({ date: '2026-12-21', change: { workEnd: tag === 'a' ? 1140 : 1200 }, at: 900, before: [{ id: 'wake', start: 420, end: 420, name: 'Wake up' }] })
  }
  const everything = async (d: RepFuelDB) => Object.fromEntries(await Promise.all(d.tables.map(async (t) => [t.name, await t.toArray()])))

  it('a backup has every table and brings every row back exactly', async () => {
    await full(database, 'a')
    const before = await everything(database)
    const file = JSON.stringify(await exportBackup(database))
    // Every table the app has must be in the file, so a table added later can't be forgotten.
    for (const t of database.tables) expect(Object.keys(JSON.parse(file))).toContain(t.name)
    const other = new RepFuelDB(`test-${n++}`)
    await full(other, 'b')
    await restoreBackup(parseBackup(file), other)
    expect(await everything(other)).toEqual(before)
    // The next launch changes nothing in it.
    await ensureSeeded(other)
    expect(await everything(other)).toEqual(before)
  })

  it('an old backup without training leaves the training, water and report on the phone', async () => {
    await full(database, 'a')
    const { exercises, plan, sessions, weeks, reports, water, ...old } = await exportBackup(database)
    expect([exercises, plan, sessions, weeks, reports, water].every((x) => x!.length)).toBe(true)
    const phone = new RepFuelDB(`test-${n++}`)
    await full(phone, 'b')
    const before = await everything(phone)
    // Made before 13/12/2026: none of the one-time plan changes had run, and the week started on Monday.
    const trainingWeek = ['push', 'pull', 'rest', 'legs', 'chestback', 'arms', 'rest']
    const file = {
      ...old, schema: 1, meta: [{ key: 'seedVersion', value: 1 }],
      settings: [{ key: 'settings' as const, value: { ...old.settings[0].value, trainingWeek } }],
    }
    await restoreBackup(parseBackup(JSON.stringify(file)), phone)
    await ensureSeeded(phone)
    const after = await everything(phone)
    for (const t of ['exercises', 'plan', 'sessions', 'weeks', 'reports', 'water']) expect(after[t]).toEqual(before[t])
    expect(after.entries).toEqual(old.entries)
    // Same workout on the same weekday, now counted from Saturday.
    expect((await phone.settings.get('settings'))?.value.trainingWeek).toEqual(['arms', 'rest', 'push', 'pull', 'rest', 'legs', 'chestback'])
  })

  it('refuses a damaged list and changes nothing', async () => {
    await full(database, 'a')
    const before = await everything(database)
    const file = await exportBackup(database)
    expect(() => parseBackup(JSON.stringify({ ...file, sessions: 'oops' }))).toThrow(/sessions list/)
    await expect(restoreBackup({ ...file, sessions: [{ nope: 1 } as never] }, database)).rejects.toThrow()
    expect(await everything(database)).toEqual(before)
  })

  it('rejects files that are not backups', () => {
    expect(() => parseBackup('{"hello":1}')).toThrow(/isn't a RepFuel backup/)
    expect(() => parseBackup('nope')).toThrow(/isn't a RepFuel backup/)
  })
})

describe('final split', () => {
  it('keeps weights of lifts already in the app, renames, and starts new lifts with no weight', async () => {
    await ensureSeeded(database)
    const arms = await database.plan.get('arms')
    expect(arms?.name).toBe('Shoulders & Arms')
    expect(arms?.supersets).toEqual([['ez-overhead', 'ez-curl']])
    expect(arms?.targets?.['lateral-machine']).toEqual({ sets: 4, reps: 12 })
    expect((await database.plan.get('pull'))?.targets?.['lateral-machine']).toEqual({ sets: 3, reps: 12 })
    const legs = await database.plan.get('legs')
    expect(legs?.supersets).toEqual([['adductor', 'abductor']])
    // Same exercise, new name: weight kept.
    const add = await database.exercises.get('adductor')
    expect([add?.name, add?.weight, add?.noWeight]).toEqual(['Hip Adduction Machine', 44, undefined])
    expect((await database.exercises.get('bicep-curl'))?.name).toBe('Machine Bicep Curl')
    // New lift: empty weight.
    const curl = await database.exercises.get('ez-curl')
    expect([curl?.weight, curl?.noWeight]).toEqual([0, true])
    // Old lift no longer on a day is still saved.
    expect(await database.exercises.get('incline-smith')).toBeTruthy()
    expect((await database.plan.get('push'))?.exerciseIds).not.toContain('incline-smith')
  })

  it('runs once: later edits stay', async () => {
    await ensureSeeded(database)
    await database.plan.update('arms', { supersets: [] })
    await ensureSeeded(database)
    expect((await database.plan.get('arms'))?.supersets).toEqual([])
  })

  it('puts the lateral raise machine in place of cable lateral raises on a plan that already had the final split', async () => {
    await ensureSeeded(database)
    // A phone that got the final split before the swap: cable raises on Pull (2nd of 2) and Arms.
    await database.exercises.put({ id: 'lateral-raise', name: 'Cable Lateral Raises', sets: 3, reps: 12, weight: 15, unit: 'kg', updatedAt: 0 })
    await database.plan.update('pull', { exerciseIds: ['lat-pulldown', 'lateral-raise', 'rear-delt'], targets: { 'lateral-raise': { sets: 3, reps: 12 } } })
    await database.plan.update('arms', { exerciseIds: ['shoulder-press', 'lateral-raise'], supersets: [['shoulder-press', 'lateral-raise']] })
    await database.meta.delete('lateralMachine')
    await ensureSeeded(database)
    const pull = await database.plan.get('pull')
    expect(pull?.exerciseIds).toEqual(['lat-pulldown', 'lateral-machine', 'rear-delt'])
    expect(pull?.targets).toEqual({ 'lateral-machine': { sets: 3, reps: 12 } })
    expect((await database.plan.get('arms'))?.supersets).toEqual([['shoulder-press', 'lateral-machine']])
    const m = await database.exercises.get('lateral-machine')
    expect([m?.weight, m?.noWeight]).toEqual([0, true])
    expect((await database.exercises.get('lateral-raise'))?.weight).toBe(15)
    // Runs once: putting the cable raises back by hand stays.
    await database.plan.update('pull', { exerciseIds: ['lateral-raise'] })
    await ensureSeeded(database)
    expect((await database.plan.get('pull'))?.exerciseIds).toEqual(['lateral-raise'])
  })

  it('reuses a lift you added yourself with the same name', async () => {
    await database.exercises.put({ id: 'custom-x', name: 'ez bar curl', sets: 3, reps: 10, weight: 22.5, unit: 'kg', updatedAt: 0 })
    await ensureSeeded(database)
    const arms = await database.plan.get('arms')
    expect(arms?.exerciseIds).toContain('custom-x')
    expect(arms?.supersets).toEqual([['ez-overhead', 'custom-x']])
    expect((await database.exercises.get('custom-x'))?.weight).toBe(22.5)
  })

  it('applies the 14/12 plan once: renames keep weight, new lift empty, legs untouched', async () => {
    await ensureSeeded(database)
    const pull = await database.plan.get('pull')
    expect(pull?.exerciseIds).toEqual(['lat-pulldown', 'tbar-row', 'kelso-shrug', 'vbar-row', 'lat-pullover', 'lateral-machine', 'rear-delt', 'preacher-curl', 'hammer-curl'])
    expect(pull?.supersets).toEqual([['tbar-row', 'kelso-shrug']])
    const cb = await database.plan.get('chestback')
    expect(cb?.supersets).toEqual([['tbar-row', 'kelso-shrug'], ['reverse-curl', 'reverse-wrist-curl']])
    expect(cb?.exerciseIds).toContain('lat-pullover')
    expect((await database.plan.get('push'))?.exerciseIds.slice(-2)).toEqual(['wrist-curl', 'abs-crunch'])
    expect((await database.plan.get('arms'))?.targets?.['abs-crunch']).toEqual({ sets: 3, reps: 12 })
    expect((await database.plan.get('arms'))?.targets?.['wrist-curl']).toEqual({ sets: 3, reps: 15 })
    const row = await database.exercises.get('tbar-row')
    expect([row?.name, row?.weight]).toEqual(['Upper Back Row', 40])
    const wrist = await database.exercises.get('wrist-curl')
    expect([wrist?.name, wrist?.weight]).toEqual(['Straight Bar Wrist Curl', 55])
    const rw = await database.exercises.get('reverse-wrist-curl')
    expect([rw?.weight, rw?.noWeight]).toEqual([0, true])
    expect((await database.plan.get('legs'))?.supersets).toEqual([['adductor', 'abductor']])
    for (const d of await database.plan.toArray()) {
      const sets = d.exerciseIds.reduce((n, id) => n + d.targets![id].sets, 0)
      expect(sets, d.id).toBe({ push: 24, pull: 29, legs: 30, chestback: 29, arms: 29 }[d.id])
    }
    // Runs once.
    await database.plan.update('pull', { supersets: [] })
    await ensureSeeded(database)
    expect((await database.plan.get('pull'))?.supersets).toEqual([])
  })

  it('moves saved weeks to Saturday–Friday once, keeping each weekday\'s workout', async () => {
    await ensureSeeded(database)
    const row = (await database.settings.get('settings'))!
    await database.settings.put({ key: 'settings', value: { ...row.value, trainingWeek: ['push', 'pull', 'legs', 'rest', 'chestback', 'arms', 'rest'] } })
    await database.weeks.put({ week: '2026-12-07', startedOn: '2026-12-07', days: ['push', 'pull', 'legs', 'rest', 'chestback', 'arms', 'pull'], owed: [], dropped: [], blocked: [], missed: [] })
    await database.meta.delete('satWeek')
    await moveToSaturdayWeeks(database, '2026-12-13')
    expect((await database.settings.get('settings'))?.value.trainingWeek).toEqual(['arms', 'rest', 'push', 'pull', 'legs', 'rest', 'chestback'])
    expect(await database.weeks.get('2026-12-07')).toBeUndefined()
    expect((await database.weeks.get('2026-12-12'))?.days).toEqual(['arms', 'pull', 'push', 'pull', 'legs', 'rest', 'chestback'])
    // Runs once.
    await moveToSaturdayWeeks(database, '2026-12-13')
    expect((await database.settings.get('settings'))?.value.trainingWeek?.[0]).toBe('arms')
  })
})
