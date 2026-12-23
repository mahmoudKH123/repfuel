import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { logQuick } from '../db/repo'
import type { Food } from '../db/types'
import { undoable } from '../db/undo'
import { askPhoto, askSearch, photoToBase64, type AiFood, type SearchCtx, type SearchEvent } from '../logic/ai'
import { PICS, picFor, scanFoods } from '../logic/foodArt'
import { buildItems, keepChoices, cycleUnit, foodsContext, itemInfo, itemMacros, kindOf, mealTotals, toFood, plainMeal, type AiMeal, type MealItem } from '../logic/meal'
import { foodsFor } from '../logic/shelves'
import { availableUnits, convert, fmtQty, servingNoun, toStored, unitName, type AmountUnit } from '../logic/units'
import { FoodPic, PicSheet, picUrl, shownPic, type Look } from '../ui/FoodPic'
import { AmountStep, Dock, IconCamera, SourceLine, SwitchLine, Total, k, leftAfter, lessMotion, macroText, saveNew, short } from '../ui/addParts'
import { GlyphX } from '../ui/icons'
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
  eaten: number
  target: number
  /** A nutrition label: it is one food, so it opens on its own page. */
  onLabel: (f: AiFood) => void
  onDone: () => void
}

/** One dish on the table. */
interface Dish { key: string; name: string; look: Look; size: number; tag?: string; ask?: boolean }

const r1 = (n: number) => Math.round(n * 10) / 10
const itemLook = (i: MealItem): Look => ({ ...itemMacros(i), name: i.name, pic: i.pic, photo: i.photo, category: kindOf(i), unit: i.food?.unit ?? i.baseUnit, servingLabel: i.food?.servingLabel })
const plateLook = (name: string): Look => ({ name, category: 'restaurant', kcal: 0, protein: 0, carbs: 0, fat: 0 })

/** Same dish, same key, so it glides to its new place instead of dropping in again when the AI answers. */
function withKeys<T>(list: T[], keyOf: (x: T) => string): [string, T][] {
  const seen: Record<string, number> = {}
  return list.map((x) => { const key = keyOf(x); const n = (seen[key] = (seen[key] ?? 0) + 1); return [n > 1 ? `${key}#${n}` : key, x] })
}

export function Describe({ meal, set, auto, foods, date, eaten, target, onLabel, onDone }: Props) {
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
  const dishes: Dish[] = useMemo(() => done
    ? withKeys(on, (i) => shownPic({ name: i.name, pic: i.pic, photo: i.photo }) ?? `?${i.name}`).map(([key, i], n) => {
      const pic = shownPic(i)
      return { key, name: i.name, look: itemLook(i), size: pic ? PICS[pic].size : 1, ask: !!i.ask, tag: n < seen ? (i.ask ? `${i.ask}?` : k(itemMacros(i).kcal)) : undefined }
    })
    : heard.map((d) => ({ key: d.pic ? d.key : `?${d.name}`, name: d.name, look: { ...plateLook(d.name), pic: d.pic ?? undefined }, size: d.pic ? PICS[d.pic].size : 1 })),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [done, items, seen, heard])
  const curIndex = Math.max(0, on.findIndex((i) => i.key === cur))
  const item = done ? on[curIndex] : undefined

  // The page warms to the colour of the last food.
  const tint = [...dishes].reverse().map((d) => shownPic(d.look)).find(Boolean)
  useEffect(() => { document.documentElement.style.setProperty('--food', tint ? PICS[tint].color : '') }, [tint])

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
      ...m, phase: 'done', name: (extra.fixed ? plainMeal(res.name) : res.name) || first.name, items: list, ctx: extra.ctx, cur: first.key, rev: m.rev + 1, note: extra.note ?? '', warn: !!extra.note,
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
      return set((m) => ({ ...m, note: 'Could not save. Try again.', warn: true }))
    }
    onDone()
  }

  const go = phase === 'busy' ? 'Working it out'
    : !done ? (photo && !text.trim() ? 'Read the photo' : 'Estimate')
      : asking ? `${fmtQty(asking.amount, 'serving')} or ${asking.ask}?`
        : !on.length ? 'Nothing to add' : empty ? 'Set the amount'
          : on.length < items.length ? `Add ${on.length} of ${items.length}` : `Add ${k(sum.kcal)} kcal`

  return (
    <div className={`fa-write${done ? ' done' : ''}`}>
      <Sentence text={text} marks={done ? [] : heard} onChange={type} onDone={() => setSettled(true)} />
      <Table dishes={photo && !done ? [] : dishes} cur={item ? dishes[curIndex]?.key : undefined} done={done} photo={done ? undefined : photo?.url} reading={phase === 'busy'} rev={rev}
        from={done && photo ? on.map((i) => i.spot) : undefined}
        onPick={(n) => { if (done && on[n]) set((m) => ({ ...m, cur: on[n].key })) }} onRemovePhoto={phase === 'busy' ? undefined : noPhoto} />

      {done && (
        <section className="fa-result" aria-label="Result">
          {items.length > 1 && <input {...WORD} className="fa-mealname" value={meal.name} onChange={(e) => set((m) => ({ ...m, name: e.target.value }))} placeholder="Meal name" aria-label="Meal name" />}
          <Total macros={sum} over={target > 0 && left < 0} note={target > 0 ? leftAfter(target, eaten, sum.kcal) + (left < 0 ? '' : ' after this') : undefined} />
          {item && (
            <Item key={`${rev}-${item.key}`} item={item} guess={meal.guess?.[item.key]} alone={items.length === 1}
              onChange={(p) => change(item.key, p)} onPicture={() => setSheet(item.key)} />
          )}
          {on.length < items.length && (
            <p className="fa-off">Left out: {items.filter((i) => !i.on).map((i) => <button type="button" key={i.key} onClick={() => { change(i.key, { on: true }); set((m) => ({ ...m, cur: i.key })) }}>{i.name}, put back</button>)}</p>
          )}
          {meal.guess && Object.keys(meal.guess).length > 0 && <p className="fa-small">Amounts you didn’t write are guessed from the photo. Check them before adding.</p>}
          {(meal.ctx || text.trim()) && <FixBox key={rev} onFix={fix} />}
        </section>
      )}

      {sheet && item && (
        <PicSheet food={itemLook(item)} onClose={() => setSheet(null)} onPick={(l) => {
          change(sheet, { pic: l.pic, photo: l.photo, hint: undefined })
          setSheet(null)
        }} />
      )}

      <Dock className="fa-dock">
        <div className="fa-dock-row">
          <label className={`fa-sq${photo && done ? ' has' : ''}`}>
            <IconCamera />
            {photo && <img src={photo.url} alt="" />}
            <input className="visually-hidden" type="file" accept="image/*" disabled={phase === 'busy' || saving} aria-label={photo ? 'Change the photo' : 'Add a photo of the food or its label'} onChange={(e) => { addPhoto(e.target.files?.[0]); e.target.value = '' }} />
          </label>
          <button type="button" className="primary add-go" disabled={phase === 'busy' || saving || (done ? !on.length || !!asking || empty : !text.trim() && !photo)} onClick={done ? add : estimate}>{go}</button>
        </div>
        <p className={`fa-note${meal.warn ? ' warn' : ''}`} role="status">{note || (done ? '' : photo ? (text.trim() ? 'Your words and the photo are read together' : 'Best with words too: how much, how it was cooked') : text ? '' : 'Words, a photo of the food or its label, or both')}</p>
      </Dock>
    </div>
  )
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

interface Seat { x: number; y: number; d: number; w: number }
/** An even grid: every dish has its own cell and its name under it, so nothing overlaps and nothing is left out. */
function seat(n: number, i: number, wd: number, ht: number): Seat {
  const low = ht < 250
  const c = low ? (n < 4 ? n : Math.ceil(n / 2)) : n < 3 ? n : n < 5 ? 2 : n < 10 ? 3 : 4
  const rows = Math.ceil(n / c), y = Math.floor(i / c), inRow = y === rows - 1 ? n - c * (rows - 1) : c
  const W = (wd - 28) / c, H = ht / rows, gap = low && rows > 1 ? 20 : 32
  return { x: wd / 2 + ((i % c) - (inRow - 1) / 2) * W, y: (y + 0.5) * H - gap / 2 + 3, d: Math.max(28, Math.min(W * 0.9, H - gap - 6, 270)), w: W - 6 }
}

/** The table: dishes drop in as you type, or your photo; after the estimate each dish shows its calories. */
function Table({ dishes, cur, done, photo, reading, rev, from, onPick, onRemovePhoto }: {
  dishes: Dish[]; cur?: string; done: boolean; photo?: string; reading: boolean; rev: number
  from?: (MealItem['spot'])[]
  onPick: (index: number) => void; onRemovePhoto?: () => void
}) {
  const box = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 358, h: 300 })
  const measure = useCallback(() => {
    const s = scroller(), el = box.current
    if (!s || !el) return
    const kb = 'kb' in document.documentElement.dataset
    const top = el.getBoundingClientRect().top - s.getBoundingClientRect().top + s.scrollTop
    const room = s.clientHeight - top - (kb ? 84 : done ? 356 : 132)
    const h = Math.round(Math.max(kb ? 124 : 176, Math.min(430, room)))
    setSize((v) => (v.w === el.clientWidth && v.h === h ? v : { w: el.clientWidth, h }))
  }, [done])
  useLayoutEffect(measure)
  useEffect(() => {
    const s = scroller()
    if (!s) return
    const ro = new ResizeObserver(measure)
    ro.observe(s)
    return () => ro.disconnect()
  }, [measure])

  const seats = dishes.map((_, i) => seat(dishes.length, i, size.w, size.h))
  // Dishes taken off fade where they were, then go.
  const last = useRef<{ d: Dish; s: Seat }[]>([])
  const [gone, setGone] = useState<{ d: Dish; s: Seat; id: number }[]>([])
  const ids = dishes.map((d) => d.key).join('|')
  useEffect(() => {
    const out = last.current.filter((p) => !dishes.some((d) => d.key === p.d.key)).map((p) => ({ ...p, id: Math.random() }))
    if (!out.length) return
    setGone((g) => [...g, ...out])
    window.setTimeout(() => setGone((g) => g.filter((x) => !out.includes(x))), 300)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids])
  useEffect(() => { last.current = dishes.map((d, i) => ({ d, s: seats[i] })) })

  const tight = dishes.length > 4 || size.h < 250
  const place = (d: Dish, s: Seat): CSSProperties => {
    const w = Math.round(s.d * Math.min(1, d.size))
    return { width: w, height: w, transform: `translate(${Math.round(s.x - w / 2)}px, ${Math.round(s.y - w / 2)}px)`, '--cw': `${Math.round(s.w)}px`, '--lb': `${Math.round(s.d / 2)}px` } as CSSProperties
  }
  return (
    <div ref={box} className={`fa-table${tight ? ' tight' : ''}`} style={{ height: size.h }}>
      {!dishes.length && !photo && <img className="fa-empty" src={picUrl('plate')} alt="" />}
      {photo && (
        <div className={`fa-shot${reading ? ' reading' : ''}`}>
          <img src={photo} alt="Your meal" />
          {onRemovePhoto && <button type="button" onClick={onRemovePhoto} aria-label="Remove the photo"><GlyphX /></button>}
        </div>
      )}
      {dishes.map((d, i) => {
        const spot = from?.[i]
        // From a photo, each dish comes out of its own place in it.
        const start = spot && !lessMotion() ? { '--fx': `${Math.round(spot.u * size.w - seats[i].x)}px`, '--fy': `${Math.round(spot.v * size.h - seats[i].y)}px`, animationDelay: `${i * 0.11}s` } as CSSProperties : { '--r': `${i % 2 ? 8 : -8}deg` } as CSSProperties
        return (
          <button type="button" key={d.key} className={`fa-dish${cur === d.key ? ' sel' : ''}${d.ask ? ' ask' : ''}`} style={place(d, seats[i])} onClick={() => onPick(i)} disabled={!done}
            aria-pressed={done ? cur === d.key : undefined} aria-label={d.tag ? `${d.name}, ${d.tag}${d.ask ? '' : ' kcal'}` : d.name}>
            <span className={`fa-dish-in${spot ? ' out-of-photo' : ''}`} style={start}><span key={d.tag ? `t${rev}` : 'w'} className={d.tag ? 'fa-look' : undefined}><FoodPic food={d.look} /></span></span>
            <span className="fa-tag"><span>{d.name}</span>{d.tag && <b>{d.tag}</b>}</span>
          </button>
        )
      })}
      {gone.map((g) => <span key={g.id} className="fa-dish gone" style={place(g.d, g.s)} aria-hidden="true"><span className="fa-dish-in"><FoodPic food={g.d.look} /></span></span>)}
    </div>
  )
}

const SIZES = [['Smaller', 0.75], ['As guessed', 1], ['Bigger', 1.33]] as const

/** The dish you tapped: its amount, where the numbers came from, its picture, and whether to keep it. */
function Item({ item: i, guess, alone, onChange, onPicture }: { item: MealItem; guess?: { amount: number; unit: AmountUnit }; alone: boolean; onChange: (p: Partial<MealItem>) => void; onPicture: () => void }) {
  const m = itemMacros(i)
  const noun = servingNoun(i.servingLabel)
  if (i.ask) {
    return (
      <div className="fa-ask">
        <div><b>The photo shows {i.ask} {unitName('serving', noun, false, i.ask)}</b><small>You wrote {fmtQty(i.amount, 'serving')}. Which one is right?</small></div>
        <button type="button" onClick={() => onChange({ ask: undefined })}>{fmtQty(i.amount, 'serving')}</button>
        <button type="button" onClick={() => onChange({ amount: i.ask, ask: undefined })}>{i.ask}</button>
      </div>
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
    <div className="fa-item">
      <div className="fa-item-top">
        <button type="button" className="fa-item-pic" onClick={onPicture} disabled={!!i.food} aria-label={`Change the picture of ${i.name}`}><FoodPic food={itemLook(i)} /></button>
        <div className="fa-tx">
          {i.food ? <b>{i.name}</b> : <input {...WORD} value={i.name} onChange={(e) => onChange({ name: e.target.value })} aria-label="Name of this food" />}
          <small>{k(m.protein)} P · {k(m.carbs)} C · {k(m.fat)} F</small>
        </div>
        <AmountStep key={i.unit} amount={i.amount} unit={i.unit} noun={noun} name={i.name} onChange={(amount) => onChange({ amount })} />
      </div>
      <div className="fa-item-unit">
        {units.length > 1
          ? <button type="button" onClick={() => onChange(cycleUnit(i))} aria-label={`Counted in ${unitName(i.unit, noun)}. Tap to use ${unitName(other!, noun)}`}>{unitName(i.unit, noun, false, i.amount)}<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7 10l5-5 5 5M7 14l5 5 5-5" /></svg></button>
          : <span>{unitName(i.unit, noun, false, i.amount)}</span>}
        {other && equiv > 0 && <span>≈ {fmtQty(equiv, other)}{other === 'serving' ? ` ${unitName('serving', noun, false, equiv)}` : ''}</span>}
      </div>
      {guess && base > 0 && (
        <div className="add-size" role="group" aria-label="Portion size">
          {SIZES.map(([label, f]) => { const v = f === 1 ? base : round(base * f); return <button type="button" key={label} aria-pressed={Math.abs(i.amount - v) < 1e-6} onClick={() => onChange({ amount: v })}>{label}</button> })}
        </div>
      )}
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
    </div>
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
