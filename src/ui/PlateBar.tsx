import { useEffect, useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent } from 'react'
import type { WeightUnit } from '../db/types'
import { fmtWeight } from '../logic/train'
import { PLATES, loadPlates, plateTotal } from '../logic/plates'
import { haptic } from './haptic'

/** How each plate looks: thickness and height in px, heaviest first (same order as PLATES). */
const LOOK: Record<WeightUnit, { th: number; h: number }[]> = {
  kg: [{ th: 14, h: 84 }, { th: 11, h: 68 }, { th: 9, h: 54 }, { th: 7, h: 42 }],
  lbs: [{ th: 14, h: 84 }, { th: 12, h: 72 }, { th: 9, h: 56 }, { th: 8, h: 46 }, { th: 6, h: 38 }],
}
const COLLAR = 52 // px from the centre to where plates start
const SLEEVE = 88 // px of sleeve the plates must fit in (scaled down when heavier)
const GAP = 2
const STEP: Record<WeightUnit, number> = { kg: 2.5, lbs: 5 } // one tap of − / +
const MAX = 999

type Plate = { id: number; v: number; d: number; out?: boolean; x?: number }
type Load = { list: Plate[]; rest: number }

let uid = 0
const HINT = 'rf-plate-hint'

/**
 * The weight as a loaded barbell. It only changes when you mean it to: tap the number (or the bar) to load it. Then
 * − and + step the weight (hold to run), the plate chips add a plate, tapping the bar takes the nearest one off, and the
 * plates slide on and off as the number rolls. Nothing is saved until you tap Save; × puts it back.
 */
export function PlateBar({ weight, unit, label, onCommit, autoEdit = false, onClose, empty = false }: {
  weight: number
  unit: WeightUnit
  label: string
  onCommit: (weight: number) => void
  /** Open straight into loading (Settings opens it from a row's weight). */
  autoEdit?: boolean
  /** Called after Save or ×. */
  onClose?: () => void
  /** No weight set yet: shows a dash and "Tap to set the weight" instead of 0. */
  empty?: boolean
}) {
  const values = PLATES[unit]
  const looks = LOOK[unit]
  const kind = (v: number) => Math.max(0, values.indexOf(v))
  const sumOf = (l: Load) => plateTotal(l.list.filter((p) => !p.out).map((p) => p.v), l.rest)

  /** Where each plate on the bar sits (px from the collar outwards), scaled to fit the sleeve. */
  const layout = (list: Plate[]) => {
    const live = list.filter((p) => !p.out)
    const width = live.reduce((t, p) => t + looks[kind(p.v)].th + GAP, 0)
    const s = Math.min(1, SLEEVE / Math.max(1, width))
    const pos = new Map<number, number>()
    let cum = 0
    for (const p of live) { pos.set(p.id, cum); cum += (looks[kind(p.v)].th + GAP) * s }
    return { live, s, pos, cum }
  }

  /** The bar for weight `w`, keeping the plates that stay (so only the change animates). */
  const reconcile = (l: Load, w: number, stagger = false): Load => {
    const r = loadPlates(w, values)
    const { pos } = layout(l.list)
    const free = l.list.filter((p) => !p.out)
    const list: Plate[] = r.plates.map((v, i) => {
      const k = free.findIndex((p) => p.v === v)
      if (k >= 0) return { ...free.splice(k, 1)[0], d: 0 }
      return { id: ++uid, v, d: stagger ? 120 + i * 45 : 0 }
    })
    const leaving = free.map((p) => ({ ...p, out: true, x: pos.get(p.id) ?? 0 }))
    return { list: [...list, ...leaving].sort((a, b) => b.v - a.v || a.id - b.id), rest: r.rest }
  }

  const [load, setLoad] = useState<Load>(() => reconcile({ list: [], rest: 0 }, weight, true))
  const [editing, setEditing] = useState(autoEdit)
  const [dir, setDir] = useState<'up' | 'down'>('up')
  const [hint, setHint] = useState(() => { try { return !localStorage.getItem(HINT) } catch { return false } })
  // The bar as last drawn, for the step handlers (a held button fires between renders).
  const latest = useRef(load)
  useEffect(() => { latest.current = load })
  const sum = sumOf(load)
  const delta = Math.round((sum - weight) * 100) / 100

  // Plates sliding off are dropped once their exit has played.
  const hasOut = load.list.some((p) => p.out)
  useEffect(() => {
    if (!hasOut) return
    const t = window.setTimeout(() => setLoad((l) => ({ ...l, list: l.list.filter((p) => !p.out) })), 260)
    return () => window.clearTimeout(t)
  }, [load, hasOut])

  // A change from elsewhere (level up, undo) rebuilds the bar, unless you're in the middle of loading it.
  useEffect(() => {
    const l = latest.current
    if (editing || Math.abs(sumOf(l) - weight) < 0.001) return
    setDir(weight > sumOf(l) ? 'up' : 'down')
    setLoad(reconcile(l, weight))
  }, [weight]) // eslint-disable-line react-hooks/exhaustive-deps

  /** Move the draft by `by` (a step, a plate, or minus a plate). */
  const nudge = (by: number) => {
    const l = latest.current
    const from = sumOf(l)
    const to = Math.min(MAX, Math.max(0, Math.round((from + by) * 100) / 100))
    if (to === from) return
    haptic()
    setDir(to > from ? 'up' : 'down')
    const next = reconcile(l, to)
    latest.current = next
    setLoad(next)
  }

  // Hold − or + to keep going: one step at once, then faster and faster.
  const hold = useRef<{ t: number; n: number } | null>(null)
  const stop = () => { if (hold.current) window.clearTimeout(hold.current.t); hold.current = null }
  useEffect(() => stop, [])
  const press = (by: number) => (ev: PointerEvent<HTMLButtonElement>) => {
    ev.preventDefault()
    stop()
    nudge(by)
    const run = () => {
      if (!hold.current) return
      nudge(by)
      hold.current.n++
      hold.current.t = window.setTimeout(run, Math.max(60, 150 - hold.current.n * 10))
    }
    hold.current = { n: 0, t: window.setTimeout(run, 420) }
  }

  const open = () => {
    if (editing) return
    haptic()
    setEditing(true)
    if (hint) { setHint(false); try { localStorage.setItem(HINT, '1') } catch { /* private mode */ } }
  }
  const save = () => {
    haptic()
    if (delta !== 0) onCommit(sum)
    setEditing(false)
    onClose?.()
  }
  const cancel = () => {
    haptic()
    setDir(weight > sum ? 'up' : 'down')
    setLoad(reconcile(latest.current, weight))
    setEditing(false)
    onClose?.()
  }

  const { live, s, pos, cum } = layout(load.list)

  // Tap on the bar while loading: take off the plate nearest the finger (thin plates don't need a precise tap).
  const tapBar = (ev: MouseEvent<HTMLDivElement>) => {
    if (!editing) { open(); return }
    const r = ev.currentTarget.getBoundingClientRect()
    const d = Math.abs(ev.clientX - (r.left + r.width / 2)) - COLLAR
    if (d < -10 || !live.length) return
    let best: Plate | null = null
    let gap = Infinity
    for (const p of live) {
      const mid = (pos.get(p.id) ?? 0) + (looks[kind(p.v)].th * s) / 2
      const g = Math.abs(d - mid)
      if (g < gap) { gap = g; best = p }
    }
    if (best && gap < 28) nudge(-best.v)
  }

  const plates = load.list.map((p) => {
    const k = kind(p.v)
    const { th, h } = looks[k]
    const x = p.out ? (p.x ?? 0) : (pos.get(p.id) ?? 0)
    const w = th * s
    return (['l', 'r'] as const).map((side) => (
      <span
        key={`${p.id}${side}`}
        className="pb-slot"
        style={{ width: w, height: h, transform: `translate3d(${side === 'r' ? COLLAR + x : -(COLLAR + x + w)}px, -50%, 0)` }}
      >
        <i className={`pb-plate k${k} ${side}${p.out ? ' out' : ''}`} style={{ animationDelay: `${p.d}ms` }} />
      </span>
    ))
  })

  const minus = <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14" /></svg>
  const plus = <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>

  return (
    <div className={`pb${editing ? ' editing' : ''}`}>
      <div className="pb-head">
        {editing && (
          <button type="button" className="pb-step" onPointerDown={press(-STEP[unit])} onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop}
            onClick={(e) => { if (e.detail === 0) nudge(-STEP[unit]) }} aria-label={`${fmtWeight(STEP[unit])} ${unit} less`}>{minus}</button>
        )}
        <button type="button" className="pb-num" onClick={open} aria-label={editing ? `${label}: ${fmtWeight(sum)} ${unit}` : `${label}: ${fmtWeight(sum)} ${unit}. Change`}>
          {empty && !editing ? <span className="pb-n pb-empty">—</span> : <span key={sum} className={`pb-n ${dir}`}>{fmtWeight(sum)}</span>}
          <small>{unit}</small>
        </button>
        {editing && (
          <button type="button" className="pb-step" onPointerDown={press(STEP[unit])} onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop}
            onClick={(e) => { if (e.detail === 0) nudge(STEP[unit]) }} aria-label={`${fmtWeight(STEP[unit])} ${unit} more`}>{plus}</button>
        )}
      </div>

      <div className="pb-bar" onClick={tapBar} role="img" aria-label={`${live.length} plates on the bar.${editing ? ' Tap the bar to take a plate off.' : ' Tap to change the weight.'}`}>
        <span className="pb-rod" />
        <span className="pb-grip" />
        <span className="pb-collar l" style={{ transform: `translate3d(${-COLLAR}px, -50%, 0)` }} />
        <span className="pb-collar r" style={{ transform: `translate3d(${COLLAR - 5}px, -50%, 0)` }} />
        {plates}
        {load.rest > 0 && (
          <span className="pb-rest" style={{ transform: `translate3d(${COLLAR + cum + 6}px, -50%, 0)` }}>+{fmtWeight(load.rest)}</span>
        )}
      </div>

      {editing ? (
        <div className="pb-edit">
          <div className="pb-tray" role="group" aria-label="Add a plate">
            {values.map((v, k) => (
              <button key={v} type="button" className={`pb-chip k${k}`} style={{ '--k': k } as CSSProperties} onClick={() => nudge(v)} aria-label={`Add ${fmtWeight(v)} ${unit}`}>
                <b>+{fmtWeight(v)}</b>
              </button>
            ))}
          </div>
          <div className="pb-save">
            <button type="button" className={`pb-ok${delta === 0 ? ' idle' : ''}`} onClick={save}>
              <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
              {delta === 0 ? 'No change' : `Save ${fmtWeight(sum)} ${unit}`}
              {delta !== 0 && <em key={delta} className={delta > 0 ? 'up' : 'down'}>{delta > 0 ? '+' : '−'}{fmtWeight(Math.abs(delta))}</em>}
            </button>
            <button type="button" className="pb-x" onClick={cancel} aria-label="Cancel, keep the old weight">
              <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
            </button>
          </div>
        </div>
      ) : empty ? <p className="pb-hint">No weight yet · tap to set it</p> : hint ? <p className="pb-hint">Tap the weight to change it</p> : null}
    </div>
  )
}
