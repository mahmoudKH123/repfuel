import { useEffect, useLayoutEffect, useReducer, useRef, type CSSProperties, type TouchEvent } from 'react'
import { fmtClock, restLeft } from '../logic/train'
import { haptic } from './haptic'
import { attachLift, detachLift, dragLift, knock, pressLift, releaseLift, showLift, throwLift, type Lift } from './liftEngine'
import { plateWorks } from './plateGL'
import type { Rest } from './rest'
import { useHold } from './tap'

/** The lift you're on as a weight plate (drawn by ui/liftEngine.ts). Tap it to change the weight, drag it sideways for
 *  another lift; up and down still scrolls the page. It runs the rest clock itself, so the page around it stays still. */
export function LiftPlate({ make, rest, clock, onRest, onRestEnd, onNudge, step, unit, dir, canStep, onStep, onTap, label }: {
  /** What the plate shows, given the seconds of rest left (null = not resting, or not showing it). */
  make: (left: number | null) => Lift
  rest: Rest | null
  /** Show the running rest (not while you change the weight or pick a plate). */
  clock: boolean
  onRest: (r: Rest | null) => void
  onRestEnd: () => void
  /** Changing the weight: − and + work, this much at a time. */
  onNudge?: (by: number) => void
  step: number
  unit: string
  dir: 1 | -1
  canStep: boolean
  onStep: (d: 1 | -1) => void
  onTap: () => void
  label: string
}) {
  const box = useRef<HTMLDivElement>(null), steps = useRef(onStep)
  useEffect(() => { steps.current = onStep })
  useLayoutEffect(() => {
    attachLift(box.current!, (d) => steps.current(d))
    return detachLift
  }, [])

  const [, beat] = useReducer((n: number) => n + 1, 0)
  useEffect(() => {
    if (!rest) return
    const id = window.setInterval(beat, 200)
    document.addEventListener('visibilitychange', beat)
    return () => { window.clearInterval(id); document.removeEventListener('visibilitychange', beat) }
  }, [rest])
  const left = rest ? restLeft(rest.endsAt) : 0
  useEffect(() => { if (rest && left <= 0) onRestEnd() }, [rest, left, onRestEnd])
  const resting = clock && !!rest && left > 0
  // The last three seconds are felt, so you can rest without looking.
  const last3 = resting && left <= 3 ? left : 0
  useEffect(() => { if (last3) haptic('count') }, [last3])
  const lift = make(resting ? left : null)
  // Every render: showLift itself skips what hasn't changed.
  useLayoutEffect(() => { showLift(lift, dir) })

  const holdRest = useHold((by) => {
    if (!rest) return
    haptic('tick')
    knock(by > 0 ? 1 : -0.8)
    const endsAt = rest.endsAt + by * 1000, sec = Math.ceil((endsAt - Date.now()) / 1000)
    onRest(sec > 0 ? { ...rest, endsAt, total: Math.max(rest.total, sec) } : null)
  })
  const holdWeight = useHold((by) => { haptic('tick'); knock(by > 0 ? 1.5 : -1.2); onNudge?.(by) })

  const touch = useRef<{ x: number; y: number; at: number; axis?: 'h' | 'v' } | null>(null)
  const touched = useRef(0)
  const onStart = (e: TouchEvent<HTMLElement>) => {
    const t = e.touches[0], r = e.currentTarget.getBoundingClientRect()
    touch.current = { x: t.clientX, y: t.clientY, at: performance.now() }
    pressLift(((t.clientX - r.left) / r.width) * 2 - 1, ((t.clientY - r.top) / r.height) * 2 - 1)
  }
  const onMove = (e: TouchEvent) => {
    const s = touch.current
    if (!s) return
    const dx = e.touches[0].clientX - s.x, dy = e.touches[0].clientY - s.y
    if (!s.axis) {
      if (Math.hypot(dx, dy) < 9) return
      s.axis = Math.abs(dx) > Math.abs(dy) ? 'h' : 'v'
    }
    // Nowhere to go: it gives a little and comes back.
    if (s.axis === 'h') dragLift(canStep ? dx : dx * 0.2)
    else releaseLift()
  }
  const onEnd = (e: TouchEvent) => {
    const s = touch.current
    touch.current = null
    touched.current = Date.now()
    releaseLift()
    if (!s) return
    const dx = e.changedTouches[0].clientX - s.x
    if (s.axis === 'h') throwLift(dx, dx / Math.max(1, performance.now() - s.at), canStep)
    else if (!s.axis && e.type === 'touchend') onTap()
  }
  return (
    <div className="hm-plate" ref={box}>
      {!plateWorks() && <FlatPlate lift={lift} />}
      <button
        type="button" className="hm-hit" aria-label={label}
        onTouchStart={onStart} onTouchMove={onMove} onTouchEnd={onEnd} onTouchCancel={onEnd}
        // Touch is handled above; this is for a mouse or the keyboard.
        onClick={() => { if (Date.now() - touched.current > 700) onTap() }}
        onKeyDown={(e) => { if (canStep && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) onStep(e.key === 'ArrowRight' ? 1 : -1) }}
      />
      {resting && <>
        <button type="button" className="lf-pm l" aria-label="15 seconds less rest" {...holdRest(-15)} />
        <button type="button" className="lf-pm r" aria-label="15 seconds more rest" {...holdRest(15)} />
      </>}
      {onNudge && <>
        <button type="button" className="lf-pm l" aria-label={`${step} ${unit} less`} {...holdWeight(-step)} />
        <button type="button" className="lf-pm r" aria-label={`${step} ${unit} more`} {...holdWeight(step)} />
      </>}
      <span className="visually-hidden" role="timer">{resting ? `Rest, ${fmtClock(left)} left` : ''}</span>
    </div>
  )
}

/** The same plate as plain shapes, for a phone that can't draw the real one. */
function FlatPlate({ lift }: { lift: Lift }) {
  const s = lift.sides[lift.on]
  const marks = s.quiet ? null : s.marks ?? ['−', '+']
  return (
    <div className="lf-flat" aria-hidden="true" style={{ '--done': s.labels.length ? s.done / s.labels.length : lift.core } as CSSProperties}>
      <small>{s.top ?? (s.labels.length ? `${s.done} OF ${s.labels.length} SETS` : '')}</small>
      <b>{s.big}{s.unit && <i>{s.unit}</i>}</b>
      <span>{s.caption}</span>
      {s.bottom && <small>{s.bottom}</small>}
      {marks && <><em className="l">{marks[0]}</em><em className="r">{marks[1]}</em></>}
    </div>
  )
}
