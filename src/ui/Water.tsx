import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { addWater } from '../db/repo'
import { undoable } from '../db/undo'
import { STEP_ML, dragWater, stepWidth } from '../logic/waterDrag'
import { afterIntro, introRunning } from './introGate'
import { haptic } from './haptic'
import { openChannel, slosh, type Channel } from './waterChannel'

const DRINKS = [500, 600, 1000]
const HOLD_MS = 420
const SIZE_KEY = 'rf-water-size'
const HINT_KEY = 'rf-water-hint'
const SLACK = 8 // px a finger moves before it is a drag and not a tap
const TICKS_APART = 30 // ms: closer than that two ticks can't be told apart
const L = (ml: number) => (ml >= 1000 ? `${ml / 1000} L` : `${ml} ml`)
const litres = (ml: number) => `${+(ml / 1000).toFixed(2)} L`
const savedSize = () => {
  try { const n = Number(localStorage.getItem(SIZE_KEY)); return DRINKS.includes(n) ? n : DRINKS[0] } catch { return DRINKS[0] }
}

/** Today's water: one line of real water (ui/waterChannel.ts) filling towards your goal (Settings › Targets).
 *  Slide along it to add or take away, in steps of 100 ml. Tap it to add your usual size; hold it to pick another one,
 *  which then becomes the usual. */
export function Water({ date, ml, goal }: { date: string; ml: number; goal: number }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const channel = useRef<Channel | null>(null)
  const [size, setSize] = useState(savedSize)
  const [picking, setPicking] = useState(false)
  /** What the finger has made of it, until the day itself says the same. */
  const [moved, setMoved] = useState<number | null>(null)
  const [dragging, setDragging] = useState(false)
  const [hint, setHint] = useState(() => { try { return !localStorage.getItem(HINT_KEY) } catch { return true } })

  useEffect(() => {
    const c = channel.current = openChannel(canvas.current!)
    return () => { c.stop(); channel.current = null }
  }, [])
  const drag = useRef<{ id: number; x: number; y: number; from: number; to: number; on: boolean; tick: number } | null>(null)
  // The level follows the day. More on the same day is a drink: it falls in as a drop.
  const shown = useRef<{ date: string; ml: number } | null>(null)
  const byHand = useRef(false)
  useEffect(() => {
    const dragged = byHand.current
    byHand.current = false
    drag.current = null
    setDragging(false)
    setMoved(null)
    const share = goal ? ml / goal : 0
    const before = shown.current
    shown.current = { date, ml }
    if (!before && introRunning()) {
      channel.current?.to(0)
      return afterIntro(() => { channel.current?.empty(); channel.current?.to(share) })
    }
    channel.current?.to(share)
    if (before?.date === date && ml > before.ml && !dragged) channel.current?.drop()
    else if (before && before.date !== date) slosh(1)
  }, [date, ml, goal])

  const add = (n: number) => { haptic('pour'); void undoable(`+ ${L(n)} water`, () => addWater(date, n)) }
  const choose = (n: number) => {
    setSize(n)
    setPicking(false)
    try { localStorage.setItem(SIZE_KEY, String(n)) } catch { /* private mode: remembered until the app closes */ }
    add(n)
  }
  // The sizes step back on their own if none is picked.
  useEffect(() => {
    if (!picking) return
    const t = window.setTimeout(() => setPicking(false), 5000)
    return () => window.clearTimeout(t)
  }, [picking])

  const hold = useRef(0), held = useRef(false)
  const press = (e: PointerEvent) => {
    held.current = false
    if (!drag.current?.on) drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, from: ml, to: ml, on: false, tick: 0 }
    window.clearTimeout(hold.current)
    hold.current = window.setTimeout(() => { held.current = true; setPicking(true) }, HOLD_MS)
  }
  const lift = () => window.clearTimeout(hold.current)
  useEffect(() => lift, [])

  const slide = (e: PointerEvent<HTMLButtonElement>) => {
    const d = drag.current
    if (!d || d.id !== e.pointerId || (held.current && !d.on)) return
    if (!d.on) {
      const dx = e.clientX - d.x, dy = e.clientY - d.y
      if (Math.abs(dx) < SLACK || Math.abs(dx) < Math.abs(dy)) return
      lift()
      d.on = held.current = true // the click that may follow is not a drink
      d.x = e.clientX
      e.currentTarget.setPointerCapture(e.pointerId)
      setPicking(false)
      setDragging(true)
    }
    const step = stepWidth(canvas.current!.clientWidth - 8, goal)
    const now = dragWater(d.from, e.clientX - d.x, step)
    // Past empty the finger runs on alone; the moment it turns back the water comes along.
    if (now.exact <= 0) d.x = e.clientX + (d.from / STEP_ML) * step
    channel.current?.drag(goal ? now.exact / goal : 0)
    if (now.ml === d.to) return
    d.to = now.ml
    setMoved(now.ml)
    if (e.timeStamp - d.tick >= TICKS_APART) { d.tick = e.timeStamp; haptic('tick') }
  }
  const letGo = (e: PointerEvent, keep: boolean) => {
    lift()
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    drag.current = null
    if (!d.on) return
    setDragging(false)
    const by = d.to - d.from
    channel.current?.to(goal ? (keep ? d.to : d.from) / goal : 0)
    if (!keep || !by) { setMoved(null); return }
    if (hint) {
      setHint(false)
      try { localStorage.setItem(HINT_KEY, '1') } catch { /* private mode: the hint comes back next time */ }
    }
    byHand.current = true
    undoable(`${by > 0 ? '+' : '−'} ${L(Math.abs(by))} water`, () => addWater(date, by)).catch((err: unknown) => {
      byHand.current = false
      setMoved(null)
      channel.current?.to(goal ? d.from / goal : 0)
      throw err
    })
  }

  return (
    <section className={`hm-water${picking ? ' picking' : ''}${dragging ? ' dragging' : ''}`} aria-label={`Water: ${litres(moved ?? ml)} of ${litres(goal)}`}>
      <button
        type="button" className="hm-water-row" aria-label={`Add ${L(size)} of water. Hold for other sizes`}
        onPointerDown={press} onPointerMove={slide} onPointerUp={(e) => letGo(e, true)} onPointerCancel={(e) => letGo(e, false)} onPointerLeave={lift}
        onContextMenu={(e) => { e.preventDefault(); lift(); held.current = true; setPicking(true) }}
        onClick={() => { if (held.current) held.current = false; else add(size) }}
      >
        <span>Water</span>
        <i><canvas ref={canvas} aria-hidden="true" /></i>
        <span>{litres(moved ?? ml)}</span>
      </button>
      <small className={`hm-water-hint${hint && !picking && !dragging ? '' : ' off'}`} aria-hidden="true">Slide to add or take away</small>
      {picking && (
        <div className="hm-water-sizes" role="group" aria-label="How much water">
          {DRINKS.map((d) => <button type="button" key={d} aria-pressed={d === size} onClick={() => choose(d)}>{L(d)}</button>)}
        </div>
      )}
    </section>
  )
}
