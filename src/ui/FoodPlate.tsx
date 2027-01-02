import { useEffect, useLayoutEffect, useReducer, useRef, useState, type CSSProperties, type ReactNode, type TouchEvent } from 'react'
import { FoodPic, type Look } from './FoodPic'
import { ROOM } from './smallPics'
import { ROW_MAX, settle, spots, type Spot, type Spread } from './plateLay'
import { gliding, k, macroWords } from './addParts'
import { afterDrawn, ending, finish, leave, lower, onPage, onScreen, press, release, seat, show, thud, unseat, working, type Face } from './foodEngine'
import { haptic } from './haptic'
import { GlyphX } from './icons'
import { clamp, inOut, plateWorks, reduced } from './plateGL'
import { useHold } from './tap'
import type { Macros } from '../db/types'
import { flushSync } from 'react-dom'
import { useLeaving } from './leaving'

/* The black plate with food on it (drawn by ui/foodEngine.ts). Everything on it is placed in plate radii (1em = 1 radius). */

export interface Dish {
  key: string
  look: Look
  /** The picture's own size (logic/foodArt.ts): a cup is smaller than a dinner plate. */
  size?: number
  /** Where in your photo it was, 0 to 1 each way: it comes out of there. */
  spot?: { u: number; v: number }
}
/* A food glides to a new spot together with the plate: the same time and the same slowing down (seat() in ui/foodEngine.ts).
   It is laid out in its new spot at once and drawn on its way there, so it never depends on how big the plate is by then. */
interface Glide { dish: Dish; from: Spot; to: Spot; at: number; ms: number; stop?: () => void }
const slow = (x: number) => 1 - (1 - x) ** 3.4
const between = (a: Spot, b: Spot, e: number): Spot => ({ x: a.x + (b.x - a.x) * e, y: a.y + (b.y - a.y) * e, d: a.d + (b.d - a.d) * e })
const spotNow = (g: Glide) => between(g.from, g.to, slow(clamp((performance.now() - g.at) / g.ms)))
const same = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.y - b.y, a.d - b.d) < 0.0005
/** Drawn frame by frame like the plate itself: iOS shows the first frame of its own animations again when a page change ends. */
function glideTo(el: HTMLElement, g: Glide, held: boolean) {
  let raf = 0
  const draw = () => {
    const s = spotNow(g), done = performance.now() - g.at >= g.ms
    el.style.transform = done ? '' : `translate(calc(${s.x.toFixed(4)} * 1em - 50%), calc(${s.y.toFixed(4)} * 1em - 50%)) scale(${(s.d / g.to.d).toFixed(4)})`
    if (!done) raf = requestAnimationFrame(draw)
  }
  g.stop = () => { cancelAnimationFrame(raf); g.stop = undefined; el.style.transform = '' }
  // Starts together with the plate.
  if (held) {
    g.at = Infinity
    afterDrawn(() => { if (g.stop) { g.at = performance.now(); draw() } })
  }
  draw()
  if (held) cancelAnimationFrame(raf)
}

/** The foods as they lay on the plate when it left its last place, so they glide from there. */
type Lay = { dish: Dish; spot: Spot }[]
let kept: { at: number; foods: Lay } = { at: 0, foods: [] }
/** Asked while the next place is being drawn: the last one is usually still there then. */
const lastLay = (): Lay => (ending() ? [] : plate ? plate.foods() : performance.now() - kept.at < 500 ? kept.foods : [])

/** Picked foods still flying to the plate: they don't lie on it yet. */
const flying = new Set<string>()
const LAND = 420
let plate: { spot: (key: string) => Spot | undefined; landed: () => void; foods: () => Lay } | null = null

export function FoodPlate({ at = 'page', low = false, face, before, dishes, spread, photo, reading, sel, hop, label, onStep, onDish, onRemovePhoto, dishLabel, children }: {
  at?: 'page' | 'tray'
  /** Nothing picked yet: only its top edge shows, over the tab bar. */
  low?: boolean
  face: Face
  /** What it showed before the first food: the plate comes up with this and counts when the food lands. */
  before?: Macros
  dishes: Dish[]
  spread: Spread
  photo?: string
  /** The AI is working. */
  reading?: boolean
  /** The food whose row is open. */
  sel?: string
  /** This food hops: its calories are being counted in. */
  hop?: string
  label: string
  /** The − and + on the plate. */
  onStep?: (by: number) => void
  onDish?: (key: string) => void
  onRemovePhoto?: () => void
  dishLabel?: (key: string) => string
  children?: ReactNode
}) {
  const box = useRef<HTMLDivElement>(null), carry = useRef<HTMLDivElement>(null)
  const [how, setHow] = useState<'move' | 'roll'>('roll')
  const [came] = useState(lastLay)
  const [old] = useState(() => new Map(came.map((c) => [c.dish.key, c.spot])))
  const [there] = useState(() => new Set(gliding() ? dishes.map((d) => d.key) : []))
  const [, landed] = useReducer((n: number) => n + 1, 0)
  const latest = useRef(face), down = useRef(low)
  useLayoutEffect(() => { down.current = low; latest.current = before && !old.size && !there.size ? { ...face, macros: before } : face })
  useLayoutEffect(() => {
    const el = box.current!
    setHow(seat(el, carry.current!, at, latest.current, down.current))
    return () => unseat(el)
  }, [at])
  useLayoutEffect(() => { lower(low) }, [low])
  const list = spread === 'row' && dishes.length > ROW_MAX ? dishes.slice(-ROW_MAX) : dishes
  // A picked food is still flying to the plate: its calories come off when it lands.
  const seen = useRef<Set<string>>(new Set([...old.keys(), ...there])), lands = useRef(0)
  useLayoutEffect(() => {
    if (at === 'tray' && dishes.some((d) => !seen.current.has(d.key))) lands.current = performance.now() + LAND
    seen.current = new Set(dishes.map((d) => d.key))
    // Every render: show() itself skips what hasn't changed.
    show(face, lands.current - performance.now())
  })
  useEffect(() => { working(!!reading); return () => working(false) }, [reading])

  // On your picks a food stays as near to where it lies as it can.
  const names = list.map((d) => d.key)
  const [lay, setLay] = useState(() => ({ names, spread, place: spots(list.length, spread) }))
  let place = lay.place
  if (lay.spread !== spread || lay.names.join('|') !== names.join('|')) {
    const free = spots(list.length, spread)
    place = spread === 'picks' && lay.spread === spread ? settle(names, new Map(lay.names.map((n, i) => [n, lay.place[i]])), free) : free
    setLay({ names, spread, place })
  }
  const at0 = new Map(list.map((d, i) => { const s = place[i]; return [d.key, { ...s, d: s.d * Math.min(1, d.size ?? 1) }] }))
  // A food that is taken off is lifted away from where it lay.
  const shown = useLeaving(list, (d) => d.key, reduced() ? 0 : 260, came.map((c) => c.dish))
  const glides = useRef(new Map<string, Glide>())
  useLayoutEffect(() => {
    const all = glides.current, now = performance.now(), ms = at === 'tray' ? 460 : 560
    for (const d of list) {
      const to = at0.get(d.key)!, was = all.get(d.key)
      if (was && same(was.to, to)) { was.dish = d; continue }
      const from = was ? spotNow(was) : old.get(d.key) ?? to
      const g: Glide = { dish: d, from, to, at: now, ms }
      was?.stop?.()
      all.set(d.key, g)
      const el = same(from, to) || reduced() ? null : carry.current?.querySelector<HTMLElement>(`[data-key="${CSS.escape(d.key)}"]`)
      if (el) glideTo(el, g, !was)
    }
    for (const key of all.keys()) if (!shown.some((x) => x.item.key === key)) { all.get(key)!.stop?.(); all.delete(key) }
  })
  const onIt = useRef(new Set<string>())
  useLayoutEffect(() => { onIt.current = new Set(list.map((d) => d.key)) })
  useLayoutEffect(() => {
    const all = glides.current
    const foods = () => [...all].filter(([key]) => onIt.current.has(key)).map(([, g]) => ({ dish: g.dish, spot: spotNow(g) }))
    const me = { foods, spot: (key: string) => { const g = onIt.current.has(key) ? all.get(key) : undefined; return g && spotNow(g) }, landed }
    plate = me
    return () => {
      kept = { at: performance.now(), foods: foods() }
      for (const g of all.values()) g.stop?.()
      if (plate === me) plate = null
    }
  }, [])

  // Every food that lands pushes the plate down a little.
  const known = useRef<Set<string>>(new Set([...old.keys(), ...there]))
  const keys = list.map((d) => d.key).join('|')
  const wait = how === 'roll' && at === 'page' ? 330 : at === 'tray' ? 380 : 0
  // Foods that come with the plate wait until it has rolled in; later ones drop straight away.
  const [first] = useState(() => ({ at: performance.now(), keys: new Set(list.map((d) => d.key)) }))
  useEffect(() => {
    const fresh = keys ? keys.split('|').filter((x) => !known.current.has(x)) : []
    known.current = new Set(keys.split('|'))
    if (!fresh.length) return
    const early = performance.now() - first.at < 100
    const t = window.setTimeout(() => { haptic('drop'); thud(at === 'tray' ? 1.3 : 2.4) }, (at === 'tray' ? LAND : 250) + (early ? wait : 0))
    return () => window.clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keys])
  const extra = dishes.length - list.length

  const hold = useHold((by) => { haptic('tick'); thud(by > 0 ? 1.5 : -1.2); onStep?.(by) })
  const lean = {
    onTouchStart: (e: TouchEvent<HTMLElement>) => { const t = e.touches[0], r = box.current!.getBoundingClientRect(); press(((t.clientX - r.left) / r.width) * 2 - 1, ((t.clientY - r.top) / r.height) * 2 - 1) },
    onTouchMove: release, onTouchEnd: release, onTouchCancel: release,
  }
  return (
    <div ref={box} className={at === 'page' ? 'hm-plate ap-seat' : 'ap-tray'} role="group" aria-label={label} {...(at === 'page' ? lean : {})}>
      {low && <i className="ap-edge" />}
      {!plateWorks() && <FlatPlate face={face} />}
      <div ref={carry} className={`ap-food ${spread}${plateWorks() ? '' : ' flat'}`}>
        {photo && (
          <div className={`ap-shot${reading ? ' reading' : ''}`}>
            <img src={photo} alt="Your meal" />
          </div>
        )}
        {shown.map(({ item: d, gone }) => {
          // eslint-disable-next-line react-hooks/refs
          const i = list.indexOf(d), s = at0.get(d.key) ?? glides.current.get(d.key)?.to ?? old.get(d.key)
          if (!s) return null
          const style = { '--x': s.x.toFixed(4), '--y': s.y.toFixed(4), '--d': s.d.toFixed(4), '--r': `${i % 2 ? 7 : -7}deg`, '--i': Math.max(0, i) } as CSSProperties
          if (d.spot) Object.assign(style, { '--fx': ((d.spot.u - 0.5) * 1.5 - s.x).toFixed(3), '--fy': ((d.spot.v - 0.5) * 1.5 - s.y).toFixed(3) })
          const pic = <span className={`ap-in${flying.has(d.key) ? ' away' : ''}${old.has(d.key) || there.has(d.key) ? ' stay' : ''}${how === 'roll' && at === 'page' && first.keys.has(d.key) ? ' late' : ''}${d.spot ? ' out' : ''}`}><span className={hop === d.key ? 'ap-hop' : undefined}><FoodPic food={d.look} now /></span></span>
          return <button type="button" key={d.key} data-key={d.key} className={`ap-dish${sel === d.key ? ' sel' : ''}${gone ? ' gone' : ''}`} style={style} disabled={gone || !onDish} aria-hidden={gone || !onDish || undefined} onClick={() => onDish?.(d.key)} aria-label={dishLabel?.(d.key) ?? d.look.name}>{pic}</button>
        })}
        {extra > 0 && <span className="ap-more" style={{ '--x': (place[0].x - 0.135).toFixed(3), '--y': (-0.675 + (place[0].x - 0.175) ** 2 * 0.3).toFixed(3) } as CSSProperties}><b>+{extra}</b></span>}
      </div>
      {onStep && <>
        <button type="button" className="lf-pm ap-pm l" aria-label="Less" {...hold(-1)} />
        <button type="button" className="lf-pm ap-pm r" aria-label="More" {...hold(1)} />
      </>}
      {photo && onRemovePhoto && <button type="button" className="ap-x" onClick={onRemovePhoto} aria-label="Remove the photo"><GlyphX /></button>}
      {children}
    </div>
  )
}

/** The same plate as a plain shape, for a phone that can't draw the real one. */
function FlatPlate({ face: f }: { face: Face }) {
  const kcal = k(Math.abs(f.macros.kcal))
  return (
    <div className={`ap-flat ${f.kind}`} aria-hidden="true">
      <b>{f.kind === 'blank' ? f.caption : f.kind === 'food' ? `${kcal} kcal` : `${kcal} kcal ${Math.round(f.macros.kcal) < 0 ? 'over' : 'left'}`}</b>
      {f.marks && <><em className="l">−</em><em className="r">+</em></>}
      {f.kind === 'food' && <small>{macroWords(f.macros)}</small>}
    </div>
  )
}

export interface Added { was: Macros; left: Macros; target: Macros; share: number }
/** After Add: the plate you were on turns to Home's side (or rolls in, from a page without one), counts down to what's left, and rolls off to Home. */
export function AddedPlate({ added: a, out }: { added: Added; out: boolean }) {
  const box = useRef<HTMLDivElement>(null), carry = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = box.current!
    const share = (k: 'protein' | 'carbs' | 'fat', m: Macros) => (a.target[k] ? (a.target[k] - m[k]) / a.target[k] : 0)
    const fill = { protein: share('protein', a.left), carbs: share('carbs', a.left), fat: share('fat', a.left) }
    if (!onPage()) seat(el, carry.current!, 'over', { kind: 'left', macros: a.was, share: a.share })
    finish(a.was, a.left, fill, a.share)
    return () => unseat(el)
  }, [a])
  useEffect(() => { if (out) leave() }, [out])
  return <div ref={box} className="ap-over" role="status">{!plateWorks() && <FlatPlate face={{ kind: 'left', macros: a.left, share: a.share }} />}<div ref={carry} /><span className="visually-hidden">Added. {Math.round(a.left.kcal)} kcal left</span></div>
}

/** The picture you tapped flies from its row to its place on the plate, wherever both are by the time it gets there. */
export function flyTo(from: Element, key: string) {
  const row = from.getBoundingClientRect(), ghost = from.cloneNode(true) as HTMLElement
  const small = ghost instanceof HTMLImageElement && ghost.dataset.full
  // The picture itself, without the room round a small copy for its shadow (ui/smallPics.ts).
  const a = small ? new DOMRect(row.left + ROOM, row.top + ROOM, row.width - ROOM * 2, row.height - ROOM * 2) : row
  const lay = (r: DOMRect) => Object.assign(ghost.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, margin: '0' })
  lay(row)
  ghost.classList.add('fa-fly')
  if (small) {
    // A small copy would be blurred as it grows: the full picture takes over as soon as it can be drawn.
    const full = new Image()
    full.src = small
    full.decode().then(() => { (ghost as HTMLImageElement).src = small; ghost.className = 'fp fp-dish fa-fly'; lay(a) }, () => {})
  }
  flying.add(key)
  const start = performance.now()
  const land = () => { flying.delete(key); flushSync(() => plate?.landed()); ghost.remove() }
  let end: { x: number; y: number; w: number } | null = null
  const frame = () => {
    const p = clamp((performance.now() - start) / LAND), s = plate?.spot(key), b = s && onScreen(s.x, s.y)
    if (b) end = { x: b.x, y: b.y, w: s.d * b.R }
    // Taken off again before it landed.
    else if (p > 0.15) return land()
    if (p >= 1) return land()
    if (end) {
      if (!ghost.isConnected) document.body.append(ghost)
      const e = inOut(p), up = Math.sin(Math.PI * e), dx = end.x - a.left - a.width / 2, dy = end.y - a.top - a.height / 2
      ghost.style.transform = `translate(${(dx * e).toFixed(2)}px, ${(dy * e - up * (34 + Math.abs(dy) * 0.1)).toFixed(2)}px) scale(${(1 + (end.w / a.width - 1) * e + up * 0.2).toFixed(4)})`
    }
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
}
