import { useCallback, useEffect, useRef } from 'react'
import { haptic } from './haptic'

const SLOTS = 5 // Today, Week, +, Train, Settings
const PAD = 6 // the bar's side padding (matches .tabs)
const HOLD_MS = 200 // press this long to lift the bubble without moving
const MOVE_PX = 6 // or slide this far

/**
 * iPhone-style tab bar lens. Press and slide along the bar: the glass bubble lifts, follows your finger,
 * stretches with your speed and magnifies the icons under it; let go and it settles on the nearest tab and opens it. A plain tap works as before.
 * Returns a callback ref for the <nav>, so it follows the bar when it remounts (Add food shows its own copy).
 */
export function useTabDrag(onPick: (slot: number) => void) {
  const pick = useRef(onPick)
  useEffect(() => { pick.current = onPick })

  return useCallback((nav: HTMLElement | null) => {
    if (!nav) return
    const bubble = nav.querySelector<HTMLElement>('.tab-bubble')
    if (!bubble) return
    const buttons = () => Array.from(nav.querySelectorAll<HTMLElement>(':scope > button'))
    let s: null | {
      id: number; x0: number; x: number; lastX: number; lastT: number; v: number
      lifted: boolean; slot: number; timer: number; raf: number
    } = null
    let swallowUntil = 0

    const geo = () => { const r = nav.getBoundingClientRect(); return { left: r.left + PAD, w: (r.width - PAD * 2) / SLOTS } }
    const slotAt = (x: number) => { const { left, w } = geo(); return Math.max(0, Math.min(SLOTS - 1, Math.floor((x - left) / w))) }
    const hover = (slot: number) => buttons().forEach((b, i) => b.classList.toggle('hover', i === slot))

    // Every frame while lifted: bubble centred under the finger (a little past the ends, like rubber), stretched
    // wide and flat by speed; the speed decays so it rounds back up when the finger stops.
    const paint = () => {
      if (!s?.lifted) return
      const { left, w } = geo()
      const x = Math.max(-w * 0.1, Math.min(w * (SLOTS - 1) + w * 0.1, s.x - left - w / 2))
      s.v *= 0.86
      const k = Math.min(Math.abs(s.v) * 0.14, 0.32)
      bubble.style.translate = `${x}px 0`
      bubble.style.scale = `${1.22 + k} ${1.34 - k * 0.55}`
      // Magnifier: whatever sits under the lens grows, most at the centre, easing off towards its edges, so an icon
      // swells as the lens passes over it and shrinks back as it leaves (like looking through a glass bead).
      const c = x + w / 2
      buttons().forEach((b, i) => {
        const d = Math.abs(left + w * (i + 0.5) - (left + c)) / w
        const m = Math.max(0, 1 - d / 0.95)
        b.style.scale = String(1 + 0.42 * m * m * (3 - 2 * m))
      })
      s.raf = requestAnimationFrame(paint)
    }

    const lift = () => {
      if (!s || s.lifted) return
      s.lifted = true
      try { nav.setPointerCapture(s.id) } catch { /* pointer already gone */ }
      nav.classList.add('drag')
      s.slot = slotAt(s.x)
      hover(s.slot)
      haptic()
      s.raf = requestAnimationFrame(paint)
    }

    const down = (e: PointerEvent) => {
      if (s || (e.pointerType === 'mouse' && e.button !== 0)) return
      s = { id: e.pointerId, x0: e.clientX, x: e.clientX, lastX: e.clientX, lastT: e.timeStamp, v: 0, lifted: false, slot: -1, timer: 0, raf: 0 }
      s.timer = window.setTimeout(lift, HOLD_MS)
    }

    const move = (e: PointerEvent) => {
      if (!s || e.pointerId !== s.id) return
      const dt = Math.max(1, e.timeStamp - s.lastT)
      s.v = s.v * 0.5 + ((e.clientX - s.lastX) / dt) * 0.5
      s.lastX = s.x = e.clientX
      s.lastT = e.timeStamp
      if (!s.lifted && Math.abs(e.clientX - s.x0) > MOVE_PX) lift()
      if (s.lifted) {
        const n = slotAt(s.x)
        if (n !== s.slot) { s.slot = n; hover(n); haptic(4) }
      }
    }

    const end = (e: PointerEvent) => {
      if (!s || e.pointerId !== s.id) return
      const was = s
      s = null
      window.clearTimeout(was.timer)
      cancelAnimationFrame(was.raf)
      if (!was.lifted) return // a plain tap: the button's own click handles it
      swallowUntil = e.timeStamp + 500 // the click that follows this release must not also press a button
      // Settle on the chosen slot straight away (the CSS spring takes it from the finger), then open that tab.
      nav.style.setProperty('--slot', String(was.slot))
      nav.classList.remove('drag')
      hover(-1)
      buttons().forEach((b) => { b.style.scale = '' })
      bubble.style.translate = ''
      bubble.style.scale = ''
      if (e.type === 'pointerup') pick.current(was.slot)
    }

    const click = (e: MouseEvent) => {
      if (e.timeStamp < swallowUntil) { e.stopPropagation(); e.preventDefault() }
    }

    nav.addEventListener('pointerdown', down)
    nav.addEventListener('pointermove', move)
    nav.addEventListener('pointerup', end)
    nav.addEventListener('pointercancel', end)
    nav.addEventListener('click', click, true)
    return () => {
      if (s) { window.clearTimeout(s.timer); cancelAnimationFrame(s.raf) }
      buttons().forEach((b) => { b.style.scale = '' })
      nav.removeEventListener('pointerdown', down)
      nav.removeEventListener('pointermove', move)
      nav.removeEventListener('pointerup', end)
      nav.removeEventListener('pointercancel', end)
      nav.removeEventListener('click', click, true)
    }
  }, [])
}
