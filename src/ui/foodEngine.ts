import type { Macros } from '../db/types'
import {
  BIG, PI, SMALL, UNIT, bigLine, canvas, clamp, dinnerPlate, engrave, font, foodPlateReady, gl, inOut, layBox, letters, motion, mul, out, pageWidth, paints, plateWorks,
  reduced, renderAll, rgb, rimArc, rimText, sheet, turnX, turnY, turnZ, wipe, type Part, type Pen, type RGB, type Rim, type Sheet, type Spring,
} from './plateGL'
import { haptic, seats } from './haptic'
import { arrive, grounded, leaving, underway } from './travel'

/* Add food's plate: a black dinner plate (ui/foodPlateShader.ts) that moves like the plates of Home and Train, with real
   food lying on it. The food's calories are bent over it and its protein, carbs and fat go round the rim. It is one plate
   for the whole of Add food: it comes up from the bottom while you pick foods, rolls up to the top of a food's page, and
   when you add, it turns over and counts down what's left. The pictures are plain elements in a box the engine moves along
   with the plate (`carry`). */

export interface Face {
  /** food: its own numbers. tray: what's left, along the top edge. left: what's left, across the middle. blank: only the words on the rim. */
  kind: 'food' | 'tray' | 'left' | 'blank'
  macros: Macros
  /** How far each macro's name is painted: the share of the day, as on Home. */
  fill?: Omit<Macros, 'kcal'>
  caption?: string
  /** Foods named on the rim, each next to its food. Too many or too long to read: the caption instead. */
  names?: string[]
  /** The − and + moulded beside the food. */
  marks?: boolean
  /** Share of the day's calories, with this food in it: past 1, what's left is written in amber to red. */
  share: number
}
type Place = 'page' | 'tray' | 'over'

const KEYS = ['kcal', 'protein', 'carbs', 'fat'] as const
const num = (n: number) => Math.round(n).toLocaleString('en-US')
const pick = (m: Macros): Macros => ({ kcal: m.kcal, protein: m.protein, carbs: m.carbs, fat: m.fat })

/* ---------- state ---------- */

/** Where it is on the canvas (px), how it stands (radians), and what it shows. */
const S = { x: 0, y: 0, R: 0, slide: 0, flip: 0, tiltX: 0, tiltY: 0, sheen: -3, text: 1, share: 0 }
const spring: Record<'tiltX' | 'tiltY' | 'flip', Spring> = { tiltX: [0, 0, 190, 17], tiltY: [0, 0, 190, 17], flip: [0, 0, 62, 11.5] }
const sides: [Sheet, Sheet] = [sheet(), sheet()]
let cur: Face | null = null
let now: Macros = { kcal: 0, protein: 0, carbs: 0, fat: 0 }
let host: HTMLElement | null = null
let carry: HTMLElement | null = null
let pool: HTMLElement | null = null
let place: Place = 'page'
let low = false // nothing picked: only its top edge looks over the tab bar
let home = { x: 0, y: 0, R: 0 }
let off = { x: 0, y: 0 } // the host inside the canvas
let front = 0 // the flip at which the food faces you
let moving = false
let seated = 0
/** Where the plate was on screen when its last place went away, so the next one carries on from there. */
let last: { x: number; y: number; R: number; share: number; at: number } | null = null
let before: { x: number; y: number; R: number; share: number; at: number } | null = null
const watch = new ResizeObserver(() => settle())

const side = (): 0 | 1 => (Math.abs(Math.round(spring.flip[0] / PI)) % 2) as 0 | 1

/* ---------- colours ---------- */

// Past the day's calories, carbs or fat, how much over is written in the app's warning colours: amber, orange at +15%, red at +30%.
const HEAT = ['#ffb454', '#ff8f4d', '#ff6f5e'], HOT = HEAT.map(rgb)
const step = (over: number): [number, number] => { const i = over < 0.15 ? 0 : 1; return [i, clamp((over - i * 0.15) / 0.15)] }
function hot(over: number): RGB {
  const [i, k] = step(over)
  return HOT[i].map((v, j) => v + (HOT[i + 1][j] - v) * k) as RGB
}
/** The same colour for the words beside the plate. */
export function hotText(over: number) {
  const [i, k] = step(over)
  return `color-mix(in srgb, ${HEAT[i + 1]} ${Math.round(k * 100)}%, ${HEAT[i]})`
}

/* ---------- lettering ---------- */

/** A straight line of letters across the middle, `y` radii below the centre. */
const line = (x: Pen, text: string, family: string, size: number, gap: number, y: number, hot: boolean) => {
  x.font = font(size * UNIT, family)
  letters(x, text, size * UNIT, gap * UNIT, 1, (o) => x.translate(o, y * UNIT), hot)
}
const under = (x: Pen, text: string, size: number, r: number) => {
  x.font = font(size * UNIT, SMALL)
  letters(x, text, size * UNIT, size * 0.22 * UNIT, 1, (o) => { x.rotate(-o / (r * UNIT)); x.translate(0, r * UNIT) })
}
const rims = (m: Macros, fill?: Face['fill'], left = false): Rim[] => {
  const part = (key: 'protein' | 'carbs' | 'fat'): Part[] => {
    const g = Math.round(m[key])
    return [[key.toUpperCase(), clamp(fill?.[key] ?? 0)], [`${Math.abs(g)} G${left && g < 0 ? ' OVER' : ''}`, 1, left && g < 0 && key !== 'protein']]
  }
  return [{ parts: part('protein'), deg: -90, top: true }, { parts: part('carbs'), deg: 40 }, { parts: part('fat'), deg: 140 }]
}

/** Where the foods lie while you write (FoodPlate's "wide" places), so where their names go. */
const AROUND = [[], [-90], [-138, -42], [-90, 142, 38], [-135, -45, 135, 45], [-90, -18, 54, 126, 198]]
/** The names that are new are painted in as their food lands. */
let ink = 1, newNames: string[] = []
function names(x: Pen, list: string[]) {
  const at = AROUND[list.length]
  if (!list.length || !at) return false
  const top = (deg: number) => Math.sin((deg * PI) / 180) <= 0
  const scale = Math.min(1, ...list.map((t, i) => ((360 / Math.max(3, list.length) - 14) * PI) / 180 / rimArc(x, t, top(at[i]))))
  if (scale < 0.62) return false
  list.forEach((t, i) => rimText(x, { parts: [[t, newNames.includes(t) ? ink : 1]], deg: at[i], top: top(at[i]), scale }))
  return true
}

function draw() {
  if (!cur) return
  const f = cur, n = pick(now)
  const key = [f.kind, ...KEYS.map((k) => Math.round(n[k])), f.caption, f.marks, f.names?.join(), Math.round(ink * 24), ...Object.values(f.fill ?? {}).map((v) => Math.round(v * 200))].join('|')
  engrave(sides[side()], key, (x) => {
    if (f.kind === 'tray') {
      rimText(x, { parts: [[`${num(Math.abs(n.kcal))} KCAL ${Math.round(n.kcal) < 0 ? 'OVER' : 'LEFT'}`, 1, Math.round(n.kcal) < 0]], deg: -90, top: true })
      return
    }
    if (f.kind === 'blank') {
      if (names(x, f.names ?? [])) return
      if (f.caption) rimText(x, { parts: [[f.caption, 1]], deg: -90, top: true })
      return
    }
    if (f.kind === 'left') {
      const past = Math.round(n.kcal) < 0
      line(x, num(Math.abs(n.kcal)), BIG, 0.5, 0.012, 0.13, past)
      line(x, past ? 'KCAL OVER' : 'KCAL LEFT', SMALL, 0.135, 0.035, 0.36, past)
      rims(n, f.fill, true).forEach((r) => rimText(x, r))
      return
    }
    bigLine(x, num(n.kcal), 'KCAL', 0.545 * UNIT, 0.19)
    if (f.caption) under(x, f.caption, 0.108, 0.7)
    rims(n, f.fill).forEach((r) => rimText(x, r))
    if (!f.marks) return
    const mx = 0.655 * UNIT, long = 0.066 * UNIT, thin = 0.0175 * UNIT
    x.globalCompositeOperation = 'lighten'
    const bar = (w: number, h: number, cx: number) => {
      for (const c of ['#f00', '#0f0']) { x.fillStyle = c; x.beginPath(); x.roundRect(cx - w, -h, w * 2, h * 2, thin * 0.6); x.fill() }
    }
    bar(long, thin, -mx)
    bar(long, thin, mx)
    bar(thin, long, mx)
  })
}

/* ---------- drawing ---------- */

/** The plate as it was last drawn. */
let lately: Parameters<typeof dinnerPlate>[0] | null = null
function render() {
  if (!host || !cur || !home.R || !wipe()) return
  const x = S.x + S.slide * S.R, over = Math.max(0, S.share - 1, (cur.fill?.carbs ?? 0) - 1, (cur.fill?.fat ?? 0) - 1)
  const plate = lately = {
    x, y: S.y, R: S.R, turn: mul(mul(turnX(S.tiltX), turnY(S.tiltY + S.flip)), turnZ(-S.slide)), faces: sides,
    hot: hot(over), text: S.text, sheen: S.sheen,
  }
  const way = underway(plate, low ? 0 : 0.4)
  // On its way here from another page (ui/travel.ts).
  if (way?.old) way.old(way.pose, way.lean)
  else dinnerPlate(way ? { ...plate, ...way.pose, turn: mul(way.lean, plate.turn) } : plate)
  if (way && pool) pool.style.opacity = way.glow.toFixed(3)
  if (carry) {
    // The food lies a little above the plate and leans with it.
    carry.style.fontSize = `${home.R}px`
    carry.style.transform = `translate(${(x - off.x).toFixed(2)}px, ${(S.y - off.y).toFixed(2)}px) scale(${(S.R / home.R).toFixed(4)}) perspective(${(7 * home.R).toFixed(0)}px) rotateX(${(-S.tiltX).toFixed(4)}rad) rotateY(${(S.tiltY + S.flip - front).toFixed(4)}rad) translateZ(${(0.1 * home.R).toFixed(1)}px)`
  }
}
paints({ render, redraw: () => { if (!host) return; draw(); render() } })

let made = false
/** Makes the plate ready while nothing moves, so neither opening Add food nor the first food you pick waits for it. */
export function foodReady() {
  if (made || host) return
  made = true
  foodPlateReady()
  // The phone finishes the shader at its first drawing: one speck in the corner, wiped as the page's own plate is drawn again.
  dinnerPlate({ x: 0, y: 0, R: 1, turn: turnZ(0), faces: sides, hot: HOT[0], text: 0, sheen: -3 })
  renderAll()
}

/* ---------- places ---------- */

let probe: HTMLElement | null = null
/** Where Home's own plate rests on the screen. */
function homeSpot() {
  probe ??= document.body.appendChild(Object.assign(document.createElement('div'), { style: 'position:fixed;top:0;width:0;height:env(safe-area-inset-top);visibility:hidden' }))
  const R = Math.min(pageWidth() / 2 - 20, 186)
  return { x: pageWidth() / 2, y: probe.offsetHeight + 100 + R, R }
}
/** Lays the canvas and says where the plate rests in this place. */
function spot(): typeof home | null {
  if (!host) return null
  if (place === 'page') {
    const page = host.closest<HTMLElement>('.scroller')
    if (!page) return null
    let top = 0, left = 0
    for (let el: HTMLElement | null = host; el && el !== page; el = el.offsetParent as HTMLElement | null) { top += el.offsetTop; left += el.offsetLeft }
    const R = (host.clientHeight - 18) / 2, y = top + R + 5
    layBox(-top, -left, page.clientWidth, Math.ceil(Math.max(innerHeight, y + R * 1.4)))
    off = { x: left, y: top }
    return { x: page.clientWidth / 2, y, R }
  }
  layBox(0, 0, host.clientWidth, host.clientHeight)
  off = { x: 0, y: 0 }
  if (place === 'over') return homeSpot()
  if (low) {
    const R = Math.min(host.clientWidth, 440) * 0.6
    return { x: host.clientWidth / 2, y: (host.querySelector<HTMLElement>('.ap-edge')?.offsetTop ?? host.clientHeight - 114) + R, R }
  }
  // From the bottom: its edge, the foods under it, then the button. (--edge in add.css is the same for the plain plate.)
  const R = Math.min(host.clientWidth, 440) * 0.6, go = document.querySelector<HTMLElement>('.ap-go')
  return { x: host.clientWidth / 2, y: (go?.offsetTop ?? host.clientHeight - 88) - 110 + R, R }
}
let resettling = false
/** Something on the page changed size: the plate glides to its new place (smaller, to make room for the keyboard). */
export function settle() {
  const to = spot()
  if (!to) return
  const first = !home.R
  home = to
  if (!moving) {
    if (first || Math.hypot(S.R - to.R, S.y - to.y) <= 1) Object.assign(S, to)
    else if (!resettling) {
      resettling = true
      afterDrawn(() => {
        resettling = false
        const at = moving ? null : spot()
        if (at) go(at, 280, out, settle)
      })
    }
  }
  render()
}

/** It comes up with the first food you pick, and goes back down when you take the last one off. */
export function lower(on: boolean) {
  if (!host || !gl || finishing || place !== 'tray' || low === on) return
  low = on
  const to = spot()
  if (!to) return
  home = to
  if (pool) pool.style.opacity = on ? '0' : '0.4'
  const a = S.text
  play('text', on ? 200 : 300, (e) => { S.text = a + ((on ? 0 : 1) - a) * e })
  if (on) go(to, 340)
  else go(to, 520, up)
}
/** Up from the bottom, a little too far, and back. */
const up = (x: number) => 1 + 2.1 * (x - 1) ** 3 + 1.1 * (x - 1) ** 2

/** Runs `f` once the page with the plate on it has been drawn: drawing it takes a moment, and a move that had already begun
 *  would skip its start. */
export const afterDrawn = (f: () => void) => { requestAnimationFrame(() => requestAnimationFrame(f)) }

/** From where it is to `to`. */
function go(to: { x: number; y: number; R: number }, ms: number, ease = out, done?: () => void) {
  const a = { x: S.x, y: S.y, R: S.R }
  moving = true
  play('move', ms, (e) => { S.x = a.x + (to.x - a.x) * e; S.y = a.y + (to.y - a.y) * e; S.R = a.R + (to.R - a.R) * e }, ease, () => { moving = false; done?.() })
}

/* ---------- motion ---------- */

const { play, stop, clear, kick } = motion(S, spring, render)
const sweep = (ms = 900) => play('sheen', ms, (e) => { S.sheen = -1.7 + 3.4 * e }, inOut, () => { S.sheen = -3 })
const edge = () => (pageWidth() / 2 + S.R * 1.1) / S.R
/** The numbers roll to the new ones. */
function count(to: Macros, ms: number) {
  const a = pick(now)
  play('count', ms, (e) => { for (const k of KEYS) now[k] = a[k] + (to[k] - a[k]) * e; draw() })
}
function fillTo(share: number, ms = 520) {
  const a = S.share
  if (Math.abs(a - share) > 0.0005) play('share', ms, (e) => { S.share = a + (share - a) * e }, inOut)
}

let due = 0
/** Shows new numbers on the plate in front of you, after `wait` ms (until the food that changes them has landed). */
export function show(f: Face, wait = 0) {
  window.clearTimeout(due)
  if (finishing) return
  if (wait > 0) { due = window.setTimeout(() => show(f), wait); return }
  const was = cur
  cur = f
  if (!host || !gl) return
  if (!was || was.kind !== f.kind) {
    now = pick(f.macros)
    stop('count')
    draw()
    play('text', 420, (e) => { S.text = e })
  } else if (KEYS.some((k) => was.macros[k] !== f.macros[k])) count(f.macros, 320)
  else if (f.names?.join() !== was.names?.join()) {
    newNames = (f.names ?? []).filter((t) => !was.names?.includes(t))
    ink = 0
    draw()
    play('ink', 520, (e) => { ink = clamp(e * 1.6 - 0.6); draw() }, (x) => x, () => { ink = 1 })
  } else draw()
  fillTo(f.share)
  kick()
}
/** The plate takes a hit: food lands on it, or the amount changes. */
export function thud(v: number) {
  if (finishing) return
  spring.tiltX[1] = -v
  kick()
}
let beat = 0
/** While the AI is working, light keeps crossing the plate. */
export function working(on: boolean) {
  window.clearInterval(beat)
  if (!on || reduced()) return
  const breath = () => { sweep(1300); haptic('think') }
  breath()
  beat = window.setInterval(breath, 1700)
}

export function press(x: number, y: number) {
  spring.tiltY[0] = x * 0.18
  spring.tiltX[0] = y * 0.18
  kick()
}
export function release() { spring.tiltX[0] = spring.tiltY[0] = 0; kick() }

/* ---------- on the page ---------- */

/** Puts the plate in a place. It carries on from its last one ("move"), or rolls or comes up fresh ("roll"). */
export function seat(el: HTMLElement, foods: HTMLElement, at: Place, face: Face, down = false): 'move' | 'roll' {
  if (!plateWorks()) return 'move'
  host = el
  carry = foods
  place = at
  low = down
  cur = face
  now = pick(face.macros)
  finishing = false
  seated = performance.now()
  const coming = low && arrive(el, play, stop)
  if (!coming) grounded()
  el.prepend(canvas)
  pool = document.querySelector<HTMLElement>('.stage-pool')
  if (pool) pool.style.opacity = at === 'page' ? '1' : low ? '0' : '0.4'
  Object.assign(S, { slide: 0, flip: 0, tiltX: 0, tiltY: 0, sheen: -3, text: 1 })
  for (const k of ['tiltX', 'tiltY', 'flip'] as const) spring[k][0] = spring[k][1] = 0
  front = 0
  // From a page without a plate it comes in turned over already.
  if (at === 'over') S.flip = spring.flip[0] = PI
  home = { x: 0, y: 0, R: 0 }
  moving = false
  const to = spot()
  if (!to) return 'move'
  home = to
  Object.assign(S, to)
  draw()
  watch.observe(at === 'page' ? el.closest('.addpage') ?? el : el)
  if (at === 'page') watch.observe(el)
  const from = last && performance.now() - last.at < 500 ? last : null
  before = last
  if (coming) {
    S.text = 0
    S.share = face.share
    render()
    return 'move'
  }
  if (low) play('text', 200, (e) => { S.text = from ? 1 - e : 0 })
  if (from) {
    const box = canvas.getBoundingClientRect()
    // A page opens at its top, but at this moment it may still be as far down as the one before it was.
    const down = (at === 'page' && el.closest('.scroller')?.scrollTop) || 0
    Object.assign(S, { x: from.x - box.left, y: from.y - box.top - down, R: from.R, share: from.share })
    moving = true
    render()
    afterDrawn(() => { if (host === el && !finishing) go(home, at === 'tray' ? 460 : 560, (x) => 1 - (1 - x) ** 3.4) })
    fillTo(face.share)
    // Its new words are painted in on the way, not swapped in one picture.
    if (!low) { S.text = 0; play('text', 300, (e) => { S.text = e }) }
    kick()
    return 'move'
  }
  S.share = face.share
  if (at === 'tray') {
    S.y = to.y + 210
    go(to, 520, up)
  } else {
    const a = edge(), felt = seats()
    play('roll', 560, (e) => { S.slide = a * (1 - e); felt(e) }, (x) => 1 - (1 - x) ** 3.2, () => sweep(800))
  }
  render()
  return 'roll'
}
export function unseat(el: HTMLElement) {
  if (host !== el) return
  window.clearTimeout(due)
  // Taken off the page the same moment it was put on (React's double check in development): nothing happened yet.
  if (performance.now() - seated < 30) last = before
  else if (finishing) last = null
  else {
    const box = canvas.getBoundingClientRect()
    last = { x: S.x + S.slide * S.R + box.left, y: S.y + box.top, R: S.R, share: S.share, at: performance.now() }
  }
  const plate = lately
  if (plate && !finishing) leaving(plate, (p, lean) => dinnerPlate({ ...plate, ...p, turn: mul(lean, plate.turn) }), place !== 'page')
  lately = null
  watch.disconnect()
  working(false)
  clear()
  canvas.remove()
  if (pool) pool.style.opacity = '0'
  host = carry = pool = null
  finishing = false
}
export const onPage = () => !!host

/** Where a point on the plate (in radii) is on the screen right now, and its size: where a picked food flies to. */
export function onScreen(x: number, y: number): { x: number; y: number; R: number } | null {
  if (!host || !home.R) return null
  const box = canvas.getBoundingClientRect()
  return { x: box.left + S.x + (S.slide + x) * S.R, y: box.top + S.y + y * S.R, R: S.R }
}

/* ---------- added ---------- */

let finishing = false
/** It is on its way off after Add, foods and all: the next one starts fresh. */
export const ending = () => finishing
/** Added: the plate goes to where Home keeps its own, turns over and counts down to what's left now. */
export function finish(was: Macros, left: Macros, fill: Face['fill'], share: number) {
  if (!host || !gl || finishing) return
  finishing = true
  window.clearTimeout(due)
  working(false)
  stop('count')
  const box = canvas.getBoundingClientRect(), to = homeSpot()
  release()
  if (place !== 'over') {
    S.slide = 0
    stop('roll')
    go({ x: to.x - box.left, y: to.y - box.top, R: to.R }, 560, inOut)
    if (reduced()) { S.flip = spring.flip[0] += PI } else spring.flip[0] += PI
  }
  S.text = 1
  now = pick(was)
  cur = { kind: 'left', macros: left, fill, share }
  draw()
  fillTo(share, 800)
  window.setTimeout(() => { if (finishing) { count(left, 560); sweep(900) } }, place === 'over' ? 420 : 300)
  kick()
}
/** Then it rolls off to the left, to Home. (With less motion it stays until the list is back.) */
export function leave() {
  if (!host || !gl || reduced()) return
  const b = -edge()
  play('roll', 210, (e) => { S.slide = b * e }, (x) => x * x * 0.5 + x * 0.5)
}
