import { createContext, useContext, useEffect, useLayoutEffect, useRef, useSyncExternalStore, type CSSProperties, type PointerEvent } from 'react'
import { pointAt, attach, detach, hold, knob, letGo, onPlate, press, release, show, thump, type Dial, type Look } from './dialEngine'
import { haptic } from './haptic'
import { dialWorks } from './plateGL'
import { useHold } from './tap'

/* Settings' one plate. It stays while the pages change: each page says what the plate shows and what a finger on it does. */

/** A finger on the plate. `a`: turns clockwise from the top. `r`: radii from the middle. `da`: turns since the last call. */
export interface Grab { phase: 'down' | 'move' | 'up' | 'tap'; a: number; r: number; da: number }
interface Hands { grab?: (g: Grab) => void; step?: (by: number) => void; label?: string }

let look: Look | null = null
let hands: Hands = {}
const subs = new Set<() => void>()
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f) } }

/** Which question the page is on: going to another one rolls the plate off and the next one in. */
export const Question = createContext<number | undefined>(undefined)

/** Puts this on the plate. Null = not mine to say (another page is open). */
export function usePlate(look0: Look | null, h: Hands = {}) {
  const page = useContext(Question), l = look0 && page !== undefined ? { ...look0, page } : look0
  useLayoutEffect(() => {
    if (!l) return
    hands = h
    show(l)
    if (JSON.stringify(l) === JSON.stringify(look)) return
    look = l
    subs.forEach((f) => f())
  })
}

/** Turning the ring to a number: it follows the finger, clicks at every step and rests on one when you let go. */
export function useDial(d: Pick<Dial, 'value' | 'per' | 'step' | 'min'> & { max: number }, set: (v: number) => void, end?: (v: number) => void) {
  const at = useRef<{ raw: number; v: number; moved: boolean } | null>(null)
  const snap = (v: number) => Math.round(Math.round(v / d.step) * d.step * 100) / 100
  return (g: Grab) => {
    if (g.phase === 'down') { at.current = g.r > 0.24 ? { raw: d.value, v: d.value, moved: false } : null; return }
    const c = at.current
    if (!c) return
    if (g.phase === 'move') {
      c.raw = Math.min(d.max, Math.max(d.min, c.raw - g.da * d.per))
      c.moved = true
      hold(c.raw)
      const v = Math.min(d.max, Math.max(d.min, snap(c.raw)))
      if (v !== c.v) { c.v = v; haptic('tick'); set(v) }
      return
    }
    at.current = null
    letGo()
    if (c.moved) end?.(c.v)
  }
}

export function SetPlate({ open }: { open: boolean }) {
  const box = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => { attach(box.current!); return detach }, [])
  const l = useSyncExternalStore(subscribe, () => look)
  const at = useRef<{ a: number; x: number; y: number; moved: boolean } | null>(null)
  const wrap = (d: number) => d - Math.round(d)
  const on = {
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      const p = onPlate(e.clientX, e.clientY)
      if (!p || p.r > 1.04) return
      e.currentTarget.setPointerCapture(e.pointerId)
      at.current = { a: p.a, x: e.clientX, y: e.clientY, moved: false }
      if (open && !l?.dial) press(Math.sin(p.a * 2 * Math.PI) * p.r, -Math.cos(p.a * 2 * Math.PI) * p.r)
      hands.grab?.({ phase: 'down', ...p, da: 0 })
    },
    onPointerMove: (e: PointerEvent<HTMLElement>) => {
      const s = at.current, p = s && onPlate(e.clientX, e.clientY)
      if (!s || !p) return
      if (!s.moved && Math.hypot(e.clientX - s.x, e.clientY - s.y) < 6) return
      if (!s.moved) { s.moved = true; release() }
      const da = wrap(p.a - s.a)
      s.a = p.a
      hands.grab?.({ phase: 'move', ...p, da })
    },
    onPointerUp: (e: PointerEvent<HTMLElement>) => end(e, true),
    onPointerCancel: (e: PointerEvent<HTMLElement>) => end(e, false),
  }
  const end = (e: PointerEvent<HTMLElement>, ok: boolean) => {
    const s = at.current, p = onPlate(e.clientX, e.clientY)
    at.current = null
    release()
    if (s) hands.grab?.({ phase: ok && !s.moved ? 'tap' : 'up', a: p?.a ?? 0, r: p?.r ?? 0, da: 0 })
  }
  // iOS starts scrolling the page under a drag despite touch-action, so while the plate is held its touchmove stops here.
  useEffect(() => {
    const el = box.current!
    const stop = (e: TouchEvent) => { if (at.current) e.preventDefault() }
    el.addEventListener('touchmove', stop, { passive: false })
    return () => el.removeEventListener('touchmove', stop)
  }, [])
  const held = useHold((by) => { haptic('tick'); thump(by > 0 ? 1.2 : -1); hands.step?.(by) })
  return (
    <div ref={box} className={`sx-seat${open ? ' open' : ''}`}>
      {!dialWorks() && l && <FlatPlate l={l} />}
      {dialWorks() && <><i className="sx-mark" aria-hidden="true" /><i className="sx-mark" aria-hidden="true" /></>}
      <div className={open ? 'sx-hit' : 'sx-hit knob'} aria-hidden="true" {...on} />
      {open && l?.dial && !l.pieces && <svg key={l.key} className="sx-point" width="22" height="17" viewBox="0 0 22 17" aria-hidden="true"><path d="M3 1.5h16a1.6 1.6 0 0 1 1.3 2.5l-8 11.3a1.6 1.6 0 0 1-2.6 0L1.7 4A1.6 1.6 0 0 1 3 1.5z" /></svg>}
      {open && l?.marks && <>
        <button type="button" className={`lf-pm sx-pm${l.wedge ? ' slim' : ''}`} aria-label={`Less ${hands.label ?? ''}`} {...held(-1)} />
        <button type="button" className={`lf-pm sx-pm r${l.wedge ? ' slim' : ''}`} aria-label={`More ${hands.label ?? ''}`} {...held(1)} />
      </>}
    </div>
  )
}

/** The same plate as plain shapes, for a phone that can't draw the real one. */
function FlatPlate({ l }: { l: Look }) {
  const at = (a: number, r: number) => `${(100 * r * Math.sin(a * 2 * Math.PI)).toFixed(2)} ${(-100 * r * Math.cos(a * 2 * Math.PI)).toFixed(2)}`
  const slice = (a: number, b: number, r0: number, r1: number) => `M${at(a, r0)}L${at(a, r1)}A${r1 * 100} ${r1 * 100} 0 ${b - a > 0.5 ? 1 : 0} 1 ${at(b, r1)}L${at(b, r0)}A${r0 * 100} ${r0 * 100} 0 ${b - a > 0.5 ? 1 : 0} 0 ${at(a, r0)}Z`
  const n = l.pieces?.length ?? 0, d = l.dial, turn = (v: number) => (v / d!.per) * 360
  const txt = (key: string | number, a: number, r: number, size: number, s: string) => <text key={key} transform={`translate(${at(a, r)})`} y={size * 0.35} fontSize={size}>{s}</text>
  const cuts = l.wedge ? [0, ...l.wedge.cuts] : []
  const k = l.list && knob(document.documentElement.clientWidth, l.list)
  return (
    <svg className={`sx-flat${l.list ? ' knob' : ''}`} viewBox="-100 -100 200 200" aria-hidden="true" style={k && { left: k.x - k.R - 24, top: k.y, width: k.R * 2, height: k.R * 2 }}>
      <circle r="100" fill="#17191a" /><circle r="79" fill="#1e2221" />
      {!!l.core && <circle r={22 + 55 * l.core} fill="#1b8246" />}
      {l.list && <rect x={-89 * Math.cos(pointAt(l.list)) - 6} y={-89 * Math.sin(pointAt(l.list)) - 1.6} width="12" height="3.2" rx="1" fill="#f3f1e8" />}
      {d && l.day && <g transform={`rotate(${-turn(d.value)})`}>
        {l.day.arcs.map((a) => <path key={a.from} d={slice(a.from / 1440, a.to / 1440, 0.82, 0.95)} fill="#1b8246" fillOpacity={0.12 + 0.88 * a.tone} />)}
        {l.day.dots.map((m) => <circle key={m.at} r="2.6" transform={`translate(${at(m.at / 1440, 0.885)})`} fill={m.full ? '#f3f1e8' : 'none'} stroke="#f3f1e8" />)}
      </g>}
      {l.scores?.map((c, i, all) => {
        const a = i / all.length + 0.003, b = (i + 1) / all.length - 0.003
        return <g key={c.name}>
          <path d={slice(a, b, 0.81, 0.96)} fill="#1b8246" fillOpacity="0.25" />
          {c.share > 0 && <path d={slice(a, a + (b - a) * c.share, 0.81, 0.96)} fill="#1b8246" />}
          {txt('n', (a + b) / 2, 0.885, 7, c.name)}{txt('v', (a + b) / 2, 0.69, c.on ? 12 : 9, c.value)}
        </g>
      })}
      {l.wedge?.cuts.map((c, i) => <path key={i} d={slice(cuts[i], Math.max(cuts[i] + 0.001, c), 0.23, 0.77)} fill={['#1a8a4a', '#2a5a41', '#4c9a72'][i]} stroke="#17191a" />)}
      {l.wedge?.names.map(([a, b], i) => txt(i, (cuts[i] + cuts[i + 1]) / 2, 0.88, 7.5, `${a[0]} ${b}`))}
      {l.wedge && <path d={slice(l.wedge.aim - 0.004, l.wedge.aim + 0.004, 0.8, 0.96)} fill="#f3f1e8" />}
      {l.pieces?.map((p, i) => <path key={i} d={slice(i / n + 0.004, (i + 1) / n - 0.004, 0.81, 0.96)} fill={p.on ? '#1b8246' : '#262b29'} fillOpacity={p.on > 1 ? 1 : 0.85} />)}
      {l.pieces?.map((p, i) => txt(i, (i + 0.5) / n, 0.885, n > 8 ? 7 : 9.5, p.label))}
      {l.pieces?.map((p, i) => p.sub && txt(`s${i}`, (i + 0.5) / n, 0.69, 7, p.sub))}
      {d && <g transform={`rotate(${-turn(d.value)})`}>{Array.from({ length: l.day ? 0 : Math.round(d.per / d.step) }, (_, i) => <path key={i} d="M0 -96V-90" stroke="#f3f1e8" strokeWidth={i % Math.round(d.every / d.step) ? 0.5 : 1.3} transform={`rotate(${(i * d.step / d.per) * 360})`} />)}</g>}
      {l.chars?.map((c, i, all) => txt(i, (i - (all.length - 1) / 2) * Math.min(0.039, 0.9 / all.length), 0.88, 12, c))}
      {l.top && txt('t', 0, 0.88, 9, l.top)}{l.bottom && txt('b', 0.5, 0.88, 9, l.bottom)}
      {l.big && <text y={l.caption ? 4 : 11} fontSize={Math.min(34, 170 / (l.big.length + (l.unit?.length ?? 0) * 0.5))}>{l.big}<tspan fontSize="12"> {l.unit}</tspan></text>}
      {l.caption && <text y="24" fontSize="11">{l.caption}</text>}
      {l.marks && <><text x="-52" y="8" fontSize="24">−</text><text x="52" y="8" fontSize="24">+</text></>}
    </svg>
  )
}

/** Where things stand on the page while the plate is open (for the pictures laid on it). */
export const seatStyle = (diameter: number) => ({ width: `calc(var(--hm-pr) * ${diameter})`, height: `calc(var(--hm-pr) * ${diameter})` }) as CSSProperties
