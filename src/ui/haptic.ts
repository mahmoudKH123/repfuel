import { Capacitor, registerPlugin } from '@capacitor/core'
import { PAGES, SHARED, notch, type Page, type Pattern, type Touch } from './feels'

/* When the phone is felt; what it feels like is ui/feels.ts. In the iPhone app its own code plays it (ios/App/App/HapticsPlugin.swift),
   at any moment. A browser only has one short tap: Android by its Vibration API, iPhone (Safari 17.4+) by toggling a hidden
   <input switch>, which works inside a tap only. */

export type Feel = Touch | keyof typeof SHARED | 'notch'

const KEY = 'rf-haptics'
const phone = registerPlugin<{ ready(): void; play(options: Pattern & { feel: string }): void }>('Haptics')
/** True in the iPhone app, false in a browser. */
export const hasHaptics = () => Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('Haptics')

/** On unless switched off in Settings, your profile. */
export const hapticsOn = (): boolean => { try { return localStorage.getItem(KEY) !== '0' } catch { return true } }
export function setHaptics(on: boolean) {
  try { if (on) localStorage.removeItem(KEY); else localStorage.setItem(KEY, '0') } catch { /* private mode: stays on */ }
}

let woken = -1e6
/** Something is about to be felt: the phone's engine sleeps when it has been quiet, and waking it takes a moment. */
export function hapticReady() {
  const now = performance.now()
  if (now - woken < 4000 || !hasHaptics() || !hapticsOn()) return
  woken = now
  phone.ready()
}

let page: Page = 'today'
/** Another page is on screen. Switching feels the same for every page; everything on it feels like that page. */
export function enterPage(to: Page) {
  if (to === page) return
  page = to
  haptic(to === 'report' ? 'paper' : 'page')
}

/** The closest two notches can come and still be felt as two, ms. Faster than that the wheel whirrs evenly. */
const APART = 30
let notched = -1e6, played = -1e6

/** What a browser gives its one short tap for. */
const TAPS: Feel[] = ['tap', 'tick', 'set', 'notch', 'thud', 'best', 'go', 'win', 'warn', 'on', 'off', 'undo', 'pour', 'lift', 'slide']
let label: HTMLLabelElement | null = null

export function haptic(feel: Feel = 'tap'): void {
  try {
    if (!hapticsOn()) return
    const now = performance.now()
    let pattern: Pattern
    if (feel === 'notch') {
      if (now - notched < APART) return
      pattern = notch(now - notched)
      notched = now
    } else pattern = feel in SHARED ? SHARED[feel as keyof typeof SHARED] : PAGES[page][feel as Touch]
    if (feel !== 'think') played = now
    if (hasHaptics()) { phone.play({ feel: feel in SHARED || feel === 'notch' ? feel : `${page} ${feel}`, ...pattern }); return }
    if (!TAPS.includes(feel)) return
    if (typeof navigator.vibrate === 'function') { navigator.vibrate(feel === 'tick' || feel === 'notch' ? 4 : feel === 'go' || feel === 'thud' ? 200 : 8); return }
    if (!label) {
      const input = document.createElement('input')
      input.type = 'checkbox'
      input.setAttribute('switch', '')
      input.id = 'rf-haptic'
      label = document.createElement('label')
      label.htmlFor = 'rf-haptic'
      for (const el of [input, label]) {
        el.setAttribute('aria-hidden', 'true')
        el.tabIndex = -1
        Object.assign(el.style, { position: 'fixed', left: '-100px', top: '0', width: '1px', height: '1px', opacity: '0', pointerEvents: 'none' })
      }
      document.body.append(input, label)
    }
    label.click()
  } catch { /* no haptics here */ }
}

/** Something rolls to its place: call it with how far it is (0 to 1), and it is felt once, as it looks arrived. */
export const seats = (feel: Feel = 'seat') => {
  let down = false
  return (e: number) => { if (!down && e > 0.985) { down = true; haptic(feel) } }
}

/** A tap that was just dealt with: felt as its page's tap, unless it already played something (or opened a page that did). */
export function feelTap() {
  if (!hasHaptics()) return
  const at = performance.now()
  window.setTimeout(() => { if (played < at - 30) haptic() })
}

/** In the iPhone app every button is felt: one that plays nothing of its own gets its page's tap. */
export function feelButtons() {
  if (!hasHaptics()) return
  addEventListener('pointerdown', hapticReady, { passive: true })
  addEventListener('click', (e) => {
    if (!e.isTrusted || !(e.target as Element).closest?.('button, a, select, [role=button], input[type=checkbox], input[type=radio]')) return
    // After the page has dealt with it. Most play theirs as the finger lifts, just before the click.
    window.setTimeout(() => { if (performance.now() - played > 450) haptic() })
  })
}
