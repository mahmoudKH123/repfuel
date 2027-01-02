import { startTransition, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode, type TouchEvent, type RefObject } from 'react'
import { db } from '../db/db'
import { logFood, logQuick, setFoodPicture } from '../db/repo'
import { undoable } from '../db/undo'
import type { Food, FoodCategory, Macros, Unit } from '../db/types'
import { autoKcal, kcalLooksWrong, scaleFood, sum } from '../logic/macros'
import { kindOf, labelGrams, portionOf, type MealItem, type SourceType } from '../logic/meal'
import { formatDay } from '../logic/dates'
import type { AiFood } from '../logic/ai'
import { PICS } from '../logic/foodArt'
import { createPortal, flushSync } from 'react-dom'
import { findFoods, shelves, topOf } from '../logic/shelves'
import { fitStart, leftTarget, type FitState } from '../logic/fit'
import { STEP, availableUnits, convert, fmtQty, labelWithWeight, quickAmounts, servingNoun, toBase, toStored, unitName, type AmountUnit, type UnitInfo } from '../logic/units'
import { FoodForm } from './FoodForm'
import { FitFinder } from './FitFinder'
import { Describe, newMeal, type Meal } from './Describe'
import { NewFood, newFood, type NewFoodState } from './NewFood'
import { firstRows, useFoodList } from '../ui/foodList'
import { GlyphMinus, GlyphPlus, GlyphX } from '../ui/icons'
import { PicSheet, RowPic, WayPic, shownPic } from '../ui/FoodPic'
import { AmountField, Dock, GoButton, IconCamera, SourceLine, SwitchLine, UnitSwitch, cleanNum, glide, gliding, k, leftAfter, lessMotion, macroLetters, macroWords, saveNew, short, type Day } from '../ui/addParts'
import { AddedPlate, FoodPlate, flyTo, type Added, type Dish } from '../ui/FoodPlate'
import { makeSmall } from '../ui/smallPics'
import { foodReady, hotText, thud } from '../ui/foodEngine'
import { afterBubble } from '../ui/tabBubble'
import { plateWorks, reduced } from '../ui/plateGL'
import { haptic } from '../ui/haptic'
import { onListTap } from '../ui/tap'
import { useLeaving } from '../ui/leaving'
import { Stage } from '../ui/Stage'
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
const TITLE: Record<View['kind'], string> = { home: 'Food', describe: 'Describe', new: 'New food', fit: 'By macros', edit: 'Edit food', detail: 'Food' }
/** The pages with the plate on them. */
const PLATED = new Set<View['kind']>(['home', 'describe', 'detail'])
const RISE = 9 // this many rows at the top rise into place
const none: Macros = { kcal: 0, protein: 0, carbs: 0, fat: 0 }

const r1 = (n: number) => Math.round(n * 10) / 10
const each = (m: Macros, f: (v: number) => number): Macros => ({ kcal: f(m.kcal), protein: f(m.protein), carbs: f(m.carbs), fat: f(m.fat) })

export function AddFood({ date, today, onClose, onTabs }: Props) {
  const { stored, logged, week } = useFoodList(date, today)
  const foods = useMemo(() => stored ?? [], [stored])
  const day = week?.days.find((d) => d.date === date)
  // From the tap on Add until you are back at the list, the numbers stay as they were: only the plate counts down.
  const [held, setHeld] = useState<Day | null>(null)
  const full: Day = held ?? { eaten: day?.eaten ?? none, target: day?.target ?? none }
  const eaten = full.eaten.kcal, target = full.target.kcal
  const hold = (on: boolean) => setHeld(on ? full : null)

  const [query, setQuery] = useState('')
  const [view, setView] = useState<View>({ kind: 'home' })
  // Your picks: foods to log together, each with its amount in the food's own unit. `only` = the list shows just them.
  const [picks, setPicks] = useState<{ id: number; amount: number }[]>([])
  const [only, setOnly] = useState(false)
  // The plate is on its way up from the bottom to your picks.
  const [lifting, setLifting] = useState(false)
  // You have been to your picks: the list is simply there when you come back, its rows don't rise again.
  const [been, setBeen] = useState(false)
  const [sheet, setSheet] = useState<number | null>(null)
  const [done, setDone] = useState<false | 'in' | 'out'>(false)
  const [added, setAdded] = useState<Added | null>(null)
  // How many times you added: each time the plate comes up fresh, also when a quick Undo left your picks where they were.
  const [round, setRound] = useState(0)
  // Kept here, so each page is as you left it when you come back to it.
  const [fit, setFit] = useState<FitState | null>(null)
  const [meal, setMeal] = useState<Meal>(newMeal)
  const [fresh, setFresh] = useState<NewFoodState>(newFood)

  // Usually made already (App.tsx). If you were quicker than that: once the bubble has landed.
  useEffect(() => afterBubble(foodReady), [])

  // The meal photo is freed when another one takes its place or the page closes.
  const photoUrl = meal.photo?.url
  useEffect(() => () => { if (photoUrl) URL.revokeObjectURL(photoUrl) }, [photoUrl])

  // Each page starts at its top; the list comes back where you left it.
  const listAt = useRef(0), jumpAt = useRef<JumpAt>({ stuck: false, left: 0 })
  useLayoutEffect(() => {
    if (view.kind === 'home' && !only) scroller()?.scrollTo({ top: listAt.current })
    else scrollToTop()
  }, [view.kind, only])
  const to = (v: View) => {
    if (view.kind === 'home' && !only) listAt.current = scroller()?.scrollTop ?? 0
    setLifting(view.kind === 'home' && !only && (v.kind === 'detail' || v.kind === 'describe'))
    glide(() => setView(v), v.kind === 'home', PLATED.has(v.kind))
  }

  const byId = useMemo(() => new Map(foods.map((f) => [f.id!, f])), [foods])
  const groups = useMemo(() => shelves(foods, logged ?? []), [foods, logged])
  // The list is drawn once, when everything in it has loaded, so nothing jumps: first the foods that fit on the screen, then
  // the rest once the bubble has landed (or as soon as you scroll).
  const ready = !!stored && !!logged && !!week
  const [whole, setWhole] = useState(false)
  // When the page opened with the plate on its way: that brings the rows in (ui/travel.ts), they don't rise by themselves.
  const [opened] = useState(() => (plateWorks() && !reduced() ? performance.now() : -1e4))
  useEffect(() => {
    if (!ready || whole) return
    const s = scroller()
    const cancel = afterBubble(() => startTransition(() => setWhole(true)))
    const scrolled = () => { if (s && s.scrollTop > 0) setWhole(true) }
    s?.addEventListener('scroll', scrolled, { passive: true })
    return () => { cancel(); s?.removeEventListener('scroll', scrolled) }
  }, [ready, whole])
  // The rows on the screen get their small pictures as soon as the list stands still: when you come back they are there at once.
  const listOn = view.kind === 'home' && !only
  useEffect(() => {
    const s = scroller()
    if (!whole || !listOn || !s) return
    let cancel = () => {}, t = 0
    const still = () => {
      const box = s.getBoundingClientRect()
      cancel = makeSmall([...document.querySelectorAll<HTMLImageElement>('.fa-row .fp-dish')].filter((i) => { const r = i.getBoundingClientRect(); return r.bottom > box.top && r.top < box.bottom }).map((i) => i.getAttribute('src')!))
    }
    const wait = () => { window.clearTimeout(t); cancel(); t = window.setTimeout(still, 120) }
    wait()
    s.addEventListener('scroll', wait, { passive: true })
    return () => { window.clearTimeout(t); cancel(); s.removeEventListener('scroll', wait) }
  }, [whole, listOn])
  const drawn = useMemo(() => (whole ? groups : topOf(groups, firstRows())), [groups, whole])
  const q = query.trim()
  const found = useMemo(() => (q ? findFoods(foods, q) : []), [foods, q])
  const picked = picks.map((p) => ({ ...p, food: byId.get(p.id) })).filter((p): p is { id: number; amount: number; food: Food } => !!p.food)
  const amountOf = new Map(picked.map((p) => [p.id, p.amount]))
  const total = sum(picked.map((p) => scaleFood(p.food, p.amount)))
  if (only && !picked.length) setOnly(false)

  const setAmount = (id: number, amount: number) => setPicks((list) => (amount > 0
    ? list.some((p) => p.id === id) ? list.map((p) => (p.id === id ? { ...p, amount } : p)) : [...list, { id, amount }]
    : list.filter((p) => p.id !== id)))
  /** From your picks back to the list, which fades in round the plate. */
  const toList = (first?: () => void) => glide(() => { first?.(); setOnly(false) }, true, true)
  /** Taking the last one off your picks leads back to the list. */
  const change = (id: number, amount: number) => (only && amount <= 0 && picked.length === 1 ? toList(() => setAmount(id, 0)) : setAmount(id, amount))
  const pick = (f: Food, from: Element) => { haptic(); setAmount(f.id!, portionOf(f).start); if (!lessMotion()) flyTo(from, String(f.id)) }

  /** `amount` is in the food's own unit; without one the page opens on your pick, or one portion. */
  const open = (f: Food, amount?: number, from?: 'fit') => {
    const one = portionOf(f)
    const shown = amount === undefined ? { amount: Math.round(((amountOf.get(f.id!) ?? one.start) / one.size) * 100) / 100, initialUnit: one.unit } : { amount }
    to({ kind: 'detail', from, draft: { source: 'saved', food: f, name: f.name, baseAmount: f.baseAmount, unit: f.unit, servingLabel: f.servingLabel ?? fmtAmount(f.baseAmount, f.unit), ...shown, estimate: f.estimate, note: f.needsReview ? f.note ?? 'Check these numbers.' : undefined, ...labelGrams(f), kcal: f.kcal, protein: f.protein, carbs: f.carbs, fat: f.fat } })
  }

  const logging = useRef(false), undone = useRef(false)
  const logPicks = async () => {
    if (logging.current || !picked.length) return
    logging.current = true
    undone.current = false
    const before = picks
    hold(true)
    try {
      await undoable(
        `Added ${picked.length === 1 ? short(picked[0].food.name) : `${picked.length} foods`}`,
        () => db.transaction('rw', db.entries, () => Promise.all(picked.map((p) => logFood(date, p.food, p.amount)))),
        { detail: leftAfter(target, eaten, total.kcal), onUndo: () => { undone.current = true; setPicks((now) => (now.length ? now : before)) } },
      )
      finish(total, true)
    } catch { logging.current = false; hold(false) }
  }

  // After adding, stay on Add food: the plate turns over, counts down to what's left, rolls off, and you're back at the list.
  // Your picks are cleared once they are added, but not after a quick Undo, or when it was a meal or a new food that was added.
  const finish = (m: Macros, picksToo = false) => {
    const minus = (a: Macros, b: Macros): Macros => ({ kcal: a.kcal - b.kcal, protein: a.protein - b.protein, carbs: a.carbs - b.carbs, fat: a.fat - b.fat })
    const was = minus(full.target, full.eaten)
    setAdded({ was, left: minus(was, m), target: full.target, share: target ? (eaten + m.kcal) / target : 0 })
    setDone('in')
    window.setTimeout(() => setDone('out'), 1050)
    window.setTimeout(() => glide(() => {
      if (picksToo && !undone.current) setPicks([])
      logging.current = false
      setQuery('')
      setOnly(false)
      setMeal(newMeal())
      setFresh(newFood())
      listAt.current = 0
      setView({ kind: 'home' })
      scrollToTop()
      setDone(false)
      setAdded(null)
      setHeld(null)
      setRound((n) => n + 1)
    }, true, true), 1265)
  }

  const tabsOn = view.kind === 'home' && picked.length === 0
  // Together with the page, not a frame after it.
  useLayoutEffect(() => { onTabs?.(tabsOn) }, [tabsOn, onTabs])

  const back = () => {
    if (view.kind === 'home') onClose()
    else if (view.kind === 'detail' && view.from) to({ kind: view.from })
    else to({ kind: 'home' })
  }

  // Your picks count here too, as in the calories left.
  const macroLeft = (key: 'protein' | 'carbs' | 'fat') => full.target[key] - full.eaten[key] - total[key]
  const left = day ? leftTarget({ ...none, protein: macroLeft('protein'), carbs: macroLeft('carbs'), fat: macroLeft('fat') }) : null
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

  const row = (f: Food, n: number, mine?: { amount: number; gone: boolean }) => (
    <Row key={f.id} food={f} index={n} opened={opened} amount={mine ? mine.amount : amountOf.get(f.id!)} macros={only} gone={mine?.gone} onRemove={mine && (() => { haptic('drop'); change(f.id!, 0) })}
      onPick={(el) => pick(f, el)} onAmount={(a) => change(f.id!, a)} onOpen={() => open(f)} onPicture={() => setSheet(f.id!)} />
  )
  const sheetFood = sheet === null ? undefined : byId.get(sheet)
  const dayLong = formatDay(date, { weekday: 'long', day: 'numeric', month: 'long' })
  const listed = ready && !q && !only
  // One number everywhere: what's left with your picks in it, as on the plate below.
  const leftNow = target - eaten - total.kcal

  const share = target ? (eaten + total.kcal) / target : 0
  const pickDishes: Dish[] = picked.map((p) => { const pic = shownPic(p.food); return { key: String(p.id), look: p.food, size: pic ? PICS[pic].size : 1 } })
  const Chevron = <svg className="fa-chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 5 7 7-7 7" /></svg>

  return (
    <div className={`addpage hm fa-${view.kind}${view.kind === 'detail' || view.kind === 'describe' || view.kind === 'new' || view.kind === 'edit' ? ' docked' : ''}${view.kind === 'home' && picked.length ? (only ? ' docked checking' : ' picking') : ''}${tabsOn ? ' tabbed' : ''}${(only || view.kind === 'detail' || view.kind === 'describe') && lifting ? ' lifting' : ''}${done ? ' fin' : ''}`} role="dialog" aria-label="Add food">
      {/* Copy of the page background behind the pinned button, so content scrolls under it cleanly. */}
      <div className="aurora add-cover" aria-hidden="true"><Stage /></div>
      <div className="fa-kb" aria-hidden="true" />
      {/* The list has the masthead of Home and Train; its inner pages get a slim one with the way back. */}
      {view.kind === 'home' ? (
        <header className="hm-head fa-mast">
          <small className="hm-kick"><span>{date === today ? 'Today' : dayLong}</span></small>
          <div className="hm-line">
            <h1 className="hm-word"><Word key={only ? 'picks' : 'food'} word={only ? 'Picks' : 'Food'} quick={been} /></h1>
            {only
              ? <button type="button" className="hm-day fa-more" onClick={() => toList()}>Add more</button>
              : target > 0 && <span className="hm-day" style={leftNow < 0 ? { color: hotText(share - 1) } : undefined}>{k(Math.abs(leftNow))} kcal {leftNow < 0 ? 'over' : 'left'}</span>}
          </div>
        </header>
      ) : (
        <header className="fa-top">
          <button onClick={back} aria-label="Back"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 5-7 7 7 7" /></svg></button>
          <h1>{TITLE[view.kind]}</h1>
          <span>{date === today ? 'Today' : formatDay(date, { weekday: 'short', day: 'numeric', month: 'short' })}</span>
        </header>
      )}

      {view.kind === 'home' && (
        <div className="ap-body">
          {!only && <div className="fa-find">
            <label>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4 4" /></svg>
              <input {...WORD} type="search" autoCapitalize="none" enterKeyHint="search" placeholder="Search your foods" value={query} onChange={(e) => { setQuery(e.target.value); setOnly(false) }} aria-label="Search your foods" />
              {query && <button type="button" onClick={() => setQuery('')} aria-label="Clear the search"><GlyphX /></button>}
            </label>
            <button className="fa-pen" onClick={() => byHand()} aria-label="Enter a food by hand">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m4 20 1-4.5L16.5 4a2 2 0 0 1 2.8 0l.7.7a2 2 0 0 1 0 2.8L8.500 19z" /><path d="m14.5 6 3.500 3.500" /></svg>
            </button>
          </div>}

          {listed && (
            <div className="fa-ways">
              <button className="fa-way" onClick={() => describe()}>
                <span className="fa-pic"><WayPic of="describe" /></span>
                <span className="fa-tx"><b>Describe a meal</b><small>Words, a photo, or both</small></span>
                <IconCamera />
              </button>
              {left && (
                <button className="fa-way" onClick={openFit}>
                  <span className="fa-pic"><WayPic of="macros" /></span>
                  <span className="fa-tx"><b>Find by macros</b><small>{left.protein} protein, {left.carbs} carbs, {left.fat} fat left</small></span>
                  {Chevron}
                </button>
              )}
            </div>
          )}

          {listed && groups.length > 1 && <Jump kept={jumpAt} back={listAt.current > 40} groups={groups} onJump={() => { if (!whole) flushSync(() => setWhole(true)) }} />}
          {listed && drawn.map((g, i) => (
            <section key={g.id} className={`fa-group${g.id === 'check' ? ' check' : ''}`} data-group={g.id} aria-label={g.name}>
              <h2>{g.name}<span>{groups.find((x) => x.id === g.id)!.foods.length}</span></h2>
              <ul className="fa-list">{g.foods.map((f, n) => row(f, i === 0 && !been ? n : 99))}</ul>
            </section>
          ))}

          {only && (
            <section aria-label="Your picks">
              <FoodPlate face={{ kind: 'food', macros: total, fill: fillOf(full, total), caption: `${picked.length} ${picked.length === 1 ? 'FOOD' : 'FOODS'}`, share }} dishes={pickDishes} spread="picks"
                label={`${k(total.kcal)} calories picked: ${macroWords(total)}`} onDish={(key) => open(byId.get(Number(key))!)} dishLabel={(key) => `${byId.get(Number(key))?.name}: exact amount`} />
              <PickRows picks={picked} row={(p, n, gone) => row(p.food, n, { amount: p.amount, gone })} />
              <button type="button" className="fa-leave" onClick={() => toList(() => setPicks([]))}>Clear all</button>
            </section>
          )}

          {q && !only && (
            <section className="fa-group" aria-label="Search results">
              {found.length > 0 ? <ul className="fa-list">{found.map((f, n) => row(f, n))}</ul> : <p className="hm-none fa-none">Not in your foods yet.</p>}
              <div className="fa-ways">
                <button className="fa-way" onClick={() => describe(q)}><span className="fa-tx"><b>Estimate “{q}”</b><small>AI looks it up and works out the numbers</small></span>{Chevron}</button>
                <button className="fa-way" onClick={() => byHand(q)}><span className="fa-tx"><b>Enter it yourself</b><small>From the label</small></span>{Chevron}</button>
              </div>
            </section>
          )}
        </div>
      )}

      {view.kind === 'describe' && <Describe meal={meal} set={setMeal} auto={!!view.auto} foods={foods} date={date} day={full} onLabel={label} onHold={hold} onDone={finish} />}
      {view.kind === 'new' && <NewFood food={fresh} set={setFresh} foods={foods} date={date} day={full} onHold={hold} onDone={finish} />}
      {view.kind === 'edit' && <FoodForm food={view.food} onDone={() => to({ kind: 'home' })} />}
      {view.kind === 'fit' && fit && (
        <FitFinder state={fit} set={(f) => setFit((s) => (s ? f(s) : s))} foods={foods} onFood={(r) => open(r.food, r.amount, 'fit')} onIdea={idea} />
      )}
      {view.kind === 'detail' && (
        <Detail
          key={view.draft.name + view.draft.source} draft={view.draft} food={view.draft.food && byId.get(view.draft.food.id!)} day={full} date={date} onHold={hold} onDone={finish}
          onPicture={view.draft.food ? () => setSheet(view.draft.food!.id!) : undefined} onEdit={view.draft.food ? () => to({ kind: 'edit', food: byId.get(view.draft.food!.id!) ?? view.draft.food! }) : undefined}
          // While you are picking foods, the amount goes with your picks instead of being logged straight away.
          toPicks={picked.length && view.draft.food ? (amount) => { setAmount(view.draft.food!.id!, amount); to({ kind: 'home' }) } : undefined}
        />
      )}

      {/* Your picks: the plate looks over the tab bar until you pick a food, then it comes up with the foods on it; the button stays where it is when you check them. */}
      {view.kind === 'home' && createPortal(
        <div className={`ap-layer${done ? ' fin' : ''}${picked.length ? '' : ' peek'}`}>
          {!only && (
            <FoodPlate key={round} at="tray" low={!picked.length} face={{ kind: 'tray', macros: { ...none, kcal: leftNow }, share }} before={picked.length === 1 ? { ...none, kcal: leftNow + total.kcal } : undefined} dishes={pickDishes} spread="row" label={picked.length ? 'Your picks' : 'No foods picked yet'}>
              {picked.length > 0 && <button type="button" className="ap-hit" onClick={() => { haptic(); setQuery(''); listAt.current = scroller()?.scrollTop ?? 0; setLifting(true); setBeen(true); setOnly(true) }} aria-label={`${picked.length} picked, ${k(total.kcal)} calories. Check them`} />}
            </FoodPlate>
          )}
          {picked.length > 0 && <div className="ap-go"><GoButton onTap={() => void logPicks()} small={`${k(total.kcal)} kcal`}>Add {picked.length} {picked.length === 1 ? 'food' : 'foods'}</GoButton></div>}
        </div>, document.body)}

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

      {done && added && createPortal(<AddedPlate added={added} out={done === 'out'} />, document.body)}
    </div>
  )
}

/** The masthead's word drops in, as on Home (ui/DayWord.tsx). The list and the picks are two pages: the old word goes with its page.
    `quick`: with no wait first, when you go back and forth. */
function Word({ word, quick }: { word: string; quick: boolean }) {
  const [now] = useState(() => quick || gliding())
  return <b><span className={now ? 'in cold' : 'in'}>{[...word].map((c, i) => <u key={i} style={{ '--i': i } as CSSProperties}>{c}</u>)}</span></b>
}

interface Pick { id: number; amount: number; food: Food }
/** The foods on your plate; one that is taken off closes up instead of blinking away. */
function PickRows({ picks, row }: { picks: Pick[]; row: (p: Pick, n: number, gone: boolean) => ReactNode }) {
  const shown = useLeaving(picks, (p) => String(p.id), lessMotion() ? 0 : 260)
  return <ul className="fa-list ap-under">{shown.map(({ item, gone }, n) => row(item, n, gone))}</ul>
}

/** How far a swipe opens a row, px: the room of the − and +. */
const SWIPE = 92
/** Swipe a row to the left and Delete comes up in place of its − and +; only one row is open at a time. */
function useSwipeAway(id: string, on: boolean) {
  const [open, setOpen] = useState(false), [drag, setDrag] = useState<number | null>(null)
  const from = useRef<{ x: number; y: number; base: number; axis?: 'h' | 'v' } | null>(null), swiped = useRef({ at: -1e4, del: false })
  useEffect(() => {
    if (!on) return
    const other = (e: Event) => { if ((e as CustomEvent).detail !== id) setOpen(false) }
    window.addEventListener('entry-open', other)
    return () => window.removeEventListener('entry-open', other)
  }, [id, on])
  const end = () => {
    from.current = null
    if (drag === null) return
    swiped.current.at = performance.now()
    setDrag(null)
    setOpen(drag > SWIPE / 2)
    if (drag > SWIPE / 2) window.dispatchEvent(new CustomEvent('entry-open', { detail: id }))
  }
  return {
    open, drag, p: Math.min(1, (drag ?? (open ? SWIPE : 0)) / SWIPE),
    hands: on ? {
      onTouchStart: (e: TouchEvent) => { const t = e.touches[0]; swiped.current = { at: -1e4, del: !!(e.target as Element).closest('.entry-del') }; from.current = e.touches.length === 1 ? { x: t.clientX, y: t.clientY, base: open ? SWIPE : 0 } : null },
      onTouchMove: (e: TouchEvent) => {
        const s = from.current, t = e.touches[0]
        if (!s) return
        const dx = s.x - t.clientX, dy = t.clientY - s.y
        if (!s.axis) {
          if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return
          s.axis = Math.abs(dx) > Math.abs(dy) ? 'h' : 'v'
        }
        if (s.axis === 'h') setDrag(Math.max(0, Math.min(SWIPE, s.base + dx)))
      },
      onTouchEnd: end, onTouchCancel: end,
      // A tap beside Delete only closes it again; the click after a swipe is not a tap.
      onClickCapture: (e: MouseEvent) => {
        const del = !!(e.target as Element).closest('.entry-del')
        if (performance.now() - swiped.current.at < 350 && del === swiped.current.del) e.stopPropagation()
        else if (open && !del) { e.stopPropagation(); setOpen(false) }
      },
    } : {},
  }
}

/** Names that took one line before their food was picked. */
const oneLine = new Set<number>()

/** One food: picture, name, calories. Tap it to pick it; then it has less / amount / more, and its name opens its page. */
function Row({ food: f, index, opened, amount, macros, gone, onPick, onAmount, onOpen, onPicture, onRemove }: {
  food: Food; index: number; opened: number; amount?: number; macros?: boolean
  onPick: (from: Element) => void; onAmount: (a: number) => void; onOpen: () => void; onPicture: () => void
  /** On your plate: a swipe to the left takes it off. `gone`: it was, and is closing up. */
  onRemove?: () => void; gone?: boolean
}) {
  const li = useRef<HTMLLIElement>(null)
  // The top rows come up one after another, each made ready at its own turn: all at once they held up the tab bar's bubble.
  const [rises] = useState(() => index < RISE && performance.now() - opened > 400 && !gliding())
  const [up, setUp] = useState(!rises)
  useEffect(() => {
    if (up) return
    const t = window.setTimeout(() => setUp(true), index * 28)
    return () => window.clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const on = amount !== undefined
  // Its − and amount pop up when you pick it here, not when a page with it already picked comes back.
  const [pop, setPop] = useState(!on)
  if (!on && !pop) setPop(true)
  const one = portionOf(f)
  const m = scaleFood(f, amount ?? one.start)
  const r2 = (v: number) => Math.round(v * 100) / 100
  // Safari drops a tap while the plate is coming up, so picks count when the finger lifts; the click that follows it is not a second one.
  const at = useRef(-1e4)
  // The amount leaves the name less room: it is cut short rather than wrapped, so the rows under it don't jump as you pick.
  const name = useRef<HTMLElement>(null)
  const start = () => {
    if (name.current && name.current.offsetHeight < 30) oneLine.add(f.id!)
    const pic = li.current?.querySelector('.fp'); if (pic) { at.current = performance.now(); onPick(pic) }
  }
  const step = (by: number) => { haptic('tick'); thud(by); onAmount(r2(amount! + by * one.step)) }
  const sw = useSwipeAway(`pick-${f.id}`, !!onRemove)
  useLayoutEffect(() => {
    const el = li.current
    if (!gone || !el) return
    const h = `${el.offsetHeight}px`
    const a = el.animate([{ height: h, minHeight: h, opacity: 1 }, { height: '0px', minHeight: '0px', opacity: 0 }], { duration: 250, easing: 'cubic-bezier(0.3, 0, 0.2, 1)', fill: 'forwards' })
    return () => a.cancel()
  }, [gone])
  return (
    <li ref={li} {...sw.hands} style={onRemove && ({ '--p': sw.p } as CSSProperties)} className={`fa-row${on ? ' on' : ''}${onRemove ? ' sw' : ''}${pop ? ' pop' : ''}${sw.open ? ' open' : ''}${sw.drag !== null ? ' drag' : ''}${gone ? ' off' : ''}${rises ? (up ? ' rise' : ' wait') : ''}`}>
      <button type="button" className="fa-pic" onClick={onPicture} aria-label={`Picture of ${f.name}: change it, set an exact amount or edit`}><RowPic food={f} /></button>
      <button type="button" className="fa-hit" {...(on ? { onClick: () => { if (performance.now() - at.current > 450) onOpen() } } : onListTap(start))} aria-label={on ? `${f.name}: exact amount` : `Add ${f.name}, ${k(m.kcal)} calories`}>
        <span className="fa-tx">
          <b ref={name} className={on && !macros && oneLine.has(f.id!) ? 'one' : undefined}>{f.name}</b>
          <small>{f.needsReview && <em>check</em>}{macros ? macroLetters(m) : `${f.estimate ? 'est. ' : ''}${f.servingLabel ?? fmtAmount(f.baseAmount, f.unit)}`}</small>
        </span>
        {!on && <span className="fa-kc">{k(m.kcal)}</span>}
      </button>
      {on && (
        <>
          <button type="button" className="fa-round" {...onListTap(() => step(-1))} aria-label={`Less ${f.name}`}><span><GlyphMinus /></span></button>
          <output>{fmtQty(r2(amount / one.size), one.unit)}</output>
        </>
      )}
      <button type="button" className="fa-round more" {...onListTap(on ? () => step(1) : start)} aria-label={on ? `More ${f.name}` : `Add ${f.name}`}><span><GlyphPlus /></span></button>
      {onRemove && (
        <button type="button" className={`entry-del${sw.drag !== null ? ' dragging' : ''}`} style={{ visibility: sw.p > 0 ? 'visible' : 'hidden' }} onClick={onRemove} tabIndex={sw.open ? 0 : -1} aria-label={`Delete ${f.name}`}>
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" /></svg>
          Delete
        </button>
      )}
    </li>
  )
}

/** The food groups' names in one line: they follow the scroll, and a tap jumps to that group. Floats under the clock while you scroll. */
interface JumpAt { at?: string; stuck: boolean; left: number }
/** `kept`: how it stood when the list went away. `back`: the list comes back as far down as it was, so it stands like that again at once. */
function Jump({ groups, onJump, kept, back }: { groups: { id: string; name: string; foods: Food[] }[]; onJump: () => void; kept: RefObject<JumpAt>; back: boolean }) {
  const nav = useRef<HTMLElement>(null)
  // Until you scroll it is the first group, whichever that is by then: Recent loads a moment after the rest.
  const [from] = useState(() => (back ? { ...kept.current } : undefined))
  const [at, setNow] = useState(from?.at)
  const now = groups.some((g) => g.id === at) ? at : groups[0]?.id
  const [stuck, setStuck] = useState(!!from?.stuck)
  useLayoutEffect(() => { if (from) nav.current!.firstElementChild!.scrollLeft = from.left }, [from])
  useEffect(() => { Object.assign(kept.current, { at, stuck }) }, [kept, at, stuck])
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
    if (from) look()
    s.addEventListener('scroll', look, { passive: true })
    s.addEventListener('touchstart', free, { passive: true })
    s.addEventListener('wheel', free, { passive: true })
    return () => { s.removeEventListener('scroll', look); s.removeEventListener('touchstart', free); s.removeEventListener('wheel', free) }
  }, [from])
  // Keep the lit name in the middle of the line.
  const first = useRef(!!from)
  useEffect(() => {
    if (first.current) { first.current = false; return }
    const line = nav.current?.firstElementChild as HTMLElement | null
    const b = line?.querySelector<HTMLElement>('[aria-current="true"]')
    if (line && b) line.scrollTo({ left: b.offsetLeft - (line.clientWidth - b.offsetWidth) / 2, behavior: lessMotion() ? 'auto' : 'smooth' })
  }, [now])
  const go = (id: string) => {
    jump.current = Date.now() + 700
    onJump() // the group may not be drawn yet
    setNow(id)
    document.querySelector(`.fa-group[data-group="${id}"]`)?.scrollIntoView({ behavior: lessMotion() ? 'auto' : 'smooth', block: 'start' })
  }
  return (
    <nav ref={nav} className={`fa-jump${stuck ? ' stuck' : ''}`} aria-label="Food groups">
      <div onScroll={(e) => { kept.current.left = e.currentTarget.scrollLeft }}>{groups.map((g) => <button type="button" key={g.id} className={g.id === 'check' ? 'check' : ''} aria-current={g.id === now} onClick={() => go(g.id)}>{g.id === 'check' ? `Check ${g.foods.length}` : g.name}</button>)}</div>
    </nav>
  )
}

/** How far each macro's name is painted on the plate: the share of the day with this food in it. */
const fillOf = (d: Day, m: Macros) => {
  const f = (key: 'protein' | 'carbs' | 'fat') => (d.target[key] ? (d.eaten[key] + m[key]) / d.target[key] : 0)
  return { protein: f('protein'), carbs: f('carbs'), fat: f('fat') }
}

/** A food's own page: its picture, the amount in any unit, and for a new one its numbers and whether to keep it. */
function Detail({ draft, food, day, date, onHold, onDone, onEdit, onPicture, toPicks }: {
  draft: Draft; food?: Food; day: Day; date: string
  onHold: (on: boolean) => void; onDone: (m: Macros) => void; onEdit?: () => void; onPicture?: () => void; toPicks?: (amount: number) => void
}) {
  const isNew = draft.source !== 'saved'
  const eaten = day.eaten.kcal, target = day.target.kcal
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
  const change = (v: number) => { setAmount(v); setError('') }
  const bump = (by: number) => change(Math.max(STEP[unit], Math.round((amount + by * STEP[unit]) * 100) / 100))

  const submit = async () => {
    if (!name.trim()) return setError('Give it a name.')
    if (!(base.kcal > 0) && !(base.protein + base.carbs + base.fat > 0)) return setError('Enter the calories.')
    if (!(amount > 0)) return setError('Pick an amount above 0.')
    if (toPicks) return toPicks(baseAmt)
    if (busy.current) return
    busy.current = true
    onHold(true)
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
      onHold(false)
      return setError('Could not save. Try again.')
    }
    onDone(portion)
  }
  const pic = shownPic(pictured)
  const left = target - eaten - portion.kcal

  return (
    <form id="add-form" className="fa-detail" onSubmit={(e) => { e.preventDefault(); void submit() }}>
      <FoodPlate
        face={{ kind: 'food', macros: portion, fill: fillOf(day, portion), caption: `${fmtQty(amount, unit)}${unit === 'serving' || unit === 'spray' ? ` ${unitName(unit, noun, false, amount)}` : ''}`.toUpperCase(), marks: true, share: target ? (eaten + portion.kcal) / target : 0 }}
        dishes={[{ key: food?.id ? String(food.id) : 'it', look: pictured, size: pic ? Math.max(0.8, PICS[pic].size) : 1 }]} spread="close" onStep={bump}
        label={`${name}: ${k(portion.kcal)} calories, ${macroWords(portion)}`} onDish={onPicture ?? (() => setSheet(true))} dishLabel={() => `Change the picture of ${name}`}
      />
      <div className="ap-body ap-under">
      {isNew ? <input {...WORD} className="fa-title" value={name} onChange={(e) => { setName(e.target.value); setError('') }} placeholder="Name" aria-label="Food" /> : <h2 className="fa-title">{name}</h2>}
      {draft.source === 'label' ? <SourceLine type="label" note={draft.note} /> : draft.webType ? <SourceLine type={draft.webType} site={draft.web} url={draft.webUrl} note={draft.note} /> : draft.note && <p className="fa-small">{draft.note}</p>}

      <div className="fa-line fa-amt">
        <span>I had{other && equiv > 0 && <small>about {fmtQty(equiv, other)}{other === 'serving' ? ` ${unitName('serving', noun, false, equiv)}` : ''}</small>}</span>
        <AmountField key={unit} amount={amount} label={`Amount of ${name} in ${unitName(unit, noun)}`} onChange={change} />
        <em>{unitName(unit, noun, false, amount)}</em>
      </div>
      <div className="fa-quick">
        {quickAmounts(unit, info).map((v) => <button type="button" key={v} aria-pressed={amount === v} onClick={() => { haptic(); thud(1.6); change(v) }}>{fmtQty(v, unit)}</button>)}
      </div>
      {units.length > 1 && (
        <UnitSwitch label="Unit" value={unit} options={units.map((u) => ({ value: u, label: unitName(u, noun, true) }))} onChange={(u) => { if (amount > 0) setAmount(convert(amount, unit, u, info)); setUnit(u); setError('') }} />
      )}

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
          {kcalLooksWrong(base) && <p className="fa-check">Calories don’t match the macros. Check them.</p>}
          <SwitchLine label="Save to my foods" on={save} onChange={setSave} />
        </>
      )}
      {onEdit && <button type="button" className="fa-line" onClick={onEdit}><span>Edit or delete this food</span><svg className="fa-chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 5 7 7-7 7" /></svg></button>}
      </div>

      {sheet && <PicSheet food={pictured} onClose={() => setSheet(false)} onPick={(l) => { setLook({ pic: l.pic, photo: l.photo }); setSheet(false) }} />}
      <Dock className="fa-dock">
        {error && <p className="fa-note warn" role="alert">{error}</p>}
        <GoButton form="add-form" small={target > 0 && amount > 0 ? `${k(Math.abs(left))} kcal ${left < 0 ? 'over' : 'left'} after this` : undefined}>{toPicks ? 'Set amount' : `Add ${amount > 0 ? `${k(portion.kcal)} kcal` : ''}`}</GoButton>
      </Dock>
    </form>
  )
}

const num = (v: number) => (v ? String(v) : '')
