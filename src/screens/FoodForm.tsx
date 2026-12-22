import { useState, type CSSProperties } from 'react'
import { archiveFood, saveFood } from '../db/repo'
import { undoable } from '../db/undo'
import type { Food, FoodCategory, Unit } from '../db/types'
import { CATEGORIES } from '../ui/format'
import { NUM, SENTENCE, WORD } from '../ui/keys'
import { autoKcal, kcalFromMacros, kcalLooksWrong } from '../logic/macros'

const UNITS: { value: Unit; label: string }[] = [{ value: 'serving', label: 'servings' }, { value: 'g', label: 'g' }, { value: 'ml', label: 'ml' }, { value: 'spray', label: 'sprays' }]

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
      await undoable(`Deleted ${food.name}`, () => archiveFood(id))
      onDone()
    }
  }

  return (
    <section className="add-form">
      {food.needsReview && <p className="warn">{food.note ?? 'Check these numbers.'}</p>}
      <form onSubmit={(e) => { e.preventDefault(); save() }}>
        <label>Name<input {...WORD} value={f.name} onChange={(e) => set('name', e.target.value)} /></label>
        <div className="field">Group
          <div className="pills" role="group" aria-label="Group">
            {CATEGORIES.map((c) => <button type="button" key={c.value} aria-pressed={f.category === c.value} onClick={() => set('category', c.value)}>{c.label}</button>)}
          </div>
        </div>
        <label>Numbers are per<input type="number" {...NUM} step="any" min="0" value={f.baseAmount} onChange={(e) => set('baseAmount', e.target.value)} /></label>
        <div className="field">Unit
          <div className="unit-seg" role="radiogroup" aria-label="Unit" style={{ '--n': UNITS.length, '--i': Math.max(0, UNITS.findIndex((u) => u.value === f.unit)) } as CSSProperties}>
            <span className="unit-thumb" aria-hidden="true" />
            {UNITS.map((u) => <button type="button" role="radio" key={u.value} aria-checked={f.unit === u.value} onClick={() => set('unit', u.value)}>{u.label}</button>)}
          </div>
        </div>
        <label>Serving description (optional)<input {...WORD} value={f.servingLabel} onChange={(e) => set('servingLabel', e.target.value)} placeholder="180g cup" /></label>
        <div className="grid4">
          <label>kcal<input type="number" {...NUM} step="any" min="0" value={f.kcal} onChange={(e) => set('kcal', e.target.value)} /></label>
          <label>Protein<input type="number" {...NUM} step="any" min="0" value={f.protein} onChange={(e) => set('protein', e.target.value)} /></label>
          <label>Carbs<input type="number" {...NUM} step="any" min="0" value={f.carbs} onChange={(e) => set('carbs', e.target.value)} /></label>
          <label>Fat<input type="number" {...NUM} step="any" min="0" value={f.fat} onChange={(e) => set('fat', e.target.value)} /></label>
        </div>
        {mismatch && <p className="warn">These macros add up to about {Math.round(kcalFromMacros(m))} kcal. Check the calories.</p>}
        <label className="check"><input type="checkbox" checked={f.estimate} onChange={(e) => set('estimate', e.target.checked)} />Estimate (no label)</label>
        <label>Note (optional)<input {...SENTENCE} enterKeyHint="done" value={f.note} onChange={(e) => set('note', e.target.value)} /></label>
        {error && <p className="warn">{error}</p>}
        <div className="row">
          {food.id && <button type="button" onClick={remove}>Delete food</button>}
          <button type="submit" className="primary">Save food</button>
        </div>
      </form>
    </section>
  )
}
