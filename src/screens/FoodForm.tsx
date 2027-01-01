import { useState } from 'react'
import { archiveFood, saveFood } from '../db/repo'
import { undoable } from '../db/undo'
import type { Food, FoodCategory, Unit } from '../db/types'
import { CATEGORIES } from '../ui/format'
import { FoodPic } from '../ui/FoodPic'
import { Dock, GoButton, SwitchLine, UnitSwitch } from '../ui/addParts'
import { haptic } from '../ui/haptic'
import { NUM, SENTENCE, WORD } from '../ui/keys'
import { autoKcal, kcalFromMacros, kcalLooksWrong } from '../logic/macros'

const UNITS: { value: Unit; label: string }[] = [{ value: 'serving', label: 'servings' }, { value: 'g', label: 'g' }, { value: 'ml', label: 'ml' }, { value: 'spray', label: 'sprays' }]
const NUMBERS = [['kcal', 'Calories'], ['protein', 'Protein'], ['carbs', 'Carbs'], ['fat', 'Fat']] as const

/** Edit or delete a saved food. Opened from a saved food in Add food. */
export function FoodForm({ food, onDone }: { food: Partial<Food>; onDone: () => void }) {
  const [f, setF] = useState({
    name: food.name ?? '',
    category: food.category ?? 'custom',
    baseAmount: String(food.baseAmount ?? 1),
    unit: food.unit ?? 'serving',
    servingLabel: food.servingLabel ?? '',
    kcal: food.kcal != null ? String(food.kcal) : '',
    protein: food.protein != null ? String(food.protein) : '',
    carbs: food.carbs != null ? String(food.carbs) : '',
    fat: food.fat != null ? String(food.fat) : '',
    estimate: food.estimate ?? false,
    note: food.note ?? '',
  })
  const [error, setError] = useState('')
  const set = (k: keyof typeof f, v: string | boolean) => {
    const next = { ...f, [k]: v }
    // Changing protein, carbs or fat recalculates calories (4/4/9).
    if (k === 'protein' || k === 'carbs' || k === 'fat') next.kcal = autoKcal(next)
    setF(next)
    setError('')
  }

  const m = { kcal: Number(f.kcal), protein: Number(f.protein || 0), carbs: Number(f.carbs || 0), fat: Number(f.fat || 0) }
  const mismatch = f.kcal !== '' && kcalLooksWrong(m)

  const save = async () => {
    const base = Number(f.baseAmount)
    if (!f.name.trim()) return setError('Enter a name.')
    if (!(base > 0)) return setError('Enter a base amount above 0.')
    if (f.kcal === '' || [m.kcal, m.protein, m.carbs, m.fat].some((v) => !(v >= 0))) return setError('Enter calories, and macros as numbers of 0 or more.')
    await undoable(food.id ? `Edited ${f.name.trim()}` : `Saved ${f.name.trim()}`, () => saveFood({
      ...(food as Food),
      name: f.name.trim(),
      category: f.category as FoodCategory,
      baseAmount: base,
      unit: f.unit as Unit,
      servingLabel: f.servingLabel.trim() || undefined,
      estimate: f.estimate,
      note: f.note.trim() || undefined,
      // Saving after a check clears the review flag.
      needsReview: false,
      ...m,
    }))
    onDone()
  }

  const remove = async () => {
    if (food.id && window.confirm(`Delete ${food.name}? Past logs keep their numbers.`)) {
      const id = food.id
      haptic('warn')
      await undoable(`Deleted ${food.name}`, () => archiveFood(id))
      onDone()
    }
  }

  return (
    <section className="add-form fe">
      <form id="food-form" onSubmit={(e) => { e.preventDefault(); save() }}>
        <div className="fe-name">
          <span className="fa-pic"><FoodPic food={food as Food} /></span>
          <label>Name<input {...WORD} value={f.name} onChange={(e) => set('name', e.target.value)} /></label>
        </div>
        {food.needsReview && <p className="warn">{food.note ?? 'Check these numbers.'}</p>}
        <div className="fe-set"><span>Group</span>
          <div className="pills" role="group" aria-label="Group">
            {CATEGORIES.map((c) => <button type="button" key={c.value} aria-pressed={f.category === c.value} onClick={() => set('category', c.value)}>{c.label}</button>)}
          </div>
        </div>
        <label className="fa-line"><span>Numbers are per</span><input type="number" {...NUM} step="any" min="0" value={f.baseAmount} onChange={(e) => set('baseAmount', e.target.value)} /></label>
        <UnitSwitch options={UNITS} value={f.unit} label="Unit" onChange={(u) => set('unit', u)} />
        <label className="fa-line"><span>Serving description</span><input {...WORD} value={f.servingLabel} onChange={(e) => set('servingLabel', e.target.value)} placeholder="180g cup" /></label>
        <div className="fe-nums">
          {NUMBERS.map(([key, label]) => <label key={key}>{label}<input type="number" {...NUM} step="any" min="0" value={f[key]} onChange={(e) => set(key, e.target.value)} /></label>)}
        </div>
        {mismatch && <p className="warn">These macros add up to about {Math.round(kcalFromMacros(m))} kcal. Check the calories.</p>}
        <SwitchLine label="Estimate (no label)" on={f.estimate} onChange={(on) => set('estimate', on)} />
        <label className="fa-line"><span>Note</span><input {...SENTENCE} enterKeyHint="done" value={f.note} onChange={(e) => set('note', e.target.value)} placeholder="Optional" /></label>
      </form>
      <Dock className="fa-dock">
        {error && <p className="fa-note warn">{error}</p>}
        <div className="fa-dock-row">
          {food.id && <button type="button" className="fe-del" onClick={remove}>Delete</button>}
          <GoButton form="food-form">Save food</GoButton>
        </div>
      </Dock>
    </section>
  )
}
