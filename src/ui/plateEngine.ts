import type { Macros } from '../db/types'
import { introRunning } from './introGate'
import { FRAGMENT, VERTEX } from './plateShader'
import { slosh } from './waterChannel'

/* Today's hero: a black rubber plate with a green centre, drawn in WebGL (ui/plateShader.ts). The front is the day's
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

const PI = Math.PI
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const num = (n: number) => Math.round(n).toLocaleString('en-US')
const KEYS = ['kcal', 'protein', 'carbs', 'fat'] as const
const zero = (): Macros => ({ kcal: 0, protein: 0, carbs: 0, fat: 0 })
const pick = (m: Macros): Macros => ({ kcal: m.kcal, protein: m.protein, carbs: m.carbs, fat: m.fat })
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches
const isLight = () => document.documentElement.dataset.theme === 'light'

/* ---------- colours ---------- */

type RGB = [number, number, number]
const rgb = (hex: string): RGB => [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2) as RGB
const CORE = rgb('#1b8246')
const RUBBER = { dark: { body: rgb('#17191a'), dish: rgb('#1b1e1d') }, light: { body: rgb('#1a1c1c'), dish: rgb('#1e2120') } }
// Past the target the green heats up, on the app's own scale (ui/heat.ts): amber, orange at +15%, red at +30%.
const HEAT = [rgb('#a8740f'), rgb('#b0541a'), rgb('#a53128')]
function heat(over: number): RGB {
  const i = over < 0.15 ? 0 : 1, k = clamp((over - i * 0.15) / 0.15)
  return HEAT[i].map((v, j) => v + (HEAT[i + 1][j] - v) * k) as RGB
}

/* ---------- WebGL ---------- */

const TEX = 1280 // lettering texture, px
const UNIT = TEX / 2 / 1.02 // texture px per plate radius
let gl: WebGL2RenderingContext | null = null
let canvas: HTMLCanvasElement
let at: Record<string, WebGLUniformLocation | null> = {}
let sides: { tex: WebGLTexture; pen: CanvasRenderingContext2D }[] = []
let dead = false // this phone can't draw it: Today shows the flat Fuel Bar instead
let lost = false // iOS took the GPU away while the app was in the background

/** Compiles the shader and makes the two lettering textures. Runs once, and again if the GPU was lost. */
function build(g: WebGL2RenderingContext): boolean {
  const program = g.createProgram()
  for (const [type, source] of [[g.VERTEX_SHADER, VERTEX], [g.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const s = g.createShader(type)
    if (!s) return false
    g.shaderSource(s, source)
    g.compileShader(s)
    g.attachShader(program, s)
  }
  g.linkProgram(program)
  if (!g.getProgramParameter(program, g.LINK_STATUS)) return false
  g.useProgram(program)
  at = {}
  for (let i = 0; i < g.getProgramParameter(program, g.ACTIVE_UNIFORMS); i++) {
    const { name } = g.getActiveUniform(program, i)!
    at[name.replace('[0]', '')] = g.getUniformLocation(program, name)
  }
  sides = [0, 1].map((i) => {
    const tex = g.createTexture()
    g.activeTexture(g.TEXTURE0 + i)
    g.bindTexture(g.TEXTURE_2D, tex)
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR_MIPMAP_LINEAR)
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE)
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE)
    const pen = sides[i]?.pen ?? Object.assign(document.createElement('canvas'), { width: TEX, height: TEX }).getContext('2d')!
    return { tex, pen }
  })
  g.uniform1i(at.uA, 0)
  g.uniform1i(at.uB, 1)
  g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, true)
  g.clearColor(0, 0, 0, 0)
  frontKey = backKey = ''
  return true
}

/** Whether this phone can draw the plate (WebGL 2: iOS 15 and later). Sets it up on the first call. */
export function plateWorks(): boolean {
  if (gl || dead) return !dead
  canvas = document.createElement('canvas')
  canvas.className = 'pl-canvas'
  canvas.setAttribute('aria-hidden', 'true')
  const g = canvas.getContext('webgl2', { antialias: false, premultipliedAlpha: true })
  if (!g || !build(g)) { dead = true; return false }
  gl = g
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true })
  canvas.addEventListener('webglcontextrestored', () => { lost = !build(g); redraw() })
  document.addEventListener('visibilitychange', () => { if (!document.hidden) redraw() })
  // The rubber, the shadow and the page change together when the look switches.
  new MutationObserver(render).observe(document.documentElement, { attributeFilter: ['data-theme'] })
  return true
}

/* ---------- lettering ---------- */

const BIG = '"DIN Condensed", "Avenir Next Condensed", "Arial Narrow", sans-serif'
const SMALL = '"DIN Alternate", "Avenir Next", Arial, sans-serif'
const font = (size: number, family: string) => `700 ${size}px ${family}`
const lengthOf = (x: CanvasRenderingContext2D, text: string, gap: number) => [...text].reduce((t, c) => t + x.measureText(c).width + gap, 0) - gap

/** Writes `text` letter by letter where `place` puts them. Red = raised, green = painted; `painted` (0 to 1) is how
 *  much of the word is painted, from the left: a macro's name fills up as you eat it. */
function letters(x: CanvasRenderingContext2D, text: string, size: number, gap: number, painted: number, place: (o: number) => void) {
  const total = lengthOf(x, text, gap)
  let s = 0
  for (const c of text) {
    const w = x.measureText(c).width, p = clamp((total * painted - s) / w)
    x.save()
    place(s + w / 2 - total / 2)
    x.fillStyle = '#f00'
    x.fillText(c, 0, 0)
    if (p > 0) {
      if (p < 1) { x.beginPath(); x.rect(-w / 2 - 2, -size, w * p + 2, size * 2); x.clip() }
      x.fillStyle = '#0f0'
      x.fillText(c, 0, 0)
    }
    x.restore()
    s += w + gap
  }
}

type Part = [text: string, painted: number]
interface Rim { parts: Part[]; deg: number; top?: boolean }

/** Words round the rim, centred on `deg` (0 = right, 90 = bottom). Too long for its arc: the letters get smaller. */
function rimText(x: CanvasRenderingContext2D, { parts, deg, top = false }: Rim) {
  const r = (top ? 0.846 : 0.93) * UNIT
  let size = 0.125 * UNIT, gap = 0.018 * UNIT, space = 0.07 * UNIT
  const measure = () => { x.font = font(size, SMALL); return parts.map(([t]) => lengthOf(x, t, gap)) }
  let widths = measure()
  const whole = widths.reduce((a, b) => a + b, 0) + space * (parts.length - 1)
  const fit = Math.min(1, (r * (top ? 2.7 : 2)) / whole)
  if (fit < 1) { size *= fit; gap *= fit; space *= fit; widths = measure() }
  let s = -(whole * fit) / 2
  parts.forEach(([text, painted], i) => {
    const mid = s + widths[i] / 2
    letters(x, text, size, gap, painted, (o) => {
      const a = (mid + o) / r
      x.rotate((deg * PI) / 180 + (top ? a : -a) + (top ? PI / 2 : -PI / 2))
      x.translate(0, top ? -r : r)
    })
    s += widths[i] + space
  })
}

/** One side: the big word or number bent over the hub, the caption bent under it, and the rim. */
function drawSide(i: 0 | 1, big: string, caption: string, rim: Rim[]) {
  if (!gl) return
  const x = sides[i].pen
  x.globalCompositeOperation = 'source-over'
  x.setTransform(1, 0, 0, 1, 0, 0)
  x.fillStyle = '#000'
  x.fillRect(0, 0, TEX, TEX)
  x.globalCompositeOperation = 'lighter'
  x.setTransform(1, 0, 0, 1, TEX / 2, TEX / 2)
  x.textAlign = 'center'
  x.textBaseline = 'alphabetic'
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
  gl.activeTexture(gl.TEXTURE0 + i)
  gl.bindTexture(gl.TEXTURE_2D, sides[i].tex)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, x.canvas)
  gl.generateMipmap(gl.TEXTURE_2D)
}

let frontKey = '', backKey = ''
function drawFront() {
  const left = goal.kcal - now.kcal
  const macro = (key: 'protein' | 'carbs' | 'fat'): Part[] => {
    const g = Math.round(goal[key] - now[key])
    return [[key.toUpperCase(), goal[key] ? clamp(now[key] / goal[key]) : 0], [`${Math.abs(g)} G${g < 0 ? ' OVER' : ''}`, 1]]
  }
  const rim: Rim[] = [{ parts: macro('protein'), deg: -90, top: true }, { parts: macro('carbs'), deg: 40 }, { parts: macro('fat'), deg: 140 }]
  const big = num(Math.abs(left)), caption = Math.round(left) < 0 ? 'KCAL OVER' : 'KCAL LEFT'
  const key = `${big}${caption}${rim.map((r) => r.parts.map(([t, p]) => t + Math.round(p * 200)))}`
  if (key === frontKey) return
  frontKey = key
  drawSide(0, big, caption, rim)
}
function drawBack() {
  if (!cur) return
  const b = cur.data.back
  const key = [b.word, b.caption, b.top, b.bottom].join('|')
  if (key === backKey) return
  backKey = key
  const rim: Rim[] = []
  if (b.top) rim.push({ parts: [[b.top, 1]], deg: -90, top: true })
  if (b.bottom) rim.push({ parts: [[b.bottom, 1]], deg: 90 })
  drawSide(1, b.word, b.caption, rim)
}

/** How far from the hub the green reaches for a share: by area, so half eaten looks half full. */
const reach = (share: number) => (share <= 0 ? 0.2 : Math.sqrt(0.215 ** 2 + clamp(share) * (0.789 ** 2 - 0.215 ** 2)))

/* ---------- state ---------- */

/** Everything the shader needs, in plate radii and radians. `slide` is how far it has rolled sideways. */
const S = {
  slide: 0, flip: 0, tiltX: 0, tiltY: 0, R: 0, x: 0, y: 0,
  thick: 0.1, dumbbell: 0, sleeve: 0, alloy: 0, text: 1, camera: 7, shade: 1, sheen: -3, reach: null as number | null, lit: 1,
}
/** Springs: target, velocity, stiffness, damping. */
const spring: Record<'tiltX' | 'tiltY' | 'flip', [number, number, number, number]> = {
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
let W = 0, home = { x: 0, y: 0, R: 0 }
const watch = new ResizeObserver(() => place())

/** Lays the canvas over the top of the page (it moves with it), with the plate at rest in its own space. */
function place() {
  const page = host?.closest<HTMLElement>('.scroller')
  if (!host || !page) return
  let top = 0, left = 0
  for (let el: HTMLElement | null = host; el && el !== page; el = el.offsetParent as HTMLElement | null) { top += el.offsetTop; left += el.offsetLeft }
  W = page.clientWidth
  const R = Math.min(W / 2 - 20, 186) // as --hm-pr in today.css
  home = { x: W / 2, y: top + R + 5, R }
  const height = Math.ceil(Math.max(640, home.y + R * 1.6, innerHeight * 0.7)), d = Math.min(devicePixelRatio, 3)
  canvas.style.cssText = `top:${-top}px;left:${-left}px;width:${W}px;height:${height}px;opacity:${mode === 'hold' ? 0 : 1}`
  if (canvas.width !== Math.round(W * d) || canvas.height !== Math.round(height * d)) {
    canvas.width = Math.round(W * d)
    canvas.height = Math.round(height * d)
  }
  if (mode === 'live') { S.R = R; S.x = home.x; S.y = home.y }
  render()
}

type Mat = number[]
const mul = (a: Mat, b: Mat): Mat => {
  const r: Mat = []
  for (let c = 0; c < 3; c++) for (let i = 0; i < 3; i++) r[c * 3 + i] = a[i] * b[c * 3] + a[3 + i] * b[c * 3 + 1] + a[6 + i] * b[c * 3 + 2]
  return r
}
const turnX = (a: number): Mat => [1, 0, 0, 0, Math.cos(a), Math.sin(a), 0, -Math.sin(a), Math.cos(a)]
const turnY = (a: number): Mat => [Math.cos(a), 0, -Math.sin(a), 0, 1, 0, Math.sin(a), 0, Math.cos(a)]
const turnZ = (a: number): Mat => [Math.cos(a), Math.sin(a), 0, -Math.sin(a), Math.cos(a), 0, 0, 0, 1]

function render() {
  if (!gl || lost || !host || !cur || mode === 'hold') return
  const d = canvas.width / W, light = isLight(), rubber = light ? RUBBER.light : RUBBER.dark
  const px = (S.x + S.slide * S.R) * d, py = S.y * d
  gl.viewport(0, 0, canvas.width, canvas.height)
  gl.disable(gl.SCISSOR_TEST)
  gl.clear(gl.COLOR_BUFFER_BIT)
  if (mode === 'live') {
    // Only the square the plate and its shadow are in, not the whole canvas.
    const q = S.R * 1.6 * d
    gl.enable(gl.SCISSOR_TEST)
    gl.scissor(Math.floor(px - q), Math.floor(canvas.height - py - q), Math.ceil(q * 2), Math.ceil(q * 2))
  }
  const over = goal.kcal ? now.kcal / goal.kcal - 1 : 0
  gl.uniform2f(at.uRes, canvas.width, canvas.height)
  gl.uniform2f(at.uP, px, py)
  gl.uniform1f(at.uR, S.R * d)
  gl.uniform1f(at.uT, S.thick)
  gl.uniform1f(at.uTx, S.text)
  gl.uniform1f(at.uD, S.dumbbell)
  gl.uniform1f(at.uS, S.sleeve)
  gl.uniform1f(at.uAl, S.alloy)
  gl.uniform1f(at.uSh, S.sheen)
  gl.uniform1f(at.uCam, S.camera)
  gl.uniform1f(at.uShade, S.shade * (light ? 0.62 : 1))
  gl.uniform1fv(at.uF, [S.reach ?? reach(goal.kcal ? now.kcal / goal.kcal : 0), reach(cur.data.back.done)])
  gl.uniform3fv(at.uCore, [...(over > 0 ? heat(over) : CORE), ...CORE])
  gl.uniform3fv(at.uBody, rubber.body)
  gl.uniform3fv(at.uDish, rubber.dish)
  gl.uniformMatrix3fv(at.uM, false, mul(mul(turnX(S.tiltX), turnY(S.tiltY + S.flip)), turnZ(-S.slide)))
  gl.drawArrays(gl.TRIANGLES, 0, 3)
  // The light on the page follows the plate: it dims as it rolls away.
  if (pool) pool.style.opacity = (S.lit * (1 - 0.55 * Math.min(1, Math.abs(S.slide) / 1.6))).toFixed(3)
}
function redraw() { drawFront(); drawBack(); render() }

/* ---------- motion ---------- */

interface Move { tag: string; from: number; ms: number; ease: (x: number) => number; run: (v: number) => void; done?: () => void }
let moves: Move[] = []
let raf = 0, last = 0
const out = (x: number) => 1 - (1 - x) ** 3
const inOut = (x: number) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2)
const stop = (tag: string) => { moves = moves.filter((m) => m.tag !== tag) }

/** Plays one move; a new one with the same tag takes over from the old. */
function play(tag: string, ms: number, run: (v: number) => void, ease = out, done?: () => void) {
  stop(tag)
  if (reduced()) { run(1); done?.(); render(); return }
  moves.push({ tag, from: performance.now(), ms, ease, run, done })
  kick()
}
function kick() {
  if (raf) return
  last = performance.now()
  raf = requestAnimationFrame(loop)
}
function loop(t: number) {
  const dt = Math.min(0.032, Math.max(0, t - last) / 1000)
  last = t
  let busy = false
  for (const key of ['tiltX', 'tiltY', 'flip'] as const) {
    const s = spring[key]
    if (!reduced() && (Math.abs(s[0] - S[key]) > 0.0004 || Math.abs(s[1]) > 0.002)) {
      for (let i = 0; i < 4; i++) {
        s[1] += (((s[0] - S[key]) * s[2] - s[1] * s[3]) * dt) / 4
        S[key] += (s[1] * dt) / 4
      }
      busy = true
    } else { S[key] = s[0]; s[1] = 0 }
  }
  for (const m of [...moves]) {
    if (!moves.includes(m)) continue // another move replaced it in this same frame
    const x = clamp((t - m.from) / m.ms)
    m.run(m.ease(x))
    if (x >= 1) { moves = moves.filter((o) => o !== m); m.done?.() }
  }
  render()
  raf = busy || moves.length ? requestAnimationFrame(loop) : 0
}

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
const edge = () => (W / 2 + home.R * 1.1) / home.R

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
    // Picked on the Week tab, or midnight passed.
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
  moves = []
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
