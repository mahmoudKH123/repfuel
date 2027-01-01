import { useCallback, useEffect, useRef, type MouseEvent, type PointerEvent } from 'react'
import { feelTap } from './haptic'
import { scroller } from './scroller'

/** − and +: one step (`by`) per tap, faster and faster while held. */
export function useHold(run: (by: number) => void) {
  const timer = useRef(0), latest = useRef(run)
  useEffect(() => { latest.current = run })
  const stop = useCallback(() => window.clearTimeout(timer.current), [])
  useEffect(() => stop, [stop])
  return (by: number) => ({
    onPointerDown: (e: PointerEvent) => {
      e.preventDefault()
      e.stopPropagation()
      stop()
      latest.current(by)
      let n = 0
      const button = e.currentTarget
      const go = () => {
        if (!button.isConnected) return // it went away under the finger (−15 ended the rest): no release will come
        latest.current(by)
        timer.current = window.setTimeout(go, Math.max(60, 150 - ++n * 10))
      }
      timer.current = window.setTimeout(go, 420)
    },
    onPointerUp: stop, onPointerLeave: stop, onPointerCancel: stop,
    onClick: (e: MouseEvent) => { if (e.detail === 0) latest.current(by) }, // a keyboard
  })
}

let from = { x: 0, y: 0 }
/** A tap that counts the moment the finger lifts. Safari can drop the click when the page redraws under the finger (a
 *  running rest does that), and a set that isn't counted is the worst thing the button could do. */
export const onTapUp = (run: () => void) => ({
  onPointerDown: (e: PointerEvent) => { from = { x: e.clientX, y: e.clientY } },
  onPointerUp: (e: PointerEvent) => {
    if (Math.hypot(e.clientX - from.x, e.clientY - from.y) > 12) return
    const r = e.currentTarget.getBoundingClientRect()
    if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) { run(); feelTap() }
  },
  onClick: (e: MouseEvent) => { if (e.detail === 0) run() }, // a keyboard
})

let moved = -1e4, still = true
// Only the page itself: the line of food groups also slides, a moment after you stop.
window.addEventListener('scroll', (e) => { if (e.target === scroller()) moved = performance.now() }, { capture: true, passive: true })
/** The same in a long list: a tap that only stops the list from rolling doesn't count. */
export const onListTap = (run: () => void) => {
  const tap = onTapUp(run)
  return { ...tap, onPointerDown: (e: PointerEvent) => { still = performance.now() - moved > 90; tap.onPointerDown(e) }, onPointerUp: (e: PointerEvent) => { if (still) tap.onPointerUp(e) } }
}
