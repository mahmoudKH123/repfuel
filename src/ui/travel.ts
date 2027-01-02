import { PI, canvas, pageWidth, clamp, reduced, turnY, wipe } from './plateGL'
import { scroller } from './scroller'

/* The one plate goes from page to page. The page you leave hands over its plate as it stands (`leaving`), the plate sets off at
   once on a layer of its own (`travel`), and the new page takes it over as soon as it is there (`arrive`), in the middle of its
   way. It turns over while it goes: the new page is on its back, and the faces change while it stands edge-on. On Add food only
   its top edge looks over the tab bar, until you pick a food (ui/foodEngine.ts). Tap another tab on the way and it goes on from
   wherever it is. */

export type Page = 'today' | 'week' | 'add' | 'train' | 'settings' | 'report'
type Mat = number[]
/** Where a plate is, px from the top left of the page, and how big. */
export interface Pose { x: number; y: number; R: number }
/** Draws one page's plate somewhere else than in its place, leaning by `lean`. */
type Draw = (p: Pose, lean: Mat) => void

const ORDER: Page[] = ['today', 'week', 'report', 'add', 'train', 'settings']
/** How long it takes, ms. */
const TURN = 500
/** How far the plate may get before its new page is there: just short of edge-on. */
const WAIT = 0.4
/** Leaves gently, runs, and lands softly. */
const glide = (x: number) => 1 - (1 - x ** 1.4) ** 2.6
/** Already moving when a new tab is tapped: no gentle start. */
const onward = (x: number) => 1 - (1 - x) ** 2.4
/** Where the turn stands edge-on, as a share of the time: what's new on the page starts to show here. */
const HALF = 0.45
/** From Add food it rises over the page: what's under its place shows once it is past that. */
const PAST = 0.62

interface Left { pose: Pose; draw: Draw; angle: number; face?: Page; at: number }
interface Flight {
  to: Page
  /** Whose plate `old` draws. */
  face: Page
  from: Pose
  old: Draw
  /** How far it was turned when it set off, and where the turn ends. */
  a0: number
  a1: number
  t: number
  ease: (x: number) => number
  glow: number
  hosted: boolean
  /** It comes from Add food, up from behind the tab bar. */
  rising: boolean
  /** Where it was when its new page took it over: it goes on from exactly there. */
  met: Pose | null
  /** The lines of Add food's list that know when to come in. */
  told: WeakSet<Element>
  /** When all of them are in (ms, as the clock goes). */
  end?: number
  /** Since it set off (ms, as the clock goes), for a page that never comes. */
  since: number
  last: number
}
let left: Left | null = null, flight: Flight | null = null
let raf = 0, glowing = 1
let layer: HTMLElement | null = null
/** Where the plate rested on each page the last time. */
const rests: Partial<Record<Page, Pose>> = {}
/** How strong the pool of light is on each page. */
const GLOW: Partial<Record<Page, number>> = { add: 0, settings: 0.55 }

const mix = (a: number, b: number, e: number) => a + (b - a) * e
/** It comes a little towards you as it turns. */
const nearer = (e: number) => 1 + 0.035 * Math.sin(PI * e)

/** The plate at this moment. `to`: where it will rest. */
function moment(f: Flight, to: Pose) {
  const e = f.ease(f.t), a = mix(f.a0, f.a1, e), turned = Math.abs(a) > PI / 2
  const angle = turned ? a - Math.sign(a) * PI : a
  return {
    e, angle, lean: turnY(angle),
    pose: { x: mix(f.from.x, to.x, e), y: mix(f.from.y, to.y, e), R: mix(f.from.R, to.R, e) * nearer(e) },
    old: turned ? null : f.old,
  }
}

/** The page's plate goes away with the page. Call it while the canvas is still on it. `draw` must keep everything it needs.
 *  `still`: the plate does not scroll with the page. */
export function leaving(pose: Pose, draw: Draw, still = false) {
  const top = still ? 0 : scroller()?.scrollTop ?? 0, now = performance.now()
  if (flight?.hosted) {
    const m = moment(flight, rests[flight.to] ?? flight.from)
    left = { pose: { ...m.pose, y: m.pose.y - top }, draw: m.old ?? draw, angle: m.angle, face: m.old ? flight.face : flight.to, at: now }
  } else left = { pose: { ...pose, y: pose.y - top }, draw, angle: 0, at: now }
}
/** The last page's plate, while its face is the one on its way: what is written on it must stay as it is. */
export const carried = (): Draw | null => flight?.old ?? null

function stopLayer() { cancelAnimationFrame(raf); raf = 0 }
/** No plate on its way any more. */
export function grounded() {
  stopLayer()
  flight = left = null
  if (layer && canvas?.parentElement === layer) canvas.remove()
}

/** Another page is open. Runs after the old page is gone and before the new one sets itself up (App.tsx). */
export function travel(a: Page, b: Page) {
  const was = flight, now = performance.now()
  let l = left && now - left.at < 250 ? left : null
  // Still on its own layer: its page had not come yet.
  if (was && !was.hosted) {
    const m = moment(was, rests[was.to] ?? was.from)
    l = { pose: m.pose, draw: was.old, angle: m.angle, face: was.face, at: now }
  }
  const page = document.querySelector<HTMLElement>('main.screen')
  grounded()
  if (!l || !canvas || !pageWidth() || reduced()) return
  // The page's own fade would take the plate along.
  if (page) page.style.animation = 'none'
  const face = l.face ?? a, dir = ORDER.indexOf(b) > ORDER.indexOf(a) ? 1 : -1
  flight = {
    to: b, face, from: l.pose, old: l.draw, a0: l.angle,
    // Back to the page whose face is still showing: it only turns back.
    a1: face === b ? 0 : (Math.abs(l.angle) > 0.2 ? Math.sign(l.angle) : dir) * PI,
    t: 0, ease: was ? onward : glide, glow: was ? glowing : GLOW[a] ?? 1, hosted: false, rising: a === 'add', met: null, told: new WeakSet(), since: now, last: 0,
  }
  // Its own layer, behind the page's words and the tab bar.
  const app = document.querySelector('.app'), before = app?.querySelector(':scope > .scroller')
  if (!app || !before) { grounded(); return }
  if (!layer) { layer = document.createElement('div'); layer.setAttribute('aria-hidden', 'true'); layer.style.cssText = 'position:absolute;inset:0;z-index:0;overflow:hidden;pointer-events:none' }
  if (layer.nextSibling !== before) app.insertBefore(layer, before)
  layer.append(canvas)
  Object.assign(canvas.style, { top: '0', left: '0', opacity: '1' })
  // It comes up from behind the tab bar: the page's fade at the bottom would hide it there.
  if (a === 'add') app.querySelector(':scope > .tabs-edge')?.animate([{ opacity: 0 }, { opacity: 0, offset: 0.42 }, { opacity: 1, offset: 0.54 }, { opacity: 1 }], TURN)
  draw()
  raf = requestAnimationFrame(step)
}

/** Drawn by this file while it waits for the new page. */
function draw() {
  const f = flight
  if (!f || !wipe()) return
  const m = moment(f, rests[f.to] ?? f.from)
  light(mix(f.glow, GLOW[f.to] ?? 1, m.e))
  f.old(m.pose, m.lean)
}
/** On by one picture. A page being built can hold one up: the plate never skips ahead because of it. */
function tick(f: Flight, now: number) {
  f.t = Math.min(1, f.t + (f.last ? clamp(now - f.last, 0, 34) : 8) / TURN)
  f.last = now
}
function step(now: number) {
  const f = flight
  if (!f || f.hosted) return
  tick(f, now)
  f.t = Math.min(f.t, WAIT)
  if (performance.now() - f.since > 1500) { grounded(); light(GLOW[f.to] ?? 1); return }
  draw()
  raf = requestAnimationFrame(step)
}
function light(v: number) {
  glowing = v
  const pool = document.querySelector<HTMLElement>('.stage-pool')
  if (pool) pool.style.opacity = v.toFixed(3)
}

/* ---------- the new page ---------- */

/** The new page's plate has its place: it takes over the one on its way, if there is one. `play` and `stop` are its engine's
 *  (ui/plateGL.ts). `landed`: it rests. */
export function arrive(host: HTMLElement, play: (tag: string, ms: number, run: () => void, ease?: (x: number) => number) => void, stop: (tag: string) => void, landed?: () => void): boolean {
  const f = flight
  if (!f || f.hosted) return false
  stopLayer()
  f.hosted = true
  f.met = moment(f, rests[f.to] ?? f.from).pose
  reveal(host, Math.max(0, HALF - f.t) * TURN, Math.max(0, (f.rising ? PAST : HALF) - f.t) * TURN)
  play('travel', 9000, () => {
    if (flight !== f) { stop('travel'); return }
    tick(f, performance.now())
    if (f.to === 'add') uncover(f)
    if (f.t >= 1) { flight = null; stop('travel'); landed?.() }
  }, (x) => x)
  return true
}
/** For an engine's drawing: null when its plate is simply in its place, `rest`. `old`: draw this instead, the last page's face is
 *  still in front. */
export function underway(rest: Pose, glow: number): { pose: Pose; lean: Mat; old: Draw | null; glow: number; e: number } | null {
  const f = flight
  if (!f?.hosted) return null
  const to = rests[f.to] = { x: rest.x, y: rest.y, R: rest.R }
  if (f.met) {
    // Its place is only known for sure now: the way bends towards it from here, without a jump.
    const e = f.ease(f.t), part = (at: number, end: number) => (at - end * e) / (1 - e)
    if (e < 0.95) f.from = { x: part(f.met.x, to.x), y: part(f.met.y, to.y), R: part(f.met.R / nearer(e), to.R) }
    f.met = null
  }
  const m = moment(f, to)
  glowing = mix(f.glow, glow, m.e)
  return { ...m, glow: glowing }
}

const come = (el: Element, delay: number) => el.animate([{ opacity: 0, translate: '0 8px' }, { opacity: 1, translate: '0 0' }], { duration: 260, delay, fill: 'backwards', easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' })
/** The same, `delay` ms from now, as part of something that takes `whole` ms. Each line is a picture of its own while it fades, and
 *  the phone draws the page again when one stops being that: they all stop together, once the plate lies still. */
const comeIn = (el: Element, delay: number, whole: number) => el.animate([
  { opacity: 0, translate: '0 8px' }, { opacity: 0, translate: '0 8px', offset: Math.min(1, delay / whole), easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
  { opacity: 1, translate: '0 0', offset: Math.min(1, (delay + 260) / whole) }, { opacity: 1, translate: '0 0' },
], whole)
/** Add food's list comes in from the top down, each line as the plate has gone by. Its foods may come a few pictures after the page. */
function uncover(f: Flight) {
  const to = rests.add
  if (!to) return
  f.end ??= performance.now() + (1 - f.t) * TURN + 280
  const whole = Math.max(1, f.end - performance.now())
  let way: number[] | null = null
  for (const el of document.querySelectorAll<HTMLElement>('.addpage :is(.hm-kick, .hm-day, .fa-find, .fa-way, nav, .fa-group h2, .fa-list, .fa-row)')) {
    if (f.told.has(el)) continue
    const b = el.getBoundingClientRect()
    if (b.top > innerHeight) break
    f.told.add(el)
    way ??= Array.from({ length: 25 }, (_, i) => { const p = moment({ ...f, t: mix(f.t, 1, i / 24) }, to).pose; return p.y - p.R })
    const i = way.findIndex((top) => top >= b.bottom), delay = (i < 0 ? 0.8 : i / 24) * (1 - f.t) * TURN
    // The line under the list waits for its rows. Not faded: that would draw the whole list again for every picture.
    if (el.matches('.fa-list')) { el.style.borderColor = 'transparent'; window.setTimeout(() => { el.style.borderColor = '' }, (1 - f.t) * TURN); continue }
    // Instead of the rows' own entrance, which would bring them in under the plate.
    if (el.matches('.fa-row')) el.style.animation = 'none'
    comeIn(el, delay, whole)
  }
}
/** What's on the page comes in as the new face does, what's under the plate after `low` ms. */
function reveal(host: HTMLElement, delay: number, low: number) {
  const page = host.closest<HTMLElement>('.td')
  if (!page) return
  const parts: Element[] = []
  const walk = (el: Element) => {
    for (const c of el.children) {
      if (c === host || c === canvas) continue
      if (c.contains(host) || c.matches('.hm-head, .hm-line')) walk(c)
      else if (c.matches('.hm-word')) parts.push(...c.querySelectorAll(':scope > svg'))
      else if (c.matches('.visually-hidden')) continue
      else parts.push(c)
    }
  }
  walk(page)
  // The button over the page (ui/setParts.tsx).
  for (const el of document.querySelectorAll('body > .lf-dock:not(.off)')) el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, delay: low, fill: 'backwards', easing: 'ease-out' })
  for (const el of parts) {
    const at = el.compareDocumentPosition(host) & Node.DOCUMENT_POSITION_PRECEDING ? low : delay, own = el.getAnimations()
    if (!own.length) come(el, at)
    // Its own entrance, only later.
    for (const a of own) a.effect?.updateTiming({ delay: Number(a.effect.getTiming().delay) + at, fill: 'both' })
  }
  // The title's letters drop in by themselves, now together with the rest.
  for (const u of page.querySelectorAll('.hm-word .in u')) for (const a of u.getAnimations()) a.effect?.updateTiming({ delay: Number(a.effect.getTiming().delay) + Math.max(0, delay - 170) })
}
