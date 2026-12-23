import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { logFood, logQuick, setFoodPicture } from '../db/repo'
import { undoable } from '../db/undo'
import type { Food, FoodCategory, Macros, Unit } from '../db/types'
import { autoKcal, kcalLooksWrong, scaleFood, sum } from '../logic/macros'
import { kindOf, labelGrams, portionOf, type MealItem, type SourceType } from '../logic/meal'
import { formatDay } from '../logic/dates'
import type { AiFood } from '../logic/ai'
import { PICS } from '../logic/foodArt'
import { findFoods, shelves } from '../logic/shelves'
import { fitStart, leftTarget, type FitState } from '../logic/fit'
import { availableUnits, convert, fmtQty, labelWithWeight, quickAmounts, servingNoun, toBase, toStored, unitName, type AmountUnit, type UnitInfo } from '../logic/units'
import { FoodForm } from './FoodForm'
import { FitFinder } from './FitFinder'
import { Describe, newMeal, type Meal } from './Describe'
import { NewFood, newFood, type NewFoodState } from './NewFood'
import { useWeek } from '../ui/hooks'
import { GlyphMinus, GlyphPlus, GlyphX } from '../ui/icons'
import { FoodPic, PicSheet, picUrl, shownPic } from '../ui/FoodPic'
import { AmountStep, Dock, IconCamera, SourceLine, SwitchLine, Total, UnitSwitch, cleanNum, glide, k, leftAfter, lessMotion, saveNew, short } from '../ui/addParts'
import { fmtAmount } from '../ui/format'
import { scroller, scrollToTop } from '../ui/scroller'
import { NUM, WORD } from '../ui/keys'

interface Props {
  date: string
  today: string
  onClose: () => void
  /** Whether the app's tab bar should show: on the food list, unless your picks have the bottom. */
  onTabs?: (show: boolean) => void
}

/** What a food's own page shows: a saved food, a label the AI read, or an AI idea. */
interface Draft extends Macros {
  source: 'saved' | 'ai' | 'label'
  food?: Food
  name: string
  baseAmount: number
  unit: Unit
  servingLabel: string
  amount: number
  estimate: boolean
  note?: string
  gramsPerServing?: number
  liquid?: boolean
  /** Unit the amount opens in, when it differs from `unit` (e.g. AI eggs: macros per g, shown as pieces). */
  initialUnit?: AmountUnit
  /** What kind of food a new one is (a dish, a product), for its picture and when it is saved. */
  category?: FoodCategory
  /** Site the AI found the numbers on, the exact page, and what kind of source it is. */
  web?: string
  webUrl?: string
  webType?: SourceType
}

type View = { kind: 'home' } | { kind: 'describe'; auto?: boolean } | { kind: 'new' } | { kind: 'fit' } | { kind: 'edit'; food: Food } | { kind: 'detail'; draft: Draft; from?: 'fit' | 'describe' }
const TITLE: Record<View['kind'], string> = { home: 'Add food', describe: 'Describe', new: 'New food', fit: 'Find by macros', edit: 'Edit food', detail: 'Add food' }

const r1 = (n: number) => Math.round(n * 10) / 10
const each = (m: Macros, f: (v: number) => number): Macros => ({ kcal: f(m.kcal), protein: f(m.protein), carbs: f(m.carbs), fat: f(m.fat) })

export function AddFood({ date, today, onClose, onTabs }: Props) {
  const stored = useLiveQuery(() => db.foods.where('archived').equals(0).sortBy('name'), [])
  const foods = useMemo(() => stored ?? [], [stored])
  const logged = useLiveQuery(async () => {
    const counts = new Map<number, number>()
    for (const e of await db.entries.orderBy('createdAt').reverse().limit(300).toArray()) {
      if (e.foodId) counts.set(e.foodId, (counts.get(e.foodId) ?? 0) + 1)
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id)
  }, [])
  const week = useWeek(date, today)
  const day = week?.days.find((d) => d.date === date)
  const eaten = day?.eaten.kcal ?? 0, target = day?.target.kcal ?? 0

  const [query, setQuery] = useState('')
  const [view, setView] = useState<View>({ kind: 'home' })
  // Your picks: foods to log together, each with its amount in the food's own unit. `only` = the list shows just them.
  const [picks, setPicks] = useState<{ id: number; amount: number }[]>([])
  const [only, setOnly] = useState(false)
  const [sheet, setSheet] = useState<number | null>(null)
  const [done, setDone] = useState<false | 'in' | 'out'>(false)
  // Kept here, so each page is as you left it when you come back to it.
  const [fit, setFit] = useState<FitState | null>(null)
  const [meal, setMeal] = useState<Meal>(newMeal)
  const [fresh, setFresh] = useState<NewFoodState>(newFood)

  // The meal photo is freed when another one takes its place or the page closes.
  const photoUrl = meal.photo?.url
  useEffect(() => () => { if (photoUrl) URL.revokeObjectURL(photoUrl) }, [photoUrl])
  // The page's colour goes back to neutral when Add food closes.
  useEffect(() => () => { document.documentElement.style.removeProperty('--food') }, [])

  // Each page starts at its top; the list comes back where you left it.
  const listAt = useRef(0)
  useLayoutEffect(() => {
    if (view.kind === 'home') scroller()?.scrollTo({ top: listAt.current })
    else scrollToTop()
  }, [view.kind])
  const to = (v: View) => {
    if (view.kind === 'home') listAt.current = scroller()?.scrollTop ?? 0
    glide(() => setView(v))
  }

  const byId = useMemo(() => new Map(foods.map((f) => [f.id!, f])), [foods])
  const groups = useMemo(() => shelves(foods, logged ?? []), [foods, logged])
  const q = query.trim()
  const found = useMemo(() => (q ? findFoods(foods, q) : []), [foods, q])
  const picked = picks.map((p) => ({ ...p, food: byId.get(p.id) })).filter((p): p is { id: number; amount: number; food: Food } => !!p.food)
  const amountOf = new Map(picked.map((p) => [p.id, p.amount]))
  const total = sum(picked.map((p) => scaleFood(p.food, p.amount)))
  if (only && !picked.length) setOnly(false)

  // The page warms to the colour of the food you picked last.
  const lastPic = picked.length ? shownPic(picked[picked.length - 1].food) : null
  useEffect(() => {
    if (view.kind === 'home' || view.kind === 'fit' || view.kind === 'edit') document.documentElement.style.setProperty('--food', lastPic && view.kind === 'home' ? PICS[lastPic].color : '')
  }, [lastPic, view.kind])

  const setAmount = (id: number, amount: number) => setPicks((list) => (amount > 0
    ? list.some((p) => p.id === id) ? list.map((p) => (p.id === id ? { ...p, amount } : p)) : [...list, { id, amount }]
    : list.filter((p) => p.id !== id)))
  const pick = (f: Food, from: Element) => { setAmount(f.id!, portionOf(f).start); fly(from) }

  /** `amount` is in the food's own unit; without one the page opens on your pick, or one portion. */
  const open = (f: Food, amount?: number, from?: 'fit') => {
    const one = portionOf(f)
    const shown = amount === undefined ? { amount: Math.round(((amountOf.get(f.id!) ?? one.start) / one.size) * 100) / 100, initialUnit: one.unit } : { amount }
    to({ kind: 'detail', from, draft: { source: 'saved', food: f, name: f.name, baseAmount: f.baseAmount, unit: f.unit, servingLabel: f.servingLabel ?? fmtAmount(f.baseAmount, f.unit), ...shown, estimate: f.estimate, note: f.needsReview ? f.note ?? 'Check these numbers.' : undefined, ...labelGrams(f), kcal: f.kcal, protein: f.protein, carbs: f.carbs, fat: f.fat } })
  }

  const logging = useRef(false)
  const logPicks = async () => {
    if (logging.current || !picked.length) return
    logging.current = true
    const before = picks
    try {
      await undoable(
        `Added ${picked.length === 1 ? short(picked[0].food.name) : `${picked.length} foods`}`,
        () => db.transaction('rw', db.entries, () => Promise.all(picked.map((p) => logFood(date, p.food, p.amount)))),
        { detail: leftAfter(target, eaten, total.kcal), onUndo: () => setPicks((now) => (now.length ? now : before)) },
      )
      setPicks([])
      finish()
    } finally { logging.current = false }
  }

  // After adding, stay on this page: a check plays, then you're back at the list with an Undo. The list swaps in under
  // the check, then the check fades away to show it (no one-frame cut).
  const finish = () => {
    setDone('in')
    window.setTimeout(() => {
      setQuery('')
      setOnly(false)
      setMeal(newMeal())
      setFresh(newFood())
      listAt.current = 0
      setView({ kind: 'home' })
      scrollToTop()
      setDone('out')
    }, 750)
    window.setTimeout(() => setDone(false), 1000)
  }

  const tabsOn = view.kind === 'home' && picked.length === 0
  useEffect(() => { onTabs?.(tabsOn) }, [tabsOn, onTabs])

  const back = () => {
    if (view.kind === 'home') onClose()
    else if (view.kind === 'detail' && view.from) to({ kind: view.from })
    else to({ kind: 'home' })
  }

  const left = day ? leftTarget(day.left) : null
  const openFit = () => {
    if (!left) return
    setFit((prev) => fitStart(left, prev ?? undefined))
    to({ kind: 'fit' })
  }
  const describe = (text?: string) => {
    if (text) setMeal(newMeal(text))
    to({ kind: 'describe', auto: !!text })
  }
  const byHand = (name?: string) => {
    if (name) setFresh(newFood(name[0].toUpperCase() + name.slice(1)))
    to({ kind: 'new' })
  }
  const label = (f: AiFood) => to({
    kind: 'detail', from: 'describe',
    draft: { source: 'label', name: f.name, baseAmount: f.baseAmount, unit: f.unit, servingLabel: f.servingLabel, amount: f.defaultAmount, estimate: false, note: f.note, gramsPerServing: f.gramsPerServing, liquid: f.liquid, kcal: f.kcal, protein: f.protein, carbs: f.carbs, fat: f.fat },
  })
  const idea = (i: MealItem) => {
    // Countable (egg, banana): numbers per piece so the page says "eggs"; otherwise per the weight eaten.
    const piece = i.baseUnit !== 'serving' && i.gramsPerServing
    const base = piece ? each(scaleFood({ ...i.base, baseAmount: i.baseAmount }, i.gramsPerServing!), r1) : i.base
    to({ kind: 'detail', from: 'fit', draft: { source: 'ai', category: kindOf(i), name: i.name, baseAmount: piece ? 1 : i.baseAmount, unit: piece ? 'serving' : i.baseUnit, servingLabel: piece || i.baseUnit === 'serving' ? i.servingLabel : `${i.baseAmount} ${i.baseUnit}`, amount: i.amount, initialUnit: i.unit, estimate: i.estimate, web: i.source, webUrl: i.sourceUrl, webType: i.sourceType ?? 'estimate', note: i.note, gramsPerServing: i.gramsPerServing, liquid: i.liquid, ...base } })
  }

  const row = (f: Food, n: number) => (
    <Row key={f.id} food={f} index={n} amount={amountOf.get(f.id!)} macros={only}
      onPick={(el) => pick(f, el)} onAmount={(a) => setAmount(f.id!, a)} onOpen={() => open(f)} onPicture={() => setSheet(f.id!)} />
  )
  const sheetFood = sheet === null ? undefined : byId.get(sheet)
  const dayLong = formatDay(date, { weekday: 'long', day: 'numeric', month: 'long' })
  const listed = !q && !only

  return (
    <div className={`addpage fa-${view.kind}${view.kind === 'detail' || view.kind === 'describe' || view.kind === 'new' ? ' docked' : ''}${view.kind === 'home' && picked.length ? ' picking' : ''}${tabsOn ? ' tabbed' : ''}`} role="dialog" aria-label="Add food">
      {/* Copy of the page background behind the pinned button, so content scrolls under it cleanly. */}
      <div className="aurora add-cover" aria-hidden="true" />
      {/* The list has the large title of the other tabs; its inner pages get a slim centred one with the way back. */}
      {view.kind === 'home' ? (
        <header className="add-top"><div className="td-date"><h1>Add food</h1><span>{date === today ? 'Today · ' : ''}{dayLong}</span></div></header>
      ) : (
        <header className="fa-top">
          <button onClick={back} aria-label="Back"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 5-7 7 7 7" /></svg></button>
          <h1>{TITLE[view.kind]}<span>{date === today ? 'Today' : formatDay(date, { weekday: 'short', day: 'numeric', month: 'short' })}</span></h1>
        </header>
      )}

      {view.kind === 'home' && (
        <div>
          <div className="fa-find">
            <label>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4 4" /></svg>
              <input {...WORD} type="search" autoCapitalize="none" enterKeyHint="search" placeholder="Search your foods" value={query} onChange={(e) => { setQuery(e.target.value); setOnly(false) }} aria-label="Search your foods" />
              {query && <button type="button" onClick={() => setQuery('')} aria-label="Clear the search"><GlyphX /></button>}
            </label>
            <button className="fa-pen" onClick={() => byHand()} aria-label="Enter a food by hand">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m4 20 1-4.5L16.5 4a2 2 0 0 1 2.8 0l.7.7a2 2 0 0 1 0 2.8L8.500 19z" /><path d="m14.5 6 3.500 3.500" /></svg>
            </button>
          </div>

          {listed && (
            <div className="fa-card fa-ways">
              <button className="fa-way" onClick={() => describe()}>
                <span className="fa-pic"><img className="fp fp-dish" src={picUrl('eggs')} alt="" /></span>
                <span className="fa-tx"><b>Describe a meal</b><small>Words, a photo, or both</small></span>
                <IconCamera />
              </button>
              {left && (
                <button className="fa-way" onClick={openFit}>
                  <span className="fa-pic fa-bars" aria-hidden="true"><i className="protein" /><i className="carbs" /><i className="fat" /></span>
                  <span className="fa-tx"><b>Find by macros</b><small><b className="protein">{left.protein} P</b> <b className="carbs">{left.carbs} C</b> <b className="fat">{left.fat} F</b> left</small></span>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 5 7 7-7 7" /></svg>
                </button>
              )}
            </div>
          )}

          {listed && groups.length > 1 && <Jump groups={groups} />}
          {listed && groups.map((g, i) => (
            <section key={g.id} className={`fa-group${g.id === 'check' ? ' check' : ''}`} data-group={g.id} aria-label={g.name}>
              <h2>{g.name}<span>{g.foods.length}</span></h2>
              <ul className="fa-card">{g.foods.map((f, n) => row(f, i === 0 ? n : 99))}</ul>
            </section>
          ))}

          {only && (
            <section className="fa-group" aria-label="Your picks">
              <h2>Your picks<button type="button" onClick={() => setOnly(false)}>Add more</button></h2>
              <ul className="fa-card">{picked.map((p, n) => row(p.food, n))}</ul>
              <Total macros={total} over={target > 0 && eaten + total.kcal > target} note={target > 0 ? leftAfter(target, eaten, total.kcal) + (eaten + total.kcal > target ? '' : ' after these') : undefined} />
              <button type="button" className="fa-leave" onClick={() => { setPicks([]); setOnly(false) }}>Clear all</button>
            </section>
          )}

          {q && !only && (
            <section className="fa-group" aria-label="Search results">
              {found.length > 0 ? <ul className="fa-card">{found.map((f, n) => row(f, n))}</ul> : <div className="fa-none"><img src={picUrl('plate')} alt="" /><p>Not in your foods yet</p></div>}
              <div className="fa-card fa-ways">
                <button className="fa-way" onClick={() => describe(q)}><span className="fa-tx"><b>Estimate “{q}”</b><small>AI looks it up and works out the numbers</small></span><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 5 7 7-7 7" /></svg></button>
                <button className="fa-way" onClick={() => byHand(q)}><span className="fa-tx"><b>Enter it yourself</b><small>From the label</small></span><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 5 7 7-7 7" /></svg></button>
              </div>
            </section>
          )}
        </div>
      )}

      {view.kind === 'describe' && <Describe meal={meal} set={setMeal} auto={!!view.auto} foods={foods} date={date} eaten={eaten} target={target} onLabel={label} onDone={finish} />}
      {view.kind === 'new' && <NewFood food={fresh} set={setFresh} foods={foods} date={date} eaten={eaten} target={target} onDone={finish} />}
      {view.kind === 'edit' && <FoodForm food={view.food} onDone={() => to({ kind: 'home' })} />}
      {view.kind === 'fit' && fit && (
        <FitFinder state={fit} set={(f) => setFit((s) => (s ? f(s) : s))} foods={foods} onFood={(r) => open(r.food, r.amount, 'fit')} onIdea={idea} />
      )}
      {view.kind === 'detail' && (
        <Detail
          key={view.draft.name + view.draft.source} draft={view.draft} food={view.draft.food && byId.get(view.draft.food.id!)} eaten={eaten} target={target} date={date} onDone={finish}
          onPicture={view.draft.food ? () => setSheet(view.draft.food!.id!) : undefined} onEdit={view.draft.food ? () => to({ kind: 'edit', food: byId.get(view.draft.food!.id!) ?? view.draft.food! }) : undefined}
          // While you are picking foods, the amount goes with your picks instead of being logged straight away.
          toPicks={picked.length && view.draft.food ? (amount) => { setAmount(view.draft.food!.id!, amount); to({ kind: 'home' }) } : undefined}
        />
      )}

      {view.kind === 'home' && picked.length > 0 && (
        <Dock className="fa-dock fa-tray">
          <button type="button" className="fa-sum" aria-expanded={only} onClick={() => { setQuery(''); setOnly((o) => !o); scrollToTop() }} aria-label={`${picked.length} picked, ${k(total.kcal)} calories. ${only ? 'Show all foods' : 'Check them'}`}>
            <b key={picks.length}>{k(total.kcal)} kcal</b>
            <small>{only ? 'Your picks' : `${picked.length} ${picked.length === 1 ? 'food' : 'foods'}, tap to check`}</small>
          </button>
          <button type="button" className="primary add-go" onClick={() => void logPicks()}>Add</button>
        </Dock>
      )}

      {sheetFood && (
        <PicSheet food={{ ...sheetFood }} onClose={() => setSheet(null)} onPick={(l) => {
          setSheet(null)
          void undoable(`New picture for ${short(sheetFood.name)}`, () => setFoodPicture(sheetFood.id!, l))
        }}>
          {view.kind === 'home' && (
            <div className="fs-opts">
              <button type="button" onClick={() => { setSheet(null); open(sheetFood) }}>Exact amount</button>
              <button type="button" onClick={() => { setSheet(null); to({ kind: 'edit', food: sheetFood }) }}>Edit or delete</button>
            </div>
          )}
        </PicSheet>
      )}

      {done && (
        <div className={`add-done${done === 'out' ? ' out' : ''}`} aria-live="polite">
          <span><svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg></span>
          <p>Added</p>
        </div>
      )}
    </div>
  )
}

/** One food: picture, name, calories. Tap it to pick it; then it has less / amount / more, and its name opens its page. */
function Row({ food: f, index, amount, macros, onPick, onAmount, onOpen, onPicture }: {
  food: Food; index: number; amount?: number; macros?: boolean
  onPick: (from: Element) => void; onAmount: (a: number) => void; onOpen: () => void; onPicture: () => void
}) {
  const li = useRef<HTMLLIElement>(null)
  const on = amount !== undefined
  const one = portionOf(f)
  const m = scaleFood(f, amount ?? one.start)
  const r2 = (v: number) => Math.round(v * 100) / 100
  const start = () => { const pic = li.current?.querySelector('.fp'); if (pic) onPick(pic) }
  return (
    <li ref={li} className={`fa-row${on ? ' on' : ''}${index < 9 ? ' rise' : ''}`} style={index < 9 ? { '--i': index } as CSSProperties : undefined}>
      <button type="button" className="fa-pic" onClick={onPicture} aria-label={`Picture of ${f.name}: change it, set an exact amount or edit`}><FoodPic food={f} /></button>
      <button type="button" className="fa-hit" onClick={on ? onOpen : start} aria-label={on ? `${f.name}: exact amount` : `Add ${f.name}, ${k(m.kcal)} calories`}>
        <span className="fa-tx">
          <b>{f.name}</b>
          <small>{f.needsReview && <em>check</em>}{macros ? `${k(m.kcal)} kcal · ${k(m.protein)} P ${k(m.carbs)} C ${k(m.fat)} F` : `${f.estimate ? 'est. ' : ''}${f.servingLabel ?? fmtAmount(f.baseAmount, f.unit)}`}</small>
        </span>
        {!on && <span className="fa-kc">{k(m.kcal)}</span>}
      </button>
      {on && (
        <>
          <button type="button" className="fa-round" onClick={() => onAmount(r2(amount - one.step))} aria-label={`Less ${f.name}`}><span><GlyphMinus /></span></button>
          <output>{fmtQty(r2(amount / one.size), one.unit)}</output>
        </>
      )}
      <button type="button" className="fa-round more" onClick={on ? () => onAmount(r2(amount + one.step)) : start} aria-label={on ? `More ${f.name}` : `Add ${f.name}`}><span><GlyphPlus /></span></button>
    </li>
  )
}

/** The food groups' names in one line: they follow the scroll, and a tap jumps to that group. Floats under the clock while you scroll. */
function Jump({ groups }: { groups: { id: string; name: string; foods: Food[] }[] }) {
  const nav = useRef<HTMLElement>(null)
  const [now, setNow] = useState(groups[0]?.id)
  const [stuck, setStuck] = useState(false)
  // While a tapped jump is still scrolling, the names in between don't light up.
  const jump = useRef(0)
  useEffect(() => {
    const s = scroller()
    if (!s) return
    const look = () => {
      const el = nav.current
      if (!el) return
      const top = s.getBoundingClientRect().top, bar = el.getBoundingClientRect()
      setStuck(s.scrollTop > 40 && bar.top - top <= parseFloat(getComputedStyle(el).top) + 1)
      if (Date.now() < jump.current) { jump.current = Date.now() + 150; return }
      const all = [...document.querySelectorAll<HTMLElement>('.fa-group')]
      let at = all[0]
      for (const g of all) if (g.getBoundingClientRect().top < bar.bottom + 60) at = g
      if (s.scrollTop + s.clientHeight >= s.scrollHeight - 4) at = all[all.length - 1]
      if (at?.dataset.group) setNow(at.dataset.group)
    }
    const free = () => { jump.current = 0 }
    s.addEventListener('scroll', look, { passive: true })
    s.addEventListener('touchstart', free, { passive: true })
    s.addEventListener('wheel', free, { passive: true })
    return () => { s.removeEventListener('scroll', look); s.removeEventListener('touchstart', free); s.removeEventListener('wheel', free) }
  }, [])
  // Keep the lit name in the middle of the line.
  useEffect(() => {
    const line = nav.current?.firstElementChild as HTMLElement | null
    const b = line?.querySelector<HTMLElement>('[aria-current="true"]')
    if (line && b) line.scrollTo({ left: b.offsetLeft - (line.clientWidth - b.offsetWidth) / 2, behavior: lessMotion() ? 'auto' : 'smooth' })
  }, [now])
  const go = (id: string) => {
    jump.current = Date.now() + 700
    setNow(id)
    document.querySelector(`.fa-group[data-group="${id}"]`)?.scrollIntoView({ behavior: lessMotion() ? 'auto' : 'smooth', block: 'start' })
  }
  return (
    <nav ref={nav} className={`fa-jump${stuck ? ' stuck' : ''}`} aria-label="Food groups">
      <div>{groups.map((g) => <button type="button" key={g.id} className={g.id === 'check' ? 'check' : ''} aria-current={g.id === now} onClick={() => go(g.id)}>{g.id === 'check' ? `Check ${g.foods.length}` : g.name}</button>)}</div>
    </nav>
  )
}

/** The food's picture hops from its row down to your picks. */
function fly(from: Element) {
  if (lessMotion()) return
  const a = from.getBoundingClientRect()
  const ghost = from.cloneNode(true) as HTMLElement
  // Two frames: the bar at the bottom may be opening this very moment.
  requestAnimationFrame(() => requestAnimationFrame(() => {
    const b = document.querySelector('.fa-sum')?.getBoundingClientRect()
    if (!b) return
    const dx = b.left + 34 - a.left - a.width / 2, dy = b.top + b.height / 2 - a.top - a.height / 2
    ghost.classList.add('fa-fly')
    Object.assign(ghost.style, { left: `${a.left}px`, top: `${a.top}px`, width: `${a.width}px`, height: `${a.height}px` })
    document.body.append(ghost)
    const end = () => ghost.remove()
    const move = ghost.animate(
      [{ transform: 'none', opacity: 1 }, { transform: `translate(${dx * 0.4 + 18}px, ${dy * 0.25 - 34}px) scale(1.25)`, opacity: 1, offset: 0.4 }, { transform: `translate(${dx}px, ${dy}px) scale(0.45)`, opacity: 0.2 }],
      { duration: 480, easing: 'cubic-bezier(0.45, 0.05, 0.3, 1)' },
    )
    move.onfinish = end
    move.oncancel = end
  }))
}

/** A food's own page: its picture, the amount in any unit, and for a new one its numbers and whether to keep it. */
function Detail({ draft, food, eaten, target, date, onDone, onEdit, onPicture, toPicks }: {
  draft: Draft; food?: Food; eaten: number; target: number; date: string
  onDone: () => void; onEdit?: () => void; onPicture?: () => void; toPicks?: (amount: number) => void
}) {
  const isNew = draft.source !== 'saved'
  const category = draft.source === 'label' ? 'branded' : draft.category ?? 'custom'
  const [name, setName] = useState(draft.name)
  const [vals, setVals] = useState({ kcal: num(draft.kcal), protein: num(draft.protein), carbs: num(draft.carbs), fat: num(draft.fat) })
  const [editing, setEditing] = useState(false)
  const [save, setSave] = useState(true)
  const [look, setLook] = useState<{ pic?: string; photo?: string }>({})
  const [sheet, setSheet] = useState(false)
  const [error, setError] = useState('')
  const [unit, setUnit] = useState<AmountUnit>(draft.initialUnit ?? draft.unit)
  const [amount, setAmount] = useState(draft.amount)
  // Set while saving: a second tap on Add must not log the food twice.
  const busy = useRef(false)

  const info: UnitInfo = { base: draft.unit, gramsPerServing: draft.gramsPerServing, liquid: !!draft.liquid }
  const units = availableUnits(info)
  const noun = servingNoun(draft.servingLabel)
  const base: Macros = { kcal: Number(vals.kcal) || 0, protein: Number(vals.protein) || 0, carbs: Number(vals.carbs) || 0, fat: Number(vals.fat) || 0 }
  const baseAmt = toBase(amount, unit, info)
  const portion = scaleFood({ ...base, baseAmount: draft.baseAmount }, baseAmt)
  const other = units.find((u) => u !== unit && (unit === 'serving' ? true : u === 'serving'))
  const equiv = other && amount > 0 ? convert(amount, unit, other, info) : 0
  const pictured = food ?? { ...base, name, unit: draft.unit, servingLabel: draft.servingLabel, category, ...look }
  const change = useCallback((v: number) => { setAmount(v); setError('') }, [])

  const submit = async () => {
    if (!name.trim()) return setError('Give it a name.')
    if (!(base.kcal > 0) && !(base.protein + base.carbs + base.fat > 0)) return setError('Enter the calories.')
    if (!(amount > 0)) return setError('Pick an amount above 0.')
    if (toPicks) return toPicks(baseAmt)
    if (busy.current) return
    busy.current = true
    try {
      let foodId = draft.food?.id
      const saving = isNew && save
      if (saving) {
        // Saved before (and outside) the undo step: Undo takes the entry off the day but keeps the food in Your foods.
        foodId = await saveNew({
          name: name.trim(), category, baseAmount: draft.baseAmount, unit: draft.unit,
          servingLabel: labelWithWeight(draft.servingLabel, draft.unit, draft.gramsPerServing, !!draft.liquid), estimate: draft.estimate, note: draft.note || undefined, ...look, ...base,
        })
      }
      // Logged in the unit you picked (litres saved as ml), with macros already scaled.
      await undoable(`Added ${saving ? 'and saved ' : ''}${short(name.trim())}`, () => logQuick(date, { name: name.trim(), foodId, estimate: draft.estimate, ...toStored(amount, unit), ...portion }), { detail: leftAfter(target, eaten, portion.kcal) })
    } catch {
      busy.current = false
      return setError('Could not save. Try again.')
    }
    onDone()
  }

  return (
    <form id="add-form" className="fa-detail" onSubmit={(e) => { e.preventDefault(); void submit() }}>
      <button type="button" className="fa-hero" onClick={onPicture ?? (() => setSheet(true))} aria-label={`Change the picture of ${name}`}><FoodPic food={pictured} /></button>
      {isNew ? <input {...WORD} className="fa-title" value={name} onChange={(e) => { setName(e.target.value); setError('') }} placeholder="Name" aria-label="Food" /> : <h2 className="fa-title">{name}</h2>}
      {draft.source === 'label' ? <SourceLine type="label" note={draft.note} /> : draft.webType ? <SourceLine type={draft.webType} site={draft.web} url={draft.webUrl} note={draft.note} /> : draft.note && <p className="fa-small">{draft.note}</p>}

      <Total macros={portion} over={target > 0 && eaten + portion.kcal > target} note={target > 0 ? leftAfter(target, eaten, portion.kcal) + (eaten + portion.kcal > target ? '' : ' after this') : undefined} />

      {units.length > 1 && (
        <UnitSwitch label="Unit" value={unit} options={units.map((u) => ({ value: u, label: unitName(u, noun, true) }))} onChange={(u) => { if (amount > 0) setAmount(convert(amount, unit, u, info)); setUnit(u); setError('') }} />
      )}
      <div className="fa-line">
        <span>I had<small>{unitName(unit, noun, false, amount)}{other && equiv > 0 ? ` ≈ ${fmtQty(equiv, other)}${other === 'serving' ? ` ${unitName('serving', noun, false, equiv)}` : ''}` : ''}</small></span>
        <AmountStep key={unit} amount={amount} unit={unit} noun={noun} name={name} onChange={change} />
      </div>
      <div className="fa-quick">
        {quickAmounts(unit, info).map((v) => <button type="button" key={v} aria-pressed={amount === v} onClick={() => change(v)}>{fmtQty(v, unit)}</button>)}
      </div>

      {isNew && (
        <>
          <button type="button" className="fa-line" onClick={() => setEditing((v) => !v)} aria-expanded={editing}><span>Numbers per {draft.servingLabel}</span><i>{editing ? 'Done' : 'Edit'}</i></button>
          {editing && (
            <div className="grid4">
              {(['kcal', 'protein', 'carbs', 'fat'] as const).map((key) => (
                <label key={key}>{key === 'kcal' ? 'kcal' : key[0].toUpperCase() + key.slice(1)}
                  <input type="text" {...NUM} value={vals[key]} placeholder="0" onChange={(e) => { const next = { ...vals, [key]: cleanNum(e.target.value) }; setVals(key === 'kcal' ? next : { ...next, kcal: autoKcal(next) }); setError('') }} />
                </label>
              ))}
            </div>
          )}
          {kcalLooksWrong(base) && <p className="warn">Calories don’t match the macros. Check them.</p>}
          <SwitchLine label="Save to my foods" on={save} onChange={setSave} />
        </>
      )}
      {onEdit && <button type="button" className="fa-line" onClick={onEdit}><span>Edit or delete this food</span><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 5 7 7-7 7" /></svg></button>}

      {sheet && <PicSheet food={pictured} onClose={() => setSheet(false)} onPick={(l) => { setLook({ pic: l.pic, photo: l.photo }); setSheet(false) }} />}
      <Dock className="fa-dock">
        {error && <p className="fa-note warn" role="alert">{error}</p>}
        <button type="submit" form="add-form" className="primary add-go">{toPicks ? 'Set amount,' : 'Add'} {amount > 0 ? `${k(portion.kcal)} kcal` : ''}</button>
      </Dock>
    </form>
  )
}

const num = (v: number) => (v ? String(v) : '')
