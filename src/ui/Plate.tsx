import { useEffect, useLayoutEffect, useRef, type TouchEvent } from 'react'
import { attachPlate, detachPlate, dragPlate, flipPlate, pressPlate, releasePlate, rollDay, showPlate, throwPlate, type PlateData } from './plateEngine'

/** The day as a weight plate (drawn by ui/plateEngine.ts). Tap flips it to the workout, a sideways drag rolls to another day,
 *  up and down still scrolls the page. */
export function Plate({ date, data, label, onDay }: {
  date: string
  data: PlateData
  /** What a screen reader hears: the numbers on both sides. */
  label: string
  onDay: (dir: 1 | -1) => void
}) {
  const box = useRef<HTMLDivElement>(null)
  const day = useRef(onDay)
  useEffect(() => { day.current = onDay })
  useLayoutEffect(() => {
    attachPlate(box.current!, (dir) => day.current(dir))
    return detachPlate
  }, [])
  // Every render: showPlate itself skips what hasn't changed.
  useEffect(() => { showPlate(date, data) })

  const touch = useRef<{ x: number; y: number; at: number; axis?: 'h' | 'v' } | null>(null)
  const touched = useRef(0)
  const onStart = (e: TouchEvent<HTMLElement>) => {
    e.stopPropagation()
    const t = e.touches[0], r = e.currentTarget.getBoundingClientRect()
    touch.current = { x: t.clientX, y: t.clientY, at: performance.now() }
    pressPlate(((t.clientX - r.left) / r.width) * 2 - 1, ((t.clientY - r.top) / r.height) * 2 - 1)
  }
  const onMove = (e: TouchEvent) => {
    const s = touch.current
    if (!s) return
    const dx = e.touches[0].clientX - s.x, dy = e.touches[0].clientY - s.y
    if (!s.axis) {
      if (Math.hypot(dx, dy) < 9) return
      s.axis = Math.abs(dx) > Math.abs(dy) ? 'h' : 'v'
    }
    if (s.axis === 'h') dragPlate(dx)
    else releasePlate()
  }
  const onEnd = (e: TouchEvent) => {
    e.stopPropagation()
    const s = touch.current
    touch.current = null
    touched.current = Date.now()
    releasePlate()
    if (!s) return
    const dx = e.changedTouches[0].clientX - s.x
    if (s.axis === 'h') throwPlate(dx, dx / Math.max(1, performance.now() - s.at))
    else if (!s.axis && e.type === 'touchend') flipPlate()
  }
  return (
    <div className="hm-plate" ref={box}>
      <button
        type="button" className="hm-hit" aria-label={label}
        onTouchStart={onStart} onTouchMove={onMove} onTouchEnd={onEnd} onTouchCancel={onEnd}
        // Touch is handled above; this is for a mouse or the keyboard.
        onClick={() => { if (Date.now() - touched.current > 700) flipPlate() }}
        onKeyDown={(e) => { if (e.key === 'ArrowRight') rollDay(1); else if (e.key === 'ArrowLeft') rollDay(-1) }}
      />
    </div>
  )
}
