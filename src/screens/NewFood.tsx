import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { logQuick } from '../db/repo'
import type { Food } from '../db/types'
import { undoable } from '../db/undo'
import { norm } from '../logic/foodArt'
import { kcalFromMacros, scaleFood } from '../logic/macros'
import { availableUnits, convert, labelWithWeight, toBase, toStored, unitName, type AmountUnit, type UnitInfo } from '../logic/units'
import { FoodPic, PackPrint, PicSheet, picUrl, shownPic } from '../ui/FoodPic'
import { AmountStep, Dock, SwitchLine, cleanNum, k, leftAfter, saveNew, short } from '../ui/addParts'
import { NUM, WORD } from '../ui/keys'

type Per = 'serving' | 'g' | 'ml'
type Num = 'kcal' | 'protein' | 'carbs' | 'fat'

/** A food being typed in from its label. Kept by Add food, so going back doesn't lose it. */
export interface NewFoodState extends Record<Num, string> {
  name: string
  /** What the numbers are for: 1 serving, 100 g or 100 ml. */
  per: Per
  /** One serving's weight, if known: lets the amount switch between servings and grams. */
  weight: string
  liquid: boolean
  unit: AmountUnit
  amount: number
  /** Calories follow the macros until you type them yourself. */
  auto: boolean
  save: boolean
  pic?: string
  photo?: string
}
export const newFood = (name = ''): NewFoodState => ({ name, per: 'serving', weight: '', liquid: false, unit: 'serving', amount: 1, auto: true, save: true, kcal: '', protein: '', carbs: '', fat: '' })

const PACKS: Record<Per, { img: string; label: string; top: string; face: string; h: number }> = {
  serving: { img: 'tub', label: '1 serving', top: '33%', face: '44%', h: 222 },
  g: { img: 'pouch', label: '100 g', top: '27%', face: '40%', h: 274 },
  ml: { img: 'carton', label: '100 ml', top: '34%', face: '38%', h: 284 },
}
const FIELDS: { key: Num; label: string; unit: string }[] = [
  { key: 'kcal', label: 'Calories', unit: 'kcal' }, { key: 'protein', label: 'Protein', unit: 'g' }, { key: 'carbs', label: 'Carbs', unit: 'g' }, { key: 'fat', label: 'Fat', unit: 'g' },
]

export function NewFood({ food: f, set, foods, date, eaten, target, onDone }: {
  food: NewFoodState; set: (f: (s: NewFoodState) => NewFoodState) => void
  foods: Food[]; date: string; eaten: number; target: number; onDone: () => void
}) {
  const [sheet, setSheet] = useState(false)
  const [error, setError] = useState('')
  const [turn, setTurn] = useState(0)
  const busy = useRef(false)
  const nameRef = useRef<HTMLTextAreaElement>(null)
  const kcalRef = useRef<HTMLInputElement>(null)

  const val = { kcal: Number(f.kcal) || 0, protein: Number(f.protein) || 0, carbs: Number(f.carbs) || 0, fat: Number(f.fat) || 0 }
  const fromMacros = Math.round(kcalFromMacros(val))
  const grams = Number(f.weight) || 0
  const liquid = f.per === 'serving' ? f.liquid : f.per === 'ml'
  const info: UnitInfo = { base: f.per, gramsPerServing: grams > 0 ? grams : undefined, liquid }
  const units = availableUnits(info)
  const unit = units.includes(f.unit) ? f.unit : units[0]
  const baseAmount = f.per === 'serving' ? 1 : 100
  const portion = scaleFood({ ...val, baseAmount }, toBase(f.amount, unit, info))
  const name = f.name.trim()

  // The numbers can't be right: more than 100 g of macros in 100 g, or more calories than pure fat.
  const heavy = val.protein + val.carbs + val.fat
  const wrong = f.per !== 'serving' && heavy > (f.per === 'g' ? 100.5 : 145) ? `That’s ${Math.round(heavy)} g in 100 ${f.per}. Check the label`
    : f.per !== 'serving' && val.kcal > 905 ? `100 ${f.per} can’t have ${k(val.kcal)} kcal. Check the label` : ''
  const off = !f.auto && fromMacros > 0 && val.kcal > 0 && Math.abs(fromMacros - val.kcal) > Math.max(15, val.kcal * 0.12)
  const twin = name ? foods.find((x) => norm(x.name).trim() === norm(name).trim()) : undefined

  const patch = (p: Partial<NewFoodState>) => { set((s) => ({ ...s, ...p })); setError('') }
  const number = (key: Num, raw: string) => {
    const v = cleanNum(raw)
    set((s) => {
      const next = { ...s, [key]: v, auto: key === 'kcal' ? !v : s.auto }
      if (next.auto) {
        const m = Math.round(kcalFromMacros({ kcal: 0, protein: Number(next.protein) || 0, carbs: Number(next.carbs) || 0, fat: Number(next.fat) || 0 }))
        next.kcal = m ? String(m) : ''
      }
      return next
    })
    setError('')
  }
  /** A new basis or weight can take the unit in use away; the amount then starts from one serving or 100. */
  const basis = (p: Partial<NewFoodState>) => set((s) => {
    const next = { ...s, ...p }
    const g = Number(next.weight) || 0
    const can = availableUnits({ base: next.per, gramsPerServing: g > 0 ? g : undefined, liquid: next.per === 'serving' ? next.liquid : next.per === 'ml' })
    return next.per === s.per && can.includes(next.unit) ? next : { ...next, unit: can.includes(next.per) ? next.per : can[0], amount: next.per === 'serving' ? 1 : 100 }
  })

  // The page takes the colour of the biggest macro.
  const top = ([['protein', val.protein * 4], ['carbs', val.carbs * 4], ['fat', val.fat * 9]] as const).reduce((a, b) => (b[1] > a[1] ? b : a))
  const tint = top[1] > 0 ? { protein: '#5f86c9', carbs: '#c08a3a', fat: '#c06079' }[top[0]] : ''
  useEffect(() => { document.documentElement.style.setProperty('--food', tint) }, [tint])

  const add = async () => {
    if (busy.current || !name || wrong) return
    if (!(val.kcal > 0) && !(heavy > 0)) return setError('Fill in the calories.')
    if (!(f.amount > 0)) return setError('Set how much you had.')
    busy.current = true
    try {
      // Saved before (and outside) the undo step: Undo takes it off the day but keeps the food in Your foods.
      const foodId = f.save ? await saveNew({
        name, category: 'custom', baseAmount, unit: f.per, servingLabel: labelWithWeight(f.per === 'serving' ? '1 serving' : `100 ${f.per}`, f.per, info.gramsPerServing, liquid),
        estimate: false, ...(f.photo ? { photo: f.photo } : f.pic ? { pic: f.pic } : {}), ...val,
      }) : undefined
      await undoable(`Added ${f.save ? 'and saved ' : ''}${short(name)}`, () => logQuick(date, { name, foodId, estimate: false, ...toStored(f.amount, unit), ...portion }), { detail: leftAfter(target, eaten, portion.kcal) })
    } catch {
      busy.current = false
      return setError('Could not save. Try again.')
    }
    onDone()
  }

  const look = { ...val, name: f.name, pic: f.pic, photo: f.photo, unit: f.per as Food['unit'] }
  const pack = PACKS[f.per]
  // The name takes the lines it needs (up to three small ones), and the picture under it makes room, so no word is hidden.
  const [tall, setTall] = useState(false)
  useLayoutEffect(() => {
    const el = nameRef.current
    if (!el) return
    el.style.height = 'auto'
    const h = Math.min(54, el.scrollHeight)
    el.style.height = `${h}px`
    setTall(h > 30)
  }, [f.name, f.per])
  const label = !name ? 'Name it first' : wrong ? 'Check the numbers' : !(val.kcal > 0 || heavy > 0) ? 'Fill in the label' : `Add ${k(portion.kcal)} kcal`
  return (
    <form id="new-food" className="fa-new" onSubmit={(e) => { e.preventDefault(); void add() }}>
      <div className="fa-make">
        <div className="fa-packbox" data-per={f.per} onClick={() => nameRef.current?.focus()}>
          <div key={turn} className={`fa-pack${turn ? ' spin' : ''}`} style={{ height: pack.h, '--ft': pack.top, '--fh': pack.face } as CSSProperties}>
            <img src={picUrl(pack.img)} alt="" />
            <PackPrint pack={pack.img} macros={val} />
            <div className={`fa-face${tall ? ' tall' : ''}`}>
              {/* Named "What is it" on purpose: with "name" in it, iOS offers your contacts. */}
              <textarea
                {...WORD} ref={nameRef} rows={1} className={f.name.length > 26 ? 'long' : undefined} maxLength={60} value={f.name} placeholder="Name it" aria-label="What is it" name="label-text" enterKeyHint="next"
                onChange={(e) => patch({ name: e.target.value.replace(/\n/g, '') })}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); kcalRef.current?.focus() } }}
              />
              {(f.photo || shownPic(look)) && <span key={f.photo ?? shownPic(look)} className="fa-face-pic"><FoodPic food={look} /></span>}
            </div>
          </div>
          <button type="button" className="fa-swap" onClick={(e) => { e.stopPropagation(); setSheet(true) }} aria-label="Change the picture">
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3" /><circle cx="9" cy="10" r="1.7" /><path d="m4 18 5.5-5 3.5 3 3-2.5 4.5 4" /></svg>
          </button>
        </div>
        <div className="fa-fields">
          {FIELDS.map((x) => (
            <label key={x.key} className={x.key}>
              <span>{x.label}</span>
              <input {...NUM} ref={x.key === 'kcal' ? kcalRef : undefined} type="text" value={f[x.key]} placeholder="0" maxLength={6} onChange={(e) => number(x.key, e.target.value)} aria-label={x.key === 'kcal' ? 'Calories' : `${x.label} in grams`} />
              <small>{x.unit}</small>
            </label>
          ))}
        </div>
      </div>

      {(wrong || off || twin) && (
        <button type="button" className="fa-check" disabled={!!wrong || !off} onClick={() => patch({ auto: true, kcal: String(fromMacros) })}>
          {wrong || (off ? `Your macros add up to ${k(fromMacros)}. Use ${k(fromMacros)} kcal` : `You already have ${twin!.name}, ${k(twin!.kcal)} kcal`)}
        </button>
      )}

      <div className="fa-rest">
        <div className="fa-per" role="group" aria-label="The numbers are for">
          {(Object.keys(PACKS) as Per[]).map((p) => (
            <button type="button" key={p} aria-pressed={f.per === p} onClick={() => { if (p !== f.per) { basis({ per: p }); setTurn((t) => t + 1) } }}>{PACKS[p].label}</button>
          ))}
        </div>
        <div className="fa-line">
          <span>I had
            {units.length > 1
              ? <button type="button" className="fa-unit" onClick={() => { const to = units.filter((u): boolean => u !== 'l'); const next = to[(to.indexOf(unit) + 1) % to.length]; patch({ unit: next, amount: convert(f.amount, unit, next, info) }) }} aria-label={`Counted in ${unitName(unit, 'serving')}. Tap to change`}>{unitName(unit, 'serving', false, f.amount)}<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7 10l5-5 5 5M7 14l5 5 5-5" /></svg></button>
              : <small>{unit === 'g' ? 'grams' : unitName(unit, 'serving', false, f.amount)}</small>}
          </span>
          <AmountStep key={unit} amount={f.amount} unit={unit} noun="serving" name={name || 'this food'} onChange={(amount) => patch({ amount })} />
        </div>
        <label className="fa-line">
          <span>One serving weighs<small>If you know it, you can log in {liquid ? 'ml' : 'grams'} too</small></span>
          <span className="fa-weigh">
            <input {...NUM} type="text" value={f.weight} placeholder="0" maxLength={5} onChange={(e) => basis({ weight: cleanNum(e.target.value) })} aria-label={`One serving in ${liquid ? 'ml' : 'grams'}`} />
            {f.per === 'serving'
              ? <button type="button" onClick={(e) => { e.preventDefault(); basis({ liquid: !f.liquid }) }} aria-label={`In ${liquid ? 'ml' : 'grams'}. Tap to use ${liquid ? 'grams' : 'ml'}`}>{liquid ? 'ml' : 'g'}</button>
              : <b>{f.per}</b>}
          </span>
        </label>
        <SwitchLine label="Save to my foods" on={f.save} onChange={(save) => patch({ save })} />
      </div>

      {sheet && <PicSheet food={look} onClose={() => setSheet(false)} onPick={(l) => { patch({ pic: l.pic, photo: l.photo }); setSheet(false) }} />}
      <Dock className="fa-dock">
        {error && <p className="fa-note warn" role="alert">{error}</p>}
        <button type="submit" form="new-food" className="primary add-go" disabled={!name || !!wrong || !(val.kcal > 0 || heavy > 0) || !(f.amount > 0)}>{label}</button>
      </Dock>
    </form>
  )
}
