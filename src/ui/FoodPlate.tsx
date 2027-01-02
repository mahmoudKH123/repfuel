import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type TouchEvent } from 'react'
import { FoodPic, type Look } from './FoodPic'
import { ROOM } from './smallPics'
import { k, macroWords } from './addParts'
import { finish, leave, lower, onPage, onScreen, press, release, seat, show, thud, unseat, working, type Face } from './foodEngine'
import { haptic } from './haptic'
import { GlyphX } from './icons'
import { plateWorks } from './plateGL'
import { useHold } from './tap'
import type { Macros } from '../db/types'

/* The black plate with food on it (drawn by ui/foodEngine.ts). Everything on it is placed in plate radii (1em = 1 radius). */

export interface Dish {
  key: string
  look: Look
  /** The picture's own size (logic/foodArt.ts): a cup is smaller than a dinner plate. */
  size?: number
  /** Where in your photo it was, 0 to 1 each way: it comes out of there. */
  spot?: { u: number; v: number }
}
interface Spot { x: number; y: number; d: number }
/** wide: over the whole plate, while you write. close: in the middle, with the numbers round it. row: along the top edge. */
export type Spread = 'wide' | 'close' | 'row'

const ring = (n: number, r: number, d: number, from = -90): Spot[] =>
  Array.from({ length: n }, (_, i) => { const a = ((from + (i * 360) / n) * Math.PI) / 180; return { x: r * Math.cos(a), y: r * Math.sin(a), d } })
const WIDE: Spot[][] = [
  [],
  [{ x: 0, y: 0, d: 1.16 }],
  [{ x: -0.37, y: 0, d: 0.7 }, { x: 0.37, y: 0, d: 0.7 }],
  [{ x: 0, y: -0.38, d: 0.64 }, { x: -0.36, y: 0.27, d: 0.64 }, { x: 0.36, y: 0.27, d: 0.64 }],
  [{ x: -0.34, y: -0.34, d: 0.6 }, { x: 0.34, y: -0.34, d: 0.6 }, { x: -0.34, y: 0.3, d: 0.6 }, { x: 0.34, y: 0.3, d: 0.6 }],
  ring(5, 0.46, 0.5),
  [...ring(5, 0.5, 0.45), { x: 0, y: 0, d: 0.45 }],
  [...ring(6, 0.5, 0.45), { x: 0, y: 0, d: 0.45 }],
  [...ring(7, 0.53, 0.42), { x: 0, y: 0, d: 0.42 }],
]
export const ROW_MAX = 6
export function spots(n: number, spread: Spread): Spot[] {
  if (spread === 'row') {
    // Closer together when there are more, so the outer ones stay clear of the letters.
    const step = Math.min(0.225, 0.68 / Math.max(1, n - 1))
    return Array.from({ length: n }, (_, i) => { const x = (i - (n - 1) / 2) * step; return { x, y: -0.675 + x * x * 0.3, d: 0.215 } })
  }
  const all = WIDE[n] ?? [...ring(Math.min(9, n - 3), 0.55, 0.36), ...ring(n - Math.min(9, n - 3), 0.2, 0.34)]
  if (spread === 'wide') return all
  // Under the calories and above the words at the bottom.
  const [k, d, y] = n > 5 ? [0.7, 0.76, 0.04] : [0.8, 0.84, 0.05]
  return n === 1 ? [{ x: 0, y: 0, d: 1.04 }] : all.map((s) => ({ x: s.x * k, y: s.y * k + y, d: s.d * d }))
}

/** The foods as they lay on the plate when it left its last place, so they glide from there. */
let kept: { at: number; spots: Map<string, Spot> } = { at: 0, spots: new Map() }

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
  const [old] = useState(() => (performance.now() - kept.at < 500 ? kept.spots : new Map<string, Spot>()))
  const [there, setThere] = useState(!old.size)
  const latest = useRef(face), down = useRef(low)
  useLayoutEffect(() => { down.current = low; latest.current = before && !old.size ? { ...face, macros: before } : face })
  useLayoutEffect(() => {
    const el = box.current!
    setHow(seat(el, carry.current!, at, latest.current, down.current))
    return () => unseat(el)
  }, [at])
  useLayoutEffect(() => { lower(low) }, [low])
  const list = spread === 'row' && dishes.length > ROW_MAX ? dishes.slice(-ROW_MAX) : dishes
  // A picked food is still flying to the plate: its calories come off when it lands.
  const seen = useRef<Set<string>>(new Set(old.keys())), lands = useRef(0)
  useLayoutEffect(() => {
    if (at === 'tray' && dishes.some((d) => !seen.current.has(d.key))) lands.current = performance.now() + 390
    seen.current = new Set(dishes.map((d) => d.key))
    // Every render: show() itself skips what hasn't changed.
    show(face, lands.current - performance.now())
  })
  useEffect(() => { working(!!reading); return () => working(false) }, [reading])
  useEffect(() => { if (!there) { const id = requestAnimationFrame(() => setThere(true)); return () => cancelAnimationFrame(id) } }, [there])

  const place = spots(list.length, spread)
  useEffect(() => { kept = { at: Infinity, spots: new Map(list.map((d, i) => [d.key, place[i]])) } })
  useEffect(() => () => { kept.at = performance.now() }, [])

  // Every food that lands pushes the plate down a little.
  const known = useRef<Set<string>>(new Set(old.keys()))
  const keys = list.map((d) => d.key).join('|')
  const wait = how === 'roll' && at === 'page' ? 330 : at === 'tray' ? 380 : 0
  // Foods that come with the plate wait until it has rolled in; later ones drop straight away.
  const [first] = useState(() => ({ at: performance.now(), keys: new Set(list.map((d) => d.key)) }))
  useEffect(() => {
    const fresh = keys ? keys.split('|').filter((x) => !known.current.has(x)) : []
    known.current = new Set(keys.split('|'))
    if (!fresh.length) return
    const early = performance.now() - first.at < 100
    const t = window.setTimeout(() => { haptic('drop'); thud(at === 'tray' ? 1.3 : 2.4) }, (at === 'tray' ? 390 : 250) + (early ? wait : 0))
    return () => window.clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keys])
  // A food that is taken off is lifted away.
  const was = useRef<{ d: Dish; s: Spot }[]>([])
  const [gone, setGone] = useState<{ d: Dish; s: Spot }[]>([])
  useEffect(() => {
    const now = new Set(keys.split('|')), off = was.current.filter((w) => !now.has(w.d.key))
    setGone((g) => (off.length || g.length ? off : g))
    const t = window.setTimeout(() => setGone((g) => (g.length ? [] : g)), 260)
    return () => window.clearTimeout(t)
  }, [keys])
  useEffect(() => { was.current = list.map((d, i) => ({ d, s: place[i] })) })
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
        {list.map((d, i) => {
          const s = !there && old.get(d.key) ? old.get(d.key)! : place[i]
          const w = s.d * Math.min(1, d.size ?? 1)
          const style = { '--x': s.x.toFixed(4), '--y': s.y.toFixed(4), '--d': w.toFixed(4), '--r': `${i % 2 ? 7 : -7}deg`, '--i': i } as CSSProperties
          if (d.spot) Object.assign(style, { '--fx': ((d.spot.u - 0.5) * 1.5 - s.x).toFixed(3), '--fy': ((d.spot.v - 0.5) * 1.5 - s.y).toFixed(3) })
          const pic = <span className={`ap-in${old.has(d.key) ? ' stay' : ''}${how === 'roll' && at === 'page' && first.keys.has(d.key) ? ' late' : ''}${d.spot ? ' out' : ''}`}><span className={hop === d.key ? 'ap-hop' : undefined}><FoodPic food={d.look} /></span></span>
          return <button type="button" key={d.key} className={`ap-dish${sel === d.key ? ' sel' : ''}`} style={style} disabled={!onDish} aria-hidden={!onDish || undefined} onClick={() => onDish?.(d.key)} aria-label={dishLabel?.(d.key) ?? d.look.name}>{pic}</button>
        })}
        {gone.map(({ d, s }) => <span key={`-${d.key}`} className="ap-dish gone" style={{ '--x': s.x, '--y': s.y, '--d': s.d * Math.min(1, d.size ?? 1) } as CSSProperties} aria-hidden="true"><span className="ap-in"><span><FoodPic food={d.look} /></span></span></span>)}
        {extra > 0 && <span className="ap-more" style={{ '--x': (place[0].x - 0.17).toFixed(3), '--y': '-0.66' } as CSSProperties}>+{extra}</span>}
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

/** The picture you tapped flies from its row to its place on the plate at the bottom. */
export function flyTo(from: Element, count: number) {
  const box = from.getBoundingClientRect(), ghost = from.cloneNode(true) as HTMLElement
  let a = box
  // A small copy (ui/smallPics.ts) would be blurred as it grows: the full picture flies, without the room for the shadow.
  if (ghost instanceof HTMLImageElement && ghost.dataset.full) {
    ghost.src = ghost.dataset.full
    ghost.className = 'fp fp-dish'
    a = new DOMRect(box.left + ROOM, box.top + ROOM, box.width - ROOM * 2, box.height - ROOM * 2)
  }
  // Two frames: the plate may be coming up this very moment.
  requestAnimationFrame(() => requestAnimationFrame(() => {
    const n = Math.min(ROW_MAX, count), s = spots(n, 'row')[n - 1], b = onScreen(s.x, s.y)
    if (!b) return
    const dx = b.x - a.left - a.width / 2, dy = b.y - a.top - a.height / 2, size = (s.d * b.R) / a.width
    ghost.classList.add('fa-fly')
    Object.assign(ghost.style, { left: `${a.left}px`, top: `${a.top}px`, width: `${a.width}px`, height: `${a.height}px` })
    document.body.append(ghost)
    const move = ghost.animate(
      [{ transform: 'none' }, { transform: `translate(${dx * 0.45}px, ${dy * 0.3 - 40}px) scale(1.2)`, offset: 0.42 }, { transform: `translate(${dx}px, ${dy}px) scale(${size})` }],
      { duration: 400, easing: 'cubic-bezier(0.45, 0.05, 0.4, 1)' },
    )
    move.onfinish = move.oncancel = () => ghost.remove()
  }))
}
