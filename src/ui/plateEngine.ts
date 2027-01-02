import type { Macros } from '../db/types'
import { DROP, LAND, SLAM, START, SWING, film, metronome, type Shot } from './introFilm'
import { haptic, seats, type Feel } from './haptic'
import { introRunning } from './introGate'
import {
  BIG, CORE, PI, SMALL, UNIT, canvas, clamp, disc, engrave, filmPlate, engraveFast, filmReady, font, gl, inOut, lay, learnLetters, lengthOf, letters, motion, mul, pageWidth, paints, reach, rgb,
  rimText, sheet, show, smoke, trySmoke, turnX, turnY, turnZ, wipe, type Disc, type Part, type RGB, type Pen, type Rim, type Sheet, type Spring,
} from './plateGL'
import { arrive, leaving, underway } from './travel'
import { slosh } from './waterChannel'

/* Today's hero: a black rubber plate with a green centre, drawn in WebGL (ui/plateGL.ts). The front is the day's
   food (calories left bent over the steel hub, the macros round the rim, the green growing with what you've eaten), the
   back is the workout. It is one object for the whole app: the canvas, its shader and the last numbers shown are kept
   while other tabs are open, so coming back is instant and the numbers carry on from where they were.
   The launch film (ui/introFilm.ts) is played here too: it ends with this plate landing in its place. */

export interface PlateData {
  rest: boolean
  eaten: Macros
  target: Macros
  back: {
    word: string
    caption: string
    /** Round the rim: what's next, and its weight and sets. */
    top: string
    bottom: string
    /** Share of the lifts done, 0 to 1. */
    done: number
  }
}

const num = (n: number) => Math.round(n).toLocaleString('en-US')
const KEYS = ['kcal', 'protein', 'carbs', 'fat'] as const
const zero = (): Macros => ({ kcal: 0, protein: 0, carbs: 0, fat: 0 })
const pick = (m: Macros): Macros => ({ kcal: m.kcal, protein: m.protein, carbs: m.carbs, fat: m.fat })

// Past the target the green heats up, on the app's own scale (ui/heat.ts): amber, orange at +15%, red at +30%.
const HEAT = [rgb('#a8740f'), rgb('#b0541a'), rgb('#a53128')]
function heat(over: number): RGB {
  const i = over < 0.15 ? 0 : 1, k = clamp((over - i * 0.15) / 0.15)
  return HEAT[i].map((v, j) => v + (HEAT[i + 1][j] - v) * k) as RGB
}

/* ---------- lettering ---------- */

const sides: [Sheet, Sheet] = [sheet(), sheet()]

/** Capitals .3 of the radius tall, whatever the font's own metrics. The pen's font is BIG at 100 px. */
const tall = (x: Pen) => (30 * UNIT) / x.measureText('0').actualBoundingBoxAscent
/** The letters the day's numbers are made of, ready before they first run. */
function learnNumbers() {
  const x = document.createElement('canvas').getContext('2d')!
  x.font = font(100, BIG)
  learnLetters(sides[0], [[font(tall(x), BIG), '0123456789,'], [font(0.15 * UNIT, SMALL), 'KCALEFTOVR'], [font(0.125 * UNIT, SMALL), '0123456789PROTEINCABSFGV']])
}
/** One side: the big word or number bent over the hub, the caption bent under it, and the rim. */
function drawSide(i: 0 | 1, key: string, big: string, caption: string, rim: Rim[], running = false) {
  (running ? engraveFast : engrave)(sides[i], key, (x) => {
    // A long word shrinks to stay over the hub.
    const over = 0.372 * UNIT, under = 0.55 * UNIT
    x.font = font(100, BIG)
    let size = tall(x)
    x.font = font(size, BIG)
    size *= Math.min(1, (1.35 * UNIT) / lengthOf(x, big, 0.012 * UNIT))
    x.font = font(size, BIG)
    letters(x, big, size, 0.012 * UNIT, 1, (o) => { x.rotate(o / (over + 0.05 * UNIT)); x.translate(0, -over) })
    x.font = font(0.15 * UNIT, SMALL)
    letters(x, caption, 0.15 * UNIT, 0.034 * UNIT, 1, (o) => { x.rotate(-o / under); x.translate(0, under) })
    rim.forEach((r) => rimText(x, r))
  })
}

function drawFront(running = false) {
  const left = goal.kcal - now.kcal
  const macro = (key: 'protein' | 'carbs' | 'fat'): Part[] => {
    const g = Math.round(goal[key] - now[key])
    return [[key.toUpperCase(), goal[key] ? clamp(now[key] / goal[key]) : 0], [`${Math.abs(g)} G${g < 0 ? ' OVER' : ''}`, 1]]
  }
  const rim: Rim[] = [{ parts: macro('protein'), deg: -90, top: true }, { parts: macro('carbs'), deg: 40 }, { parts: macro('fat'), deg: 140 }]
  const big = num(Math.abs(left)), caption = Math.round(left) < 0 ? 'KCAL OVER' : 'KCAL LEFT'
  const key = `${big}${caption}${rim.map((r) => r.parts.map(([t, p]) => t + Math.round(p * 200)))}`
  drawSide(0, key, big, caption, rim, running)
}
function drawBack() {
  if (!cur) return
  const b = cur.data.back
  const key = [b.word, b.caption, b.top, b.bottom].join('|')
  const rim: Rim[] = []
  if (b.top) rim.push({ parts: [[b.top, 1]], deg: -90, top: true })
  if (b.bottom) rim.push({ parts: [[b.bottom, 1]], deg: 90 })
  drawSide(1, key, b.word, b.caption, rim)
}

/* ---------- state ---------- */

/** Everything the shader needs, in plate radii and radians. `slide` is how far it has rolled sideways. */
const S = {
  slide: 0, flip: 0, tiltX: 0, tiltY: 0, R: 0, x: 0, y: 0, sheen: -3,
  // Just landed from the launch film: how high it still hops, and how dark the hole still is.
  hop: 0, bore: 0,
  // Seconds since it landed, while its smoke is in the air; 0 = none.
  dust: 0,
}
const spring: Record<'tiltX' | 'tiltY' | 'flip', Spring> = {
  tiltX: [0, 0, 190, 17], tiltY: [0, 0, 190, 17], flip: [0, 0, 62, 11.5],
}
interface Shown { date: string; data: PlateData }
let cur: Shown | null = null
/** What the plate shows right now; counts towards the day's numbers. */
let now = zero(), goal = zero()
/** hold: waiting, unseen, for the launch film. film: it plays. */
let mode: 'live' | 'hold' | 'film' = 'live'
let fresh = false
let host: HTMLElement | null = null
let pool: HTMLElement | null = null
let onDay: ((dir: 1 | -1) => void) | null = null
let home = { x: 0, y: 0, R: 0 }
const watch = new ResizeObserver(() => place())

/** The plate at rest in its own space on the page. */
function place() {
  // As tall as the screen, so the launch film has all of it and the canvas never changes size when it ends.
  const h = host?.closest('.scroller')?.clientHeight ?? 0
  const spot = lay(host, Math.max(640, h), mode === 'hold' ? 0 : 1)
  if (!spot) return
  home = spot
  if (mode === 'live') { S.R = home.R; S.x = home.x; S.y = home.y } else shot = film(pageWidth(), h, home)
  render()
}

/** The plate as it was last drawn on the page. */
let lately: Disc | null = null
function render() {
  if (!host || !cur || mode === 'hold') return
  const s = mode === 'film' ? shot(reel.t) : null
  // The film fills the whole screen and moves too fast to see every last point of it. Lighter from the very first frame: a phone
  // that first has to fall behind has already stuttered.
  // So is the chalk of the landing, which fills the page; the plate on top of it is sharp.
  if (!wipe(!!s || S.dust > 0)) return
  const share = goal.kcal ? now.kcal / goal.kcal : 0
  const side: Pick<Disc, 'faces' | 'reach' | 'core' | 'text'> = { faces: sides, reach: [reach(share), reach(cur.data.back.done)], core: share > 1 ? heat(share - 1) : CORE, text: 1 }
  if (s) {
    // The name stands on a full green core.
    if (s.dust) smoke(s.dust, false)
    filmPlate(s.name ? { ...s, ...side, reach: [reach(1), side.reach[1]], core: CORE } : { ...s, ...side })
    if (s.dust) smoke(s.dust, true)
    show()
    reel.room?.(s.dark, reel.t - START)
    return
  }
  const plate: Disc = { x: S.x + S.slide * S.R, y: S.y, R: S.R * (1 + 0.05 * S.hop), turn: mul(mul(turnX(S.tiltX), turnY(S.tiltY + S.flip)), turnZ(-S.slide)), sheen: S.sheen, ...side }
  lately = plate
  const way = underway(plate, 1)
  if (way) {
    // On its way here from another page (ui/travel.ts).
    if (way.old) way.old(way.pose, way.lean)
    else disc({ ...plate, ...way.pose, turn: mul(way.lean, plate.turn) })
    if (pool) pool.style.opacity = way.glow.toFixed(3)
    return
  }
  if (S.dust) smoke({ age: S.dust, x: S.x, y: S.y, R: S.R, turn: turnX(0), camera: 7, room: 0.9 }, false, true)
  show()
  if (!S.bore || !filmPlate({ ...plate, bore: S.bore, lift: 0.3 * S.hop })) disc(plate)
  // The light on the page follows the plate: it dims as it rolls away.
  if (pool) pool.style.opacity = (1 - 0.55 * Math.min(1, Math.abs(S.slide) / 1.6)).toFixed(3)
}
paints({ render, redraw: () => { drawFront(); drawBack(); render() } })

/* ---------- motion ---------- */

const { play, stop, clear, kick } = motion(S, spring, render)

/** A band of light crosses the plate once. */
const sweep = (ms = 950) => play('sheen', ms, (e) => { S.sheen = -1.7 + 3.4 * e }, inOut, () => { S.sheen = -3 })
/** The numbers roll from what's shown to the day's. */
function count(ms = 850) {
  const a = pick(now), g = pick(goal)
  play('count', ms, (e) => {
    if (!cur) return
    for (const k of KEYS) {
      now[k] = a[k] + (cur.data.eaten[k] - a[k]) * e
      goal[k] = g[k] + (cur.data.target[k] - g[k]) * e
    }
    drawFront(true)
  })
}
function flat() { S.flip = spring.flip[0] = spring.flip[1] = 0 }
/** Back to the front face, by the shorter way round. */
function faceFront() {
  const n = Math.round(spring.flip[0] / PI)
  if (n % 2) spring.flip[0] = (n + 1) * PI
}

/* ---------- days ---------- */

let next: Shown | null = null // the day to show once it has rolled off screen
let roll: 'out' | 'wait' | null = null
let waiting = 0
const edge = () => (pageWidth() / 2 + home.R * 1.1) / home.R

function rollOut(dir: 1 | -1, then: () => void) {
  roll = 'out'
  const a = S.slide, to = -dir * edge()
  play('roll', 230, (e) => { S.slide = a + (to - a) * e }, (x) => x * x * 0.4 + x * 0.6, then)
}
function rollIn() {
  window.clearTimeout(waiting)
  cur = next ?? cur
  next = roll = null
  if (!cur) return
  stop('count')
  flat()
  now = pick(cur.data.eaten)
  goal = pick(cur.data.target)
  drawFront()
  drawBack()
  slosh(2.4)
  const from = -S.slide, felt = seats()
  play('roll', 620, (e) => { S.slide = from * (1 - e); felt(e) }, (x) => 1 - (1 - x) ** 3.2, () => sweep(800))
}

const same = (a: Macros, b: Macros) => KEYS.every((k) => a[k] === b[k])

/** Shows a day. Another date rolls the plate off and the new day's in; new numbers on the same day count up or down. */
export function showPlate(date: string, data: PlateData) {
  if (!gl) return
  if (!cur || fresh) {
    // Just opened (or back on this tab): in place, the numbers carry on from the last ones shown.
    const grew = cur?.date === date && data.eaten.kcal > now.kcal + 0.5
    if (!cur) goal = pick(data.target)
    cur = { date, data }
    fresh = false
    if (mode !== 'live') { now = zero(); goal = pick(data.target) }
    drawBack()
    drawFront()
    if (mode !== 'live') return
    if (grew) land()
    count()
    return
  }
  if (roll) {
    next = { date, data }
    if (roll === 'wait' && date !== cur.date) rollIn()
    return
  }
  if (date !== cur.date) {
    // Another day, or midnight passed.
    next = { date, data }
    if (mode === 'live') rollOut(date > cur.date ? 1 : -1, rollIn)
    else { cur = next; next = null; drawBack() }
    return
  }
  const was = cur.data
  cur = { date, data }
  drawBack()
  if (mode === 'hold') { goal = pick(data.target); drawFront() }
  if (mode !== 'live') return // it counts up to the newest numbers when it lands
  if (same(was.eaten, data.eaten) && same(was.target, data.target)) { render(); return }
  if (data.eaten.kcal > was.eaten.kcal) land()
  else if (was.target.kcal !== data.target.kcal) { spring.tiltY[1] = -2.2; slosh(1.4) } // training / rest switched
  count()
  kick()
}
/** Food went in: the plate takes the weight. */
function land() {
  haptic('thud')
  faceFront()
  spring.tiltX[1] = -3.4
  slosh(1.1)
  sweep()
}

/* ---------- touch: press to tilt, tap to flip, drag to roll to another day ---------- */

export function pressPlate(x: number, y: number) {
  spring.tiltY[0] = x * 0.2
  spring.tiltX[0] = y * 0.2
  kick()
}
export function dragPlate(px: number) {
  if (roll || mode !== 'live') return
  stop('roll')
  spring.tiltX[0] = spring.tiltY[0] = 0
  S.slide = px / home.R
  kick()
}
export function releasePlate() { spring.tiltX[0] = spring.tiltY[0] = 0; kick() }
export function flipPlate() { haptic('turn'); spring.flip[0] += PI; slosh(0.6); kick() }
/** Let go of a drag: far or fast enough goes to the next or previous day, otherwise it rolls back. */
export function throwPlate(px: number, speed: number) {
  if (roll || mode !== 'live') return
  if (Math.abs(px) > 90 || Math.abs(speed) > 0.45) { rollDay(px < 0 ? 1 : -1); return }
  const a = S.slide
  play('roll', 420, (e) => { S.slide = a * (1 - e) })
}
export function rollDay(dir: 1 | -1) {
  if (roll || mode !== 'live') return
  rollOut(dir, () => {
    roll = 'wait'
    onDay?.(dir)
    // The new day's numbers come with the next showPlate; never leave the page without its plate if they don't.
    waiting = window.setTimeout(() => { if (roll === 'wait') rollIn() }, 800)
  })
}

/** The first time the app opens: Home's plate rolls off, and `then` the first question's rolls in (App.tsx). */
export function rollAway(then: () => void) {
  if (roll || mode !== 'live' || !host || !cur) then()
  else rollOut(1, then)
}

/* ---------- on the page ---------- */

export function attachPlate(el: HTMLElement, day: (dir: 1 | -1) => void) {
  if (!gl) return
  host = el
  onDay = day
  fresh = true
  mode = introRunning() ? 'hold' : 'live'
  pool = document.querySelector<HTMLElement>('.stage-pool')
  if (pool) pool.style.opacity = '1'
  el.prepend(canvas)
  arrive(el, play, stop)
  watch.observe(el.closest('.td') ?? el)
  place()
}
export function detachPlate() {
  const plate = lately
  if (host && plate && mode === 'live') leaving(plate, (p, lean) => disc({ ...plate, ...p, turn: mul(lean, plate.turn) }))
  lately = null
  watch.disconnect()
  window.clearTimeout(waiting)
  cancelAnimationFrame(reel.raf)
  clear()
  next = roll = null
  rest()
  canvas?.remove()
  host = pool = onDay = null
}
/** Everything as it stands on the page: facing front, in its own space. */
function rest() {
  Object.assign(S, { slide: 0, tiltX: 0, tiltY: 0, R: home.R, x: home.x, y: home.y, sheen: -3, hop: 0, bore: 0, dust: 0 })
  for (const k of ['tiltX', 'tiltY'] as const) spring[k][0] = spring[k][1] = 0
  flat()
}

/* ---------- the launch film (ui/introFilm.ts, started by ui/introGate.ts) ---------- */

let shot: (t: number) => Shot
/** Where it is (ms), and who to tell how dark the room is and that the plate has landed. */
const reel: { t: number; raf: number; room?: (dark: number, t: number) => void; land?: () => void } = { t: -Infinity, raf: 0 }

/** Today is on the page and its plate waits for the film. */
export const plateReady = (): boolean => mode === 'hold' && !!host && !!cur && home.R > 0

/** Draws the plate as it will lie on the page and then a few of the film's moments, the first one last, all unseen: the
 *  graphics card has met everything before it counts. `name` is the picture of the app's name. False when this phone can't play it. */
export function threadFilm(name: TexImageSource): boolean {
  if (!plateReady() || !filmReady(name)) return false
  mode = 'live'
  rest()
  render()
  learnNumbers()
  mode = 'film'
  const from = reel.t // a tap may already have cut it
  trySmoke(true)
  for (const t of [DROP, SLAM + 80, 300, START]) { reel.t = t; render() }
  trySmoke(false)
  reel.t = from
  return true
}
const FADE = 90
/** What you feel of it, and when: the strain, the plates touching twice, the hit. The landing is in touchDown. */
const FELT: [number, Feel][] = [[SWING + 20, 'wind'], [SLAM - 130, 'touch'], [SLAM - 66, 'clink'], [SLAM, 'slam']]
/** Plays it, moving from its very first frame. `room` is told how dark the page is and how long the film has run (ms). `beat`: how far apart the phone shows its pictures, ms. */
export function playFilm(room: (dark: number, t: number) => void, land: () => void, beat: number) {
  Object.assign(reel, { t: Math.max(reel.t, START), room, land })
  const go = metronome(beat)
  const step = (time: number) => {
    const was = reel.t
    reel.t += go(time)
    for (const [at, feel] of FELT) if (was < at && reel.t >= at) haptic(feel)
    if (reel.t >= LAND) { touchDown(); return }
    // It comes up softly out of the black.
    canvas.style.opacity = inOut(clamp((reel.t - START + 16) / FADE)).toFixed(3)
    render()
    reel.raf = requestAnimationFrame(step)
  }
  reel.raf = requestAnimationFrame(step)
}
/** A tap: straight to the end, where the plate drops. */
export function cutFilm() { reel.t = Math.max(reel.t, DROP) }

/** The plate hits the page: a hop, a rock, and the numbers run to today's. */
function touchDown() {
  canvas.style.opacity = '1'
  mode = 'live'
  rest()
  S.bore = 1
  play('hop', 230, (e) => { S.hop = Math.sin(PI * e) }, (x) => x)
  play('dust', 800, (e) => { S.dust = e < 1 ? 0.8 * e : 0 }, (x) => x)
  play('bore', 320, (e) => { S.bore = 1 - e }, inOut)
  spring.tiltX[1] = -4
  render()
  haptic('land')
  reel.land?.()
  slosh(2.4)
  count(1050)
  sweep(1150)
}
/** The film can't be played, or not to its end: the plate is simply there. */
export function settlePlate() {
  if (mode === 'live' || !gl) return
  cancelAnimationFrame(reel.raf)
  mode = 'live'
  rest()
  place()
  drawBack()
  count()
}
