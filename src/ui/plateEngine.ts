import type { Macros } from '../db/types'
import { introRunning } from './introGate'
import {
  BIG, CORE, PI, SMALL, UNIT, canvas, clamp, disc, engrave, font, gl, inOut, lay, lengthOf, letters, motion, mul, out, pageWidth, paints, reach, rgb, rimText,
  sheet, turnX, turnY, turnZ, wipe, type Part, type RGB, type Rim, type Sheet, type Spring,
} from './plateGL'
import { slosh } from './waterChannel'

/* Today's hero: a black rubber plate with a green centre, drawn in WebGL (ui/plateGL.ts). The front is the day's
   food (calories left bent over the steel hub, the macros round the rim, the green growing with what you've eaten), the
   back is the workout. It is one object for the whole app: the canvas, its shader and the last numbers shown are kept
   while other tabs are open, so coming back is instant and the numbers carry on from where they were.
   The launch intro (ui/Intro.tsx) hands it the logo's dumbbell, which turns end-on and becomes the plate. */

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

/** One side: the big word or number bent over the hub, the caption bent under it, and the rim. */
function drawSide(i: 0 | 1, key: string, big: string, caption: string, rim: Rim[]) {
  engrave(sides[i], key, (x) => {
    // Capitals .3 of the radius tall, whatever the font's own metrics; a long word shrinks to stay over the hub.
    const over = 0.372 * UNIT, under = 0.55 * UNIT
    x.font = font(100, BIG)
    let size = (30 * UNIT) / x.measureText('0').actualBoundingBoxAscent
    x.font = font(size, BIG)
    size *= Math.min(1, (1.35 * UNIT) / lengthOf(x, big, 0.012 * UNIT))
    x.font = font(size, BIG)
    letters(x, big, size, 0.012 * UNIT, 1, (o) => { x.rotate(o / (over + 0.05 * UNIT)); x.translate(0, -over) })
    x.font = font(0.15 * UNIT, SMALL)
    letters(x, caption, 0.15 * UNIT, 0.034 * UNIT, 1, (o) => { x.rotate(-o / under); x.translate(0, under) })
    rim.forEach((r) => rimText(x, r))
  })
}

function drawFront() {
  const left = goal.kcal - now.kcal
  const macro = (key: 'protein' | 'carbs' | 'fat'): Part[] => {
    const g = Math.round(goal[key] - now[key])
    return [[key.toUpperCase(), goal[key] ? clamp(now[key] / goal[key]) : 0], [`${Math.abs(g)} G${g < 0 ? ' OVER' : ''}`, 1]]
  }
  const rim: Rim[] = [{ parts: macro('protein'), deg: -90, top: true }, { parts: macro('carbs'), deg: 40 }, { parts: macro('fat'), deg: 140 }]
  const big = num(Math.abs(left)), caption = Math.round(left) < 0 ? 'KCAL OVER' : 'KCAL LEFT'
  const key = `${big}${caption}${rim.map((r) => r.parts.map(([t, p]) => t + Math.round(p * 200)))}`
  drawSide(0, key, big, caption, rim)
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
  slide: 0, flip: 0, tiltX: 0, tiltY: 0, R: 0, x: 0, y: 0,
  thick: 0.1, dumbbell: 0, sleeve: 0, alloy: 0, text: 1, camera: 7, shade: 1, sheen: -3, reach: null as number | null, lit: 1,
}
const spring: Record<'tiltX' | 'tiltY' | 'flip', Spring> = {
  tiltX: [0, 0, 190, 17], tiltY: [0, 0, 190, 17], flip: [0, 0, 62, 11.5],
}
interface Shown { date: string; data: PlateData }
let cur: Shown | null = null
/** What the plate shows right now; counts towards the day's numbers. */
let now = zero(), goal = zero()
/** hold: the intro has the screen. turn: its dumbbell is becoming the plate. */
let mode: 'live' | 'hold' | 'turn' = 'live'
let fresh = false
let host: HTMLElement | null = null
let pool: HTMLElement | null = null
let onDay: ((dir: 1 | -1) => void) | null = null
let home = { x: 0, y: 0, R: 0 }
const watch = new ResizeObserver(() => place())

/** The plate at rest in its own space on the page. */
function place() {
  const spot = lay(host, Math.max(640, innerHeight * 0.7), mode === 'hold' ? 0 : 1)
  if (!spot) return
  home = spot
  if (mode === 'live') { S.R = home.R; S.x = home.x; S.y = home.y }
  render()
}

function render() {
  if (!host || !cur || mode === 'hold' || !wipe()) return
  const over = goal.kcal ? now.kcal / goal.kcal - 1 : 0
  disc({
    x: S.x + S.slide * S.R, y: S.y, R: S.R, turn: mul(mul(turnX(S.tiltX), turnY(S.tiltY + S.flip)), turnZ(-S.slide)),
    faces: sides, reach: [S.reach ?? reach(goal.kcal ? now.kcal / goal.kcal : 0), reach(cur.data.back.done)], core: over > 0 ? heat(over) : CORE,
    thick: S.thick, text: S.text, dumbbell: S.dumbbell, sleeve: S.sleeve, alloy: S.alloy, sheen: S.sheen, camera: S.camera, shade: S.shade, whole: mode !== 'live',
  })
  // The light on the page follows the plate: it dims as it rolls away.
  if (pool) pool.style.opacity = (S.lit * (1 - 0.55 * Math.min(1, Math.abs(S.slide) / 1.6))).toFixed(3)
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
    drawFront()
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
  const from = -S.slide
  play('roll', 620, (e) => { S.slide = from * (1 - e) }, (x) => 1 - (1 - x) ** 3.2, () => sweep(800))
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
    if (mode !== 'live') { now = zero(); goal = pick(data.target); warmUp(); return }
    drawBack()
    drawFront()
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
  if (mode !== 'live') return // the intro counts up to the newest numbers when it lands
  if (same(was.eaten, data.eaten) && same(was.target, data.target)) { render(); return }
  if (data.eaten.kcal > was.eaten.kcal) land()
  else if (was.target.kcal !== data.target.kcal) { spring.tiltY[1] = -2.2; slosh(1.4) } // training / rest switched
  count()
  kick()
}
/** Food went in: the plate takes the weight. */
function land() {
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
export function flipPlate() { spring.flip[0] += PI; slosh(0.6); kick() }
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
  if (pool) pool.style.opacity = mode === 'hold' ? '0' : '1'
  el.prepend(canvas)
  watch.observe(el.closest('.td') ?? el)
  place()
}
export function detachPlate() {
  watch.disconnect()
  window.clearTimeout(waiting)
  clear()
  next = roll = null
  rest()
  canvas?.remove()
  host = pool = onDay = null
}
/** Everything as it stands on the page: facing front, in its own space, fully lit. */
function rest() {
  Object.assign(S, { slide: 0, tiltX: 0, tiltY: 0, R: home.R, x: home.x, y: home.y, thick: 0.1, dumbbell: 0, sleeve: 0, alloy: 0, text: 1, camera: 7, shade: 1, sheen: -3, reach: null, lit: 1 })
  for (const k of ['tiltX', 'tiltY'] as const) spring[k][0] = spring[k][1] = 0
  flat()
}

/* ---------- the launch intro (ui/Intro.tsx) ---------- */

/** Draws one tiny frame with everything on while the screen is still dark, so the phone compiles the shader now and not
 *  in the middle of the turn. */
function warmUp() {
  mode = 'turn'
  Object.assign(S, { R: 1, x: 0, y: 0, dumbbell: 1, sleeve: 1, alloy: 1 })
  drawBack()
  drawFront()
  render()
  mode = 'hold'
}
/** Today is on the page and the plate is drawn and waiting. */
export const plateReady = (): boolean => mode === 'hold' && !!host && !!cur && home.R > 0

/** The logo's dumbbell, at (`cx`, `cy`) on screen with `unit` px per logo unit, turns end-on, grows and settles as the
 *  day's plate; then the numbers count up. Starts on the exact frame the drawn dumbbell leaves. */
export function turnToPlate(cx: number, cy: number, unit: number) {
  if (mode !== 'hold') return
  mode = 'turn'
  const box = canvas.getBoundingClientRect()
  canvas.style.opacity = '1'
  const r0 = 100 * unit, x0 = cx - box.left, y0 = cy - box.top
  const aside = (568 - 320) * unit // the big right-hand plate's distance from the bar's middle
  play('turn', 880, (x) => {
    const turn = inOut(clamp(x / 0.74)), grow = inOut(clamp((x - 0.06) / 0.94))
    S.R = r0 * (home.R / r0) ** grow
    S.flip = spring.flip[0] = (PI / 2) * (1 - turn)
    S.x = x0 + (home.x - x0) * grow + aside * (1 - grow) * (1 - turn * 0.6)
    S.y = y0 + (home.y - y0) * grow
    S.dumbbell = x < 1 ? 1 : 0
    S.thick = 0.28 - 0.18 * clamp((x - 0.3) / 0.7)
    S.sleeve = 1 - inOut(clamp((x - 0.5) / 0.5))
    S.alloy = 1 - clamp((x - 0.18) / 0.42)
    S.camera = 7 + 33 * (1 - grow) ** 3
    S.text = 0
    S.shade = clamp((x - 0.55) / 0.45)
    S.lit = grow
    S.reach = 0.66
  }, (x) => x, () => {
    rest()
    mode = 'live'
    if (!cur) return
    now = zero()
    goal = pick(cur.data.target)
    S.text = 0
    S.reach = 0.66
    play('settle', 1050, (e) => {
      S.text = clamp(e / 0.5)
      S.reach = cur && cur.data.target.kcal ? 0.66 + (reach(cur.data.eaten.kcal / cur.data.target.kcal) - 0.66) * e : 0.66
    }, out, () => { S.reach = null; S.text = 1 })
    count(1050)
    spring.tiltX[1] = -1.6
    sweep(1150)
  })
}
/** The intro was skipped or cut short: the plate is simply there. */
export function settlePlate() {
  if (mode === 'live' || !gl) return
  mode = 'live'
  stop('turn')
  rest()
  place()
  drawBack()
  count()
}
