import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { logQuick } from '../db/repo'
import type { Food, Macros } from '../db/types'
import { undoable } from '../db/undo'
import { askPhoto, askSearch, photoToBase64, type AiFood, type SearchCtx, type SearchEvent } from '../logic/ai'
import { PICS, picFor, scanFoods } from '../logic/foodArt'
import { buildItems, keepChoices, cycleUnit, foodsContext, itemInfo, itemMacros, kindOf, mealTotals, toFood, plainMeal, type AiMeal, type MealItem } from '../logic/meal'
import { foodsFor } from '../logic/shelves'
import { availableUnits, convert, fmtQty, servingNoun, toStored, unitName, type AmountUnit } from '../logic/units'
import { FoodPic, PicSheet, picUrl, shownPic, type Look } from '../ui/FoodPic'
import { AmountStep, Dock, GoButton, IconCamera, SourceLine, SwitchLine, k, leftAfter, lessMotion, macroText, macroWords, saveNew, short, type Day } from '../ui/addParts'
import { FoodPlate, type Dish } from '../ui/FoodPlate'
import { settle } from '../ui/foodEngine'
import { haptic } from '../ui/haptic'
import { SENTENCE, WORD } from '../ui/keys'
import { foodPhoto } from '../ui/photo'
import { scroller } from '../ui/scroller'

/** Everything on the Describe page, kept by Add food so going back and forth never loses a result you paid for. */
export interface Meal {
  text: string
  photo?: { file: File; url: string }
  phase: 'write' | 'busy' | 'done'
  name: string
  items: MealItem[]
  /** Amounts as the AI guessed them from the photo, for Smaller / Bigger. */
  guess?: Record<string, { amount: number; unit: AmountUnit }>
  /** The AI's conversation so far, so a fix continues it. Missing after a photo with no words (that one can't be continued). */
  ctx?: SearchCtx
  /** The item open under the total. */
  cur: string
  /** One line under the button: what the AI is doing, or what went wrong. */
  note: string
  warn?: boolean
  /** Goes up with every result, so the numbers count in again after a fix. */
  rev: number
}
export const newMeal = (text = ''): Meal => ({ text, phase: 'write', name: '', items: [], cur: '', note: '', rev: 0 })

interface Props {
  meal: Meal
  set: (f: (m: Meal) => Meal) => void
  /** Start the estimate straight away (you came from "Estimate …" in the search). */
  auto: boolean
  foods: Food[]
  date: string
  day: Day
  /** A nutrition label: it is one food, so it opens on its own page. */
  onLabel: (f: AiFood) => void
  /** Adding: the day's numbers stay as they are until the plate has counted them down. */
  onHold: (on: boolean) => void
  onDone: (m: Macros) => void
}

const r1 = (n: number) => Math.round(n * 10) / 10
const itemLook = (i: MealItem): Look => ({ ...itemMacros(i), name: i.name, pic: i.pic, photo: i.photo, category: kindOf(i), unit: i.food?.unit ?? i.baseUnit, servingLabel: i.food?.servingLabel })
const plateLook = (name: string): Look => ({ name, category: 'restaurant', kcal: 0, protein: 0, carbs: 0, fat: 0 })

/** Same dish, same key, so it glides to its new place instead of dropping in again when the AI answers. */
function withKeys<T>(list: T[], keyOf: (x: T) => string): [string, T][] {
  const seen: Record<string, number> = {}
  return list.map((x) => { const key = keyOf(x); const n = (seen[key] = (seen[key] ?? 0) + 1); return [n > 1 ? `${key}#${n}` : key, x] })
}

export function Describe({ meal, set, auto, foods, date, day, onLabel, onHold, onDone }: Props) {
  const eaten = day.eaten.kcal, target = day.target.kcal
  const { text, photo, phase, items, cur, note, rev } = meal
  const [settled, setSettled] = useState(true)
  const [sheet, setSheet] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const run = useRef(0)
  const busyNow = useRef(false)
  // Leaving the page drops an estimate still running; what you wrote stays.
  useEffect(() => () => { run.current++; if (busyNow.current) set((m) => (m.phase === 'busy' ? { ...m, phase: 'write', note: '' } : m)) }, [set])

  // Half-typed words nobody recognises wait for a pause, so nothing drops on the table by mistake.
  useEffect(() => {
    if (settled) return
    const t = window.setTimeout(() => setSettled(true), 900)
    return () => window.clearTimeout(t)
  }, [text, settled])
  const heard = useMemo(() => scanFoods(text).filter((d) => settled || !d.open), [text, settled])
  const done = phase === 'done'

  const sum = mealTotals(items)
  const on = items.filter((i) => i.on)
  const seen = useReveal(done ? on.length : 0, rev)
  // Same dish, same key, so it glides to its new place when the AI answers.
  const keyed = useMemo(() => withKeys(on, (i) => shownPic({ name: i.name, pic: i.pic, photo: i.photo }) ?? `?${i.name}`), [items]) // eslint-disable-line react-hooks/exhaustive-deps
  const dishes: Dish[] = useMemo(() => done
    ? keyed.map(([key, i]) => { const pic = shownPic(i); return { key, look: itemLook(i), size: pic ? PICS[pic].size : 1, spot: photo && i.spot ? { u: i.spot.u, v: i.spot.v } : undefined } })
    : heard.map((d) => ({ key: d.pic ? d.key : `?${d.name}`, look: { ...plateLook(d.name), pic: d.pic ?? undefined }, size: d.pic ? PICS[d.pic].size : 1 })),
  [done, keyed, heard, photo])
  const itemOf = (key: string) => keyed.find((x) => x[0] === key)?.[1]
  const open = done ? on.find((i) => i.key === cur) : undefined

  const write = (patch: Partial<Meal>) => {
    run.current++
    busyNow.current = false
    // Changing what you wrote (or the photo) starts over: the old numbers are not for this meal any more.
    set((m) => ({ ...m, phase: 'write', items: [], guess: undefined, ctx: undefined, note: '', warn: false, ...patch }))
  }
  const type = (v: string) => { setSettled(false); write({ text: v.replace(/\n/g, ' ') }) }
  const addPhoto = (file?: File) => { if (file) write({ photo: { file, url: URL.createObjectURL(file) } }) }
  const noPhoto = () => write({ photo: undefined })

  /** Puts an AI answer on the table. */
  const show = async (res: AiMeal, extra: { ctx?: SearchCtx; guessed: boolean; note?: string; fixed?: boolean }) => {
    let list = buildItems(res, foods)
    if (extra.fixed) list = keepChoices(list, items)
    // A food with no picture of its own gets its part of your photo; one food alone gets the whole photo.
    if (photo) {
      list = await Promise.all(list.map(async (i) => {
        if (i.food || i.photo || i.pic || picFor(i.name) || (!i.spot && list.length > 1)) return i
        return { ...i, photo: await foodPhoto(photo.url, list.length > 1 ? i.spot : undefined).catch(() => undefined) }
      }))
    }
    const first = list.find((i) => i.ask) ?? list[0]
    return (m: Meal): Meal => ({
      ...m, phase: 'done', name: (extra.fixed ? plainMeal(res.name) : res.name) || first.name, items: list, ctx: extra.ctx, cur: list.length === 1 || first.ask ? first.key : '', rev: m.rev + 1, note: extra.note ?? '', warn: !!extra.note,
      // Only amounts the AI had to judge from the photo: not a saved food, a weight you wrote, or pieces you counted.
      guess: extra.guessed ? Object.fromEntries(list.filter((i, n) => !i.food && !res.items[n].statedWeight && !res.items[n].photoCount).map((i) => [i.key, { amount: i.amount, unit: i.unit }])) : undefined,
    })
  }

  const say = (id: number, line: string) => { if (run.current === id) set((m) => ({ ...m, note: line, warn: false })) }
  const steps = (id: number, withPhoto: boolean) => (e: SearchEvent) => {
    if (e.t === 'start') say(id, withPhoto ? 'Reading your words and the photo together' : 'Reading what you wrote')
    else if (e.t === 'plan') say(id, e.queries.length ? `Looking up ${e.queries[0]}${e.queries.length > 1 ? ` and ${e.queries.length - 1} more` : ''}` : 'No web search needed')
    else if (e.t === 'read') say(id, e.count ? `Found ${e.count} result${e.count === 1 ? '' : 's'}${e.sites.length ? ` on ${e.sites[0]}` : ''}` : 'Nothing online, working it out')
    else if (e.t === 'think') say(id, 'Working out the numbers')
    else if (e.t === 'item') say(id, e.kcal ? `${e.name}, ${k(e.kcal)} kcal` : e.name)
    else if (e.t === 'retry') say(id, 'First try failed, trying again')
  }

  const estimate = async () => {
    const words = text.trim()
    if (phase === 'busy' || (!words && !photo)) return
    const id = ++run.current
    busyNow.current = true
    setSettled(true)
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    set((m) => ({ ...m, phase: 'busy', note: photo ? 'Getting the photo ready' : 'Sending', warn: false }))
    try {
      let img: { image: string; mimeType: string } | undefined
      if (photo) {
        try { img = await photoToBase64(photo.file) } catch { throw new Error('Could not open that photo. Try another one.') }
      }
      let next: (m: Meal) => Meal
      if (words) {
        const res = await askSearch(words, foodsContext(foodsFor(foods, words)), steps(id, !!img), undefined, img)
        next = await show(res.meal, { ctx: res.ctx, guessed: res.photoUsed, note: img && !res.photoUsed ? 'The AI only used your words this time, not the photo' : undefined })
      } else {
        const res = await askPhoto(img!, foodsContext(foods), (e) => {
          if (e.t === 'start') say(id, 'Looking at the photo')
          else if (e.t === 'kind') say(id, e.kind === 'label' ? 'Nutrition label found, reading it' : e.kind === 'food' ? 'Working out the portions' : 'Looking again')
          else if (e.t === 'seen') say(id, e.text)
          else if (e.t === 'item') say(id, e.kcal ? `${e.name}, ${k(e.kcal)} kcal` : e.name)
          else if (e.t === 'check') say(id, "The numbers didn't add up, reading them again")
          else if (e.t === 'retry') say(id, 'First try failed, trying again')
        })
        if (run.current !== id) return
        if (res.kind === 'label') {
          busyNow.current = false
          set((m) => ({ ...m, phase: 'write', note: '' }))
          return onLabel(res.food)
        }
        if (res.kind === 'none') throw new Error(res.note)
        next = await show(res.meal, { guessed: true })
      }
      if (run.current !== id) return
      busyNow.current = false
      set(next)
    } catch (e) {
      if (run.current !== id) return
      busyNow.current = false
      set((m) => ({ ...m, phase: 'write', note: e instanceof Error && e.message ? e.message : 'Something went wrong. Try again.', warn: true }))
    }
  }
  const started = useRef(false)
  useEffect(() => { if (auto && !started.current) { started.current = true; void estimate() } })

  // "It was 3 eggs, no oil": the AI continues the same conversation (same pages, its last answer) and this page updates.
  const fix = async (correction: string, file: File | undefined, onStep: (s: string) => void) => {
    const id = ++run.current
    let img: { image: string; mimeType: string } | undefined
    if (file) {
      try { img = await photoToBase64(file) } catch { throw new Error('Could not open that photo. Try another one.') }
    }
    const current = on.map((i) => `${i.name}${i.food ? ' (saved food)' : ''}${i.source ? ` (from ${i.source})` : ''}: ${fmtQty(i.amount, i.unit)} ${unitName(i.unit, servingNoun(i.servingLabel), false, i.amount)} = ${macroText(itemMacros(i))}`).join('\n')
    const res = await askSearch(text.trim() || meal.name, foodsContext(foodsFor(foods, `${text}, ${correction}`)), (e) => {
      if (e.t === 'start') onStep(img ? 'Reading your photo' : 'Reading your fix')
      else if (e.t === 'plan') onStep(e.queries.length ? `Looking up ${e.queries[0]}` : 'No new search needed')
      else if (e.t === 'read') onStep(`Found ${e.count} result${e.count === 1 ? '' : 's'}${e.sites.length ? ` on ${e.sites[0]}` : ''}`)
      else if (e.t === 'think') onStep('Updating the numbers')
      else if (e.t === 'item') onStep(`Updated ${e.name}`)
    }, { text: correction || '(photo)', current, photo: img, ctx: meal.ctx })
    if (run.current !== id) return
    set(await show(res.meal, { ctx: res.ctx ?? meal.ctx, guessed: false, fixed: true, note: img && !res.photoUsed ? 'The AI could not use that photo, only your words' : undefined }))
  }

  const change = (key: string, patch: Partial<MealItem>) => set((m) => ({ ...m, items: m.items.map((i) => (i.key === key ? { ...i, ...patch } : i)), ...(patch.amount === undefined ? {} : { name: plainMeal(m.name) }), note: '', warn: false }))
  const left = target - eaten - sum.kcal
  const asking = on.find((i) => i.ask)
  const empty = on.some((i) => !(i.amount > 0))

  const add = async () => {
    if (saving || !on.length || asking || empty) return
    if (on.some((i) => i.save && !i.food && !i.name.trim())) return set((m) => ({ ...m, note: 'Name the food you want to save.', warn: true }))
    setSaving(true)
    onHold(true)
    const total = { kcal: Math.round(sum.kcal), protein: r1(sum.protein), carbs: r1(sum.carbs), fat: r1(sum.fat) }
    // One food is logged as that food; more are logged as one meal.
    const one = items.length === 1 ? on[0] : undefined
    const name = (one ? one.name : meal.name).trim() || on.map((i) => i.name).join(', ')
    try {
      // Saved before (and outside) the undo step: Undo takes the meal off the day but keeps the foods in Your foods.
      const ids = new Map<string, number>()
      for (const i of on) if (i.save && !i.food) ids.set(i.key, await saveNew(toFood(i)))
      await undoable(`Added ${ids.size ? 'and saved ' : ''}${short(name)}`, () => logQuick(date, {
        name, estimate: on.some((i) => i.estimate), ...total,
        ...(one ? { foodId: one.food?.id ?? ids.get(one.key), ...toStored(one.amount, one.unit) } : { amount: 1, unit: 'serving' as const }),
      }), { detail: leftAfter(target, eaten, sum.kcal) })
    } catch {
      setSaving(false)
      onHold(false)
      return set((m) => ({ ...m, note: 'Could not save. Try again.', warn: true }))
    }
    onDone(sum)
  }

  const go = phase === 'busy' ? 'Working it out'
    : !done ? (photo && !text.trim() ? 'Read the photo' : 'Estimate')
      : asking ? `${fmtQty(asking.amount, 'serving')} or ${asking.ask}?`
        : !on.length ? 'Nothing to add' : empty ? 'Set the amount'
          : on.length < items.length ? `Add ${on.length} of ${items.length}` : `Add ${k(sum.kcal)} kcal`

  // Counted in one food after the other; after that the plate simply follows the amounts.
  const counted = done && seen < on.length ? mealTotals(on.slice(0, seen)) : sum
  const fill = (key: 'protein' | 'carbs' | 'fat') => (day.target[key] ? (day.eaten[key] + counted[key]) / day.target[key] : 0)
  const box = useRoom(done)
  const toggle = (key: string) => { haptic(); set((m) => ({ ...m, cur: m.cur === key ? '' : key })) }

  return (
    <div className={`fa-write${done ? ' done' : ''}`}>
      <Sentence text={text} marks={done ? [] : heard} onChange={type} onDone={() => setSettled(true)} />
      <div ref={box} className="fa-room">
        <FoodPlate
          face={done
            ? { kind: 'food', macros: counted, fill: { protein: fill('protein'), carbs: fill('carbs'), fat: fill('fat') }, caption: on.length > 1 ? `${on.length} FOODS` : '', share: target ? (eaten + counted.kcal) / target : 0 }
            : { kind: 'blank', macros: counted, caption: heard.length ? `${heard.length} FOODS` : 'WHAT DID YOU EAT?', names: heard.map((d) => d.name.toUpperCase()), share: target ? eaten / target : 0 }}
          dishes={photo && !done ? [] : dishes} spread={done ? 'close' : 'wide'} photo={done ? undefined : photo?.url} reading={phase === 'busy'}
          sel={open && keyed.find((x) => x[1].key === open.key)?.[0]} hop={done && seen > 0 && seen <= keyed.length ? keyed[seen - 1]?.[0] : undefined}
          label={done ? `${k(sum.kcal)} calories, ${macroWords(sum)}` : 'Your plate'}
          onDish={done && on.length > 1 ? (key) => { const i = itemOf(key); if (i) toggle(i.key) } : undefined} dishLabel={(key) => itemOf(key)?.name ?? ''}
          onRemovePhoto={phase === 'busy' || done ? undefined : noPhoto}
        />
      </div>

      {done && (
        <section className="fa-result ap-body ap-under" aria-label="Result">
          {items.length > 1 && <input {...WORD} className="fa-title" value={meal.name} onChange={(e) => set((m) => ({ ...m, name: e.target.value }))} placeholder="Meal name" aria-label="Meal name" />}
          <ul className="fa-list">
            {on.map((i, n) => (
              <Item key={`${rev}-${i.key}`} item={i} open={open?.key === i.key} counted={n < seen} guess={meal.guess?.[i.key]} alone={items.length === 1}
                onOpen={() => toggle(i.key)} onChange={(p) => change(i.key, p)} onPicture={() => setSheet(i.key)} />
            ))}
          </ul>
          {on.length < items.length && (
            <p className="fa-off">Left out: {items.filter((i) => !i.on).map((i) => <button type="button" key={i.key} onClick={() => change(i.key, { on: true })}>{i.name}, put back</button>)}</p>
          )}
          {meal.guess && Object.keys(meal.guess).length > 0 && <p className="fa-small">Amounts you didn’t write are guessed from the photo. Check them before adding.</p>}
          {(meal.ctx || text.trim()) && <FixBox key={rev} onFix={fix} />}
        </section>
      )}

      {sheet && items.find((i) => i.key === sheet) && (
        <PicSheet food={itemLook(items.find((i) => i.key === sheet)!)} onClose={() => setSheet(null)} onPick={(l) => {
          change(sheet, { pic: l.pic, photo: l.photo, hint: undefined })
          setSheet(null)
        }} />
      )}

      <Dock className="fa-dock">
        <div className="fa-dock-row">
          <label className={`lf-side fa-sq${photo && done ? ' has' : ''}`}>
            <IconCamera />
            {photo && <img src={photo.url} alt="" />}
            <input className="visually-hidden" type="file" accept="image/*" disabled={phase === 'busy' || saving} aria-label={photo ? 'Change the photo' : 'Add a photo of the food or its label'} onChange={(e) => { addPhoto(e.target.files?.[0]); e.target.value = '' }} />
          </label>
          <GoButton disabled={phase === 'busy' || saving || (done ? !on.length || !!asking || empty : !text.trim() && !photo)} onTap={() => void (done ? add() : estimate())}
            small={done && on.length && !asking && !empty && target > 0 && !note ? `${on.length < items.length ? `${k(sum.kcal)} kcal, ` : ''}${k(Math.abs(left))} kcal ${left < 0 ? 'over' : 'left'} after this` : undefined}>{go}</GoButton>
        </div>
        {(note || !done) && <p className={`fa-note${meal.warn ? ' warn' : ''}`} role="status">{note || (photo ? (text.trim() ? 'Your words and the photo are read together' : 'Best with words too: how much, how it was cooked') : text ? '' : 'Words, a photo of the food or its label, or both')}</p>}
      </Dock>
    </div>
  )
}

/** The plate is as big as the room between what you write and the button, and rests in the middle of it; the keyboard
 *  makes it smaller, not covered. With an answer it goes up, to make room for the foods. */
function useRoom(done: boolean) {
  const box = useRef<HTMLDivElement>(null)
  const measure = useCallback(() => {
    const s = scroller(), el = box.current
    if (!s || !el) return
    const kb = 'kb' in document.documentElement.dataset
    const gap = parseFloat(getComputedStyle(el).marginTop) || 0
    const top = el.getBoundingClientRect().top - s.getBoundingClientRect().top + s.scrollTop - gap + 12
    // The page runs on under the keyboard: only what it leaves counts.
    const tall = kb && window.visualViewport ? Math.min(s.clientHeight, window.visualViewport.height) : s.clientHeight
    const most = Math.min(s.clientWidth / 2 - 20, 186), room = tall - top - (kb ? 84 : 128)
    const r = Math.round(done && !kb ? most : Math.max(70, Math.min(most, (room - 18) / 2)))
    el.style.setProperty('--hm-pr', `${r}px`)
    el.style.marginTop = `${12 + (done ? 0 : Math.max(0, Math.round((room - 2 * r - 18) * 0.4)))}px`
    settle()
  }, [done])
  useLayoutEffect(measure)
  useEffect(() => {
    const s = scroller()
    if (!s) return
    const ro = new ResizeObserver(measure)
    ro.observe(s)
    window.visualViewport?.addEventListener('resize', measure)
    return () => { ro.disconnect(); window.visualViewport?.removeEventListener('resize', measure) }
  }, [measure])
  return box
}

/** Shows the calories one dish after the other, so the total adds up in front of you. */
function useReveal(count: number, rev: number): number {
  const [state, setState] = useState({ rev: -1, n: 0 })
  const n = state.rev === rev ? state.n : 0
  useEffect(() => {
    if (!count || n >= count) return
    if (lessMotion()) return setState({ rev, n: 99 })
    const t = window.setTimeout(() => setState({ rev, n: n + 1 }), n ? Math.min(330, 1800 / count) : 420)
    return () => window.clearTimeout(t)
  }, [count, n, rev])
  // Once everything is counted, taking a dish off or putting it back must not replay it.
  return n
}

/** The sentence: large text you type into, with the foods it recognised in full colour. */
function Sentence({ text, marks, onChange, onDone }: { text: string; marks: { b: number; e: number; pic: string | null }[]; onChange: (v: string) => void; onDone: () => void }) {
  const parts: { t: string; on?: 'yes' | 'no' }[] = []
  let at = 0
  for (const m of marks) {
    if (m.b > at) parts.push({ t: text.slice(at, m.b) })
    parts.push({ t: text.slice(m.b, m.e), on: m.pic ? 'yes' : 'no' })
    at = m.e
  }
  parts.push({ t: `${text.slice(at)}\u200b` })
  return (
    <div className={`fa-say${marks.length ? '' : ' plain'}`}>
      <div className="fa-mirror" aria-hidden="true">{parts.map((p, i) => (p.on ? <u key={i} className={p.on}>{p.t}</u> : <span key={i}>{p.t}</span>))}</div>
      <textarea
        {...SENTENCE} autoCorrect="off" spellCheck={false} rows={1} enterKeyHint="done" value={text} placeholder="2 eggs, baladi bread, foul…" aria-label="What did you eat"
        onChange={(e) => onChange(e.target.value)} onBlur={onDone}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur() } }}
      />
    </div>
  )
}

const SIZES = [['Smaller', 0.75], ['As guessed', 1], ['Bigger', 1.33]] as const

/** One food of the meal: a row like Home's. Tap it for its amount, where the numbers came from, its picture, and whether to keep it. */
function Item({ item: i, open, counted, guess, alone, onOpen, onChange, onPicture }: { item: MealItem; open: boolean; counted: boolean; guess?: { amount: number; unit: AmountUnit }; alone: boolean; onOpen: () => void; onChange: (p: Partial<MealItem>) => void; onPicture: () => void }) {
  const m = itemMacros(i)
  const noun = servingNoun(i.servingLabel)
  const much = `${fmtQty(i.amount, i.unit)} ${unitName(i.unit, noun, false, i.amount)}`
  if (i.ask) {
    return (
      <li className="fa-item"><div className="fa-ask">
        <div><b>The photo shows {i.ask} {unitName('serving', noun, false, i.ask)}</b><small>You wrote {fmtQty(i.amount, 'serving')}. Which one is right?</small></div>
        <button type="button" onClick={() => onChange({ ask: undefined })}>{fmtQty(i.amount, 'serving')}</button>
        <button type="button" onClick={() => onChange({ amount: i.ask, ask: undefined })}>{i.ask}</button>
      </div></li>
    )
  }
  const units = availableUnits(itemInfo(i)).filter((u): boolean => u !== 'l')
  const other = units.find((u) => u !== i.unit)
  const equiv = other && i.amount > 0 ? convert(i.amount, i.unit, other, itemInfo(i)) : 0
  const base = guess ? convert(guess.amount, guess.unit, i.unit, itemInfo(i)) : 0
  const round = (v: number) => (i.unit === 'serving' ? Math.max(0.25, Math.round(v * 4) / 4) : Math.max(1, Math.round(v / 5) * 5))
  // The AI only suggests a picture; it is used when you say yes.
  const hint = !i.food && !i.photo && !i.pic && !picFor(i.name) && i.hint && PICS[i.hint] ? i.hint : undefined
  return (
    <li className={`fa-item${open ? ' open' : ''}`}>
      <div className="fa-item-top">
        <button type="button" className="fa-pic" onClick={open && !i.food ? onPicture : onOpen} aria-label={open && !i.food ? `Change the picture of ${i.name}` : `${i.name}: ${open ? 'close' : 'open'}`}><FoodPic food={itemLook(i)} /></button>
        <button type="button" className="fa-hit" onClick={onOpen} aria-expanded={open}>
          <span className="fa-tx"><b>{i.name}</b><small>{open ? macroWords(m) : much}</small></span>
          <span className={`fa-kc${counted ? '' : ' wait'}`}>{k(m.kcal)}</span>
        </button>
      </div>
      {open && <div className="fa-open">
      <div className="fa-line fa-amt">
        <span>{units.length > 1
          ? <button type="button" className="fa-unit" onClick={() => onChange(cycleUnit(i))} aria-label={`Counted in ${unitName(i.unit, noun)}. Tap to use ${unitName(other!, noun)}`}>{unitName(i.unit, noun, false, i.amount)}<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7 10l5-5 5 5M7 14l5 5 5-5" /></svg></button>
          : unitName(i.unit, noun, false, i.amount)}
          {other && equiv > 0 && <small>about {fmtQty(equiv, other)}{other === 'serving' ? ` ${unitName('serving', noun, false, equiv)}` : ''}</small>}
        </span>
        <AmountStep key={i.unit} amount={i.amount} unit={i.unit} noun={noun} name={i.name} onChange={(amount) => onChange({ amount })} />
      </div>
      {guess && base > 0 && (
        <div className="add-size" role="group" aria-label="Portion size">
          {SIZES.map(([label, f]) => { const v = f === 1 ? base : round(base * f); return <button type="button" key={label} aria-pressed={Math.abs(i.amount - v) < 1e-6} onClick={() => onChange({ amount: v })}>{label}</button> })}
        </div>
      )}
      {!i.food && <label className="fa-line fa-namer"><span>Name</span><input {...WORD} value={i.name} onChange={(e) => onChange({ name: e.target.value })} aria-label="Name of this food" /></label>}
      {i.food
        ? <div className="src compact"><span className="src-head"><span className="src-kind">Your saved food</span></span><span className="src-note">Uses the numbers you saved</span></div>
        : <SourceLine type={i.sourceType ?? 'estimate'} site={i.source} url={i.sourceUrl} note={i.note || i.servingLabel} />}
      {hint && (
        <div className="fa-ask fa-hint">
          <img src={picUrl(hint)} alt="" />
          <div><b>Use this picture?</b><small>{PICS[hint].name}, the closest one we have</small></div>
          <button type="button" onClick={() => onChange({ hint: undefined })}>No</button>
          <button type="button" onClick={() => onChange({ pic: hint, hint: undefined })}>Yes</button>
        </div>
      )}
      {!i.food && <SwitchLine label="Save to my foods" on={i.save} onChange={(save) => onChange({ save })} />}
      {!alone && <button type="button" className="fa-leave" onClick={() => onChange({ on: false })}>I didn’t have this</button>}
      </div>}
    </li>
  )
}

/** "Not quite right?": type a correction and/or add a photo (label or the food); the AI updates this same page. */
function FixBox({ onFix }: { onFix: (text: string, photo: File | undefined, onStep: (s: string) => void) => Promise<void> }) {
  const [text, setText] = useState('')
  const [step, setStep] = useState('')
  const [photo, setPhoto] = useState<{ file: File; url: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo.url) }, [photo])
  const go = async () => {
    const t = text.trim()
    if ((!t && !photo) || busy) return
    setBusy(true)
    setError('')
    setStep('Sending to AI')
    // On success the page shows the fixed numbers with a fresh box.
    try { await onFix(t, photo?.file, setStep) } catch (e) { setError(e instanceof Error ? e.message : 'Something went wrong.') }
    setBusy(false)
  }
  return (
    <div className="fa-fix">
      <label htmlFor="fa-fix">Not quite right? Tell the AI</label>
      <div className="fa-fix-row">
        <label className={`fa-fix-cam${photo ? ' has' : ''}`}>
          <IconCamera />
          {photo && <img src={photo.url} alt="" />}
          <input className="visually-hidden" type="file" accept="image/*" disabled={busy} aria-label={photo ? 'Change the photo for the fix' : 'Add a photo: the label or the food'} onChange={(e) => { const f = e.target.files?.[0]; if (f) { setPhoto({ file: f, url: URL.createObjectURL(f) }); setError('') } e.target.value = '' }} />
        </label>
        <input
          {...SENTENCE} id="fa-fix" value={text} disabled={busy} enterKeyHint="send" placeholder={photo ? 'Anything to add?' : 'It was 3 eggs, no oil'}
          onChange={(e) => { setText(e.target.value); setError('') }}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void go() } }}
        />
        <button type="button" disabled={(!text.trim() && !photo) || busy} onClick={() => void go()}>{busy ? 'Fixing' : 'Fix'}</button>
      </div>
      {photo && !busy && <button type="button" className="fa-leave" onClick={() => setPhoto(null)}>Remove this photo</button>}
      <p className={error ? 'warn' : ''} role="status">{error || (busy ? step : '')}</p>
    </div>
  )
}
