import { useEffect, useRef, useState } from 'react'
import { addWater } from '../db/repo'
import { undoable } from '../db/undo'
import { afterIntro, introRunning } from './introGate'
import { haptic } from './haptic'
import { openChannel, slosh, type Channel } from './waterChannel'

const DRINKS = [500, 600, 1000]
const HOLD_MS = 420
const SIZE_KEY = 'rf-water-size'
const L = (ml: number) => (ml >= 1000 ? `${ml / 1000} L` : `${ml} ml`)
const litres = (ml: number) => `${+(ml / 1000).toFixed(2)} L`
const savedSize = () => {
  try { const n = Number(localStorage.getItem(SIZE_KEY)); return DRINKS.includes(n) ? n : DRINKS[0] } catch { return DRINKS[0] }
}

/** Today's water: one line of real water (ui/waterChannel.ts) filling towards your goal (Settings › Targets).
 *  Tap it to add your usual size; hold it to pick another one, which then becomes the usual. */
export function Water({ date, ml, goal }: { date: string; ml: number; goal: number }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const channel = useRef<Channel | null>(null)
  const [size, setSize] = useState(savedSize)
  const [picking, setPicking] = useState(false)

  useEffect(() => {
    const c = channel.current = openChannel(canvas.current!)
    return () => { c.stop(); channel.current = null }
  }, [])
  // The level follows the day. More on the same day is a drink: it falls in as a drop.
  const shown = useRef<{ date: string; ml: number } | null>(null)
  useEffect(() => {
    const share = goal ? ml / goal : 0
    const before = shown.current
    shown.current = { date, ml }
    if (!before && introRunning()) {
      channel.current?.to(0)
      return afterIntro(() => { channel.current?.empty(); channel.current?.to(share) })
    }
    channel.current?.to(share)
    if (before?.date === date && ml > before.ml) channel.current?.drop()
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
  const press = () => {
    held.current = false
    window.clearTimeout(hold.current)
    hold.current = window.setTimeout(() => { held.current = true; setPicking(true) }, HOLD_MS)
  }
  const lift = () => window.clearTimeout(hold.current)
  useEffect(() => lift, [])

  return (
    <section className={`hm-water${picking ? ' picking' : ''}`} aria-label={`Water: ${litres(ml)} of ${litres(goal)}`}>
      <button
        type="button" className="hm-water-row" aria-label={`Add ${L(size)} of water. Hold for other sizes`}
        onPointerDown={press} onPointerUp={lift} onPointerCancel={lift} onPointerLeave={lift}
        onContextMenu={(e) => { e.preventDefault(); lift(); held.current = true; setPicking(true) }}
        onClick={() => { if (held.current) held.current = false; else add(size) }}
      >
        <span>Water</span>
        <i><canvas ref={canvas} aria-hidden="true" /></i>
        <span>{litres(ml)}</span>
      </button>
      {picking && (
        <div className="hm-water-sizes" role="group" aria-label="How much water">
          {DRINKS.map((d) => <button type="button" key={d} aria-pressed={d === size} onClick={() => choose(d)}>{L(d)}</button>)}
        </div>
      )}
    </section>
  )
}
