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
