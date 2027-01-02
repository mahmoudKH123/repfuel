import {
  PI, SMALL, UNIT, bigLine, canvas, clamp, disc, engrave, font, gl, inOut, lay, letters, motion, mul, pageWidth, paints, reach, rimText, sheet, turnX, turnY,
  turnZ, wipe, type Disc, type Sheet, type Spring,
} from './plateGL'
import { haptic, seats } from './haptic'
import { arrive, leaving, underway } from './travel'

/* Train's hero: Home's plate (ui/plateGL.ts) holding one lift. The weight is bent over the hub and the reps under it, the
   rim is cut into one piece per set that climbs in green to the reps that move you up, and the rest drains out of the green centre. A
   superset uses both sides: A on the front, B on the back. When a lift is ready for more weight two small plates roll in;
   the one you tap lands on the big one. */

export interface Side {
  big: string
  /** KG or LBS, right after the weight. */
  unit?: string
  caption: string
  /** What each piece of the rim says, one per set; empty = a plain rim. */
  labels: string[]
  done: number
  /** How far each piece has climbed to the break, 0 to 1. The set in hand shows the reps you have dialled. */
  fill?: number[]
  /** Round a plain rim. */
  top?: string
  bottom?: string
  /** The two marks beside the hub: − and + unless given. None at all when `quiet`. */
  marks?: [string, string]
  quiet?: boolean
}
export interface Lift {
  /** Another key is another lift: the plate rolls away and the new one rolls in. */
  key: string
  sides: Side[]
  /** The side facing you. */
  on: number
  /** How full the green centre is, 0 to 1. */
  core: number
  /** The marks beside the hub are painted: they work now. */
  lit: boolean
  /** You are picking a plate to add. */
  adding: boolean
}

/* ---------- lettering ---------- */

const faces: [Sheet, Sheet] = [sheet(), sheet()]
const small: [Sheet, Sheet] = [sheet(), sheet()]

function drawSide(i: 0 | 1, d: Side, lit: boolean) {
  engrave(faces[i], JSON.stringify([d, lit]), (x) => {
    bigLine(x, d.big, d.unit, 0.372 * UNIT, 0.3)
    const under = 0.55 * UNIT
    x.font = font(0.15 * UNIT, SMALL)
    letters(x, d.caption, 0.15 * UNIT, 0.034 * UNIT, 1, (o) => { x.rotate(-o / under); x.translate(0, under) })
    d.labels.forEach((t, k) => {
      const c = ((k + 0.5) / d.labels.length) * 360
      // The sets you've done and the one you're on are painted.
      rimText(x, { parts: [[t, k <= d.done ? 1 : 0]], deg: c - 90, top: c < 100 || c > 260 })
    })
    if (d.top) rimText(x, { parts: [[d.top, 1]], deg: -90, top: true })
    if (d.bottom) rimText(x, { parts: [[d.bottom, 1]], deg: 90 })
    if (d.quiet) return
    // The − and + moulded beside the hub: black rubber until you tap the plate to change the weight.
    const mx = 0.52 * UNIT
    x.globalCompositeOperation = 'lighten'
    if (d.marks) {
      x.font = font(0.13 * UNIT, SMALL)
      d.marks.forEach((t, k) => { for (const c of ['#f00', '#0f0']) { x.fillStyle = c; x.fillText(t, k ? mx : -mx, 0.045 * UNIT) } })
      return
    }
    const long = 0.075 * UNIT, thin = 0.019 * UNIT
    const bar = (w: number, h: number, cx: number) => {
      for (const c of lit ? ['#f00', '#0f0'] : ['#f00']) { x.fillStyle = c; x.beginPath(); x.roundRect(cx - w, -h, w * 2, h * 2, thin * 0.6); x.fill() }
    }
    bar(long, thin, -mx)
    bar(long, thin, mx)
    bar(thin, long, mx)
  })
}

/** A small plate to add: "+5" over the hub, its unit under it. */
const drawSmall = (i: 0 | 1, big: string, unit: string) => engrave(small[i], big + unit, (x) => {
  bigLine(x, big, undefined, 0.33 * UNIT, 0.36)
  x.font = font(0.22 * UNIT, SMALL)
  letters(x, unit, 0.22 * UNIT, 0.05 * UNIT, 1, (o) => { x.rotate(-o / (0.6 * UNIT)); x.translate(0, 0.6 * UNIT) })
})

/* ---------- state ---------- */

/** `text` is how far the lettering stands out: it sinks and rises again when the weight changes under a landing plate. */
const S = { slide: 0, flip: 0, tiltX: 0, tiltY: 0, sheen: -3, core: 0, text: 1, sets: new Array<number>(48).fill(0) }
const spring: Record<'tiltX' | 'tiltY' | 'flip', Spring> = { tiltX: [0, 0, 190, 17], tiltY: [0, 0, 190, 17], flip: [0, 0, 62, 11.5] }
/** The small plates: free on the page (`face` null), or stacked on the hub of the side that faced you when it landed. */
interface Small { i: 0 | 1; x: number; y: number; restX: number; R: number; scale: number; rot: number; tilt: number; face: number | null }
let smalls: Small[] = []
let sunk = false
let cur: Lift | null = null
let host: HTMLElement | null = null
let pool: HTMLElement | null = null
let onStep: ((d: 1 | -1) => void) | null = null
let home = { x: 0, y: 0, R: 0 }
const watch = new ResizeObserver(() => place())

function place() {
  // Tall enough for the small plates, which rest under the big one, and for the plate on its way up from Add food.
  const spot = lay(host, Math.max(770, Math.min(980, innerHeight + 60)))
  if (!spot) return
  home = spot
  render()
}

/** The plate as it was last drawn on the page. */
let lately: Disc | null = null
function render() {
  if (!host || !cur || !wipe()) return
  const x = home.x + S.slide * home.R
  const plate: Disc = lately = {
    x, y: home.y, R: home.R, turn: mul(mul(turnX(S.tiltX), turnY(S.tiltY + S.flip)), turnZ(-S.slide)), faces, reach: [reach(S.core), reach(S.core)],
    pieces: [cur.sides[0].labels.length, cur.sides[1]?.labels.length ?? 0], sets: S.sets, text: S.text, sheen: S.sheen,
  }
  const way = underway(plate, 1)
  if (way) {
    // On its way here from another page (ui/travel.ts).
    if (way.old) way.old(way.pose, way.lean)
    else disc({ ...plate, ...way.pose, turn: mul(way.lean, plate.turn) })
    if (pool) pool.style.opacity = way.glow.toFixed(3)
    return
  }
  disc(plate)
  for (const m of smalls) {
    const both = { faces: [small[m.i], small[m.i]] as [Sheet, Sheet], reach: [0.789, 0.789] as [number, number], text: 1 }
    if (m.face === null) disc({ ...both, x: m.x, y: m.y, R: m.R * m.scale, turn: mul(turnX(m.tilt), turnZ(m.rot)), sheen: -3 })
    // On the hub it leans, turns and rolls with the big plate.
    else if (Math.cos(S.tiltY + S.flip - m.face) > 0.04) {
      disc({ ...both, x, y: home.y, R: m.R * m.scale, turn: mul(mul(turnX(S.tiltX), turnY(S.tiltY + S.flip - m.face)), turnZ(-S.slide)), sheen: S.sheen })
    }
  }
  if (pool) pool.style.opacity = (1 - 0.55 * Math.min(1, Math.abs(S.slide) / 1.6)).toFixed(3)
}
const draw = () => cur?.sides.forEach((s, i) => drawSide(i as 0 | 1, s, cur!.lit))
paints({ render, redraw: () => { if (!host) return; draw(); render() } })

/* ---------- motion ---------- */

const { play, stop, clear, kick } = motion(S, spring, render)
const sweep = (ms = 900) => play('sheen', ms, (e) => { S.sheen = -1.7 + 3.4 * e }, inOut, () => { S.sheen = -3 })
const rise = () => { sunk = false; play('text', 460, (e) => { S.text = e }) }
/** The rim as the shader wants it: per piece, 12 a side, how far it has climbed and whether it is done. */
const rims = (l: Lift) => l.sides.flatMap((s) => Array.from({ length: 12 }, (_, k) => {
  const done = k < s.done ? 1 : 0
  return k < s.labels.length ? [s.fill?.[k] ?? done, done] : [0, 0]
}).flat()).concat(new Array<number>(24).fill(0)).slice(0, 48)

/* ---------- from lift to lift ---------- */

let next: Lift | null = null // the lift to show once this one has rolled off screen
let roll: 'out' | 'wait' | null = null, rollDir: 1 | -1 = 1
let rolling = false
let waiting = 0
let offered: (() => void) | null = null // small plates asked for while the big one was still rolling
const edge = () => (pageWidth() / 2 + home.R * 1.1) / home.R

/** Everything as it stands for this lift, with nothing left moving from the last one. */
function settle(l: Lift) {
  cur = l
  clear('roll', 'sheen', 'travel')
  S.flip = spring.flip[0] = l.on * PI
  spring.flip[1] = 0
  S.sets = rims(l)
  S.core = l.core
  S.text = 1
  sunk = false
  smalls = []
  draw()
}
function rollOut(dir: 1 | -1, then: () => void) {
  roll = 'out'
  rolling = true
  rollDir = dir
  const a = S.slide, to = -dir * edge()
  play('roll', 230, (e) => { S.slide = a + (to - a) * e }, (x) => x * x * 0.4 + x * 0.6, then)
}
function rollIn() {
  window.clearTimeout(waiting)
  if (next) settle(next)
  next = roll = null
  const from = rollDir * edge(), felt = seats()
  play('roll', 620, (e) => { S.slide = from * (1 - e); felt(e) }, (x) => 1 - (1 - x) ** 3.2, () => { sweep(800); landed() })
}
/** At rest in its place: small plates that were waiting for that can come. */
function landed() {
  rolling = false
  const come = offered
  offered = null
  come?.()
}

/** Shows a lift. Another one rolls in from the side `dir` says; changes to the same one play on the plate. */
export function showLift(l: Lift, dir: 1 | -1) {
  if (!gl) return
  if (!cur) { settle(l); render(); return }
  if (roll) {
    next = l
    if (roll === 'wait' && l.key !== cur.key) rollIn()
    return
  }
  if (l.key !== cur.key) { next = l; rollOut(dir, rollIn); return }
  const was = cur
  cur = l
  draw()
  if (sunk) rise()
  if (was.adding && !l.adding) dropSmalls()
  const from = [...S.sets], to = rims(l), old = rims(was)
  // A logged set climbs slower than the reps you dial.
  if (old.join() !== to.join()) play('sets', old.some((v, i) => i % 2 && v !== to[i]) ? 620 : 260, (e) => { S.sets = from.map((v, i) => v + (to[i] - v) * e) }, inOut)
  if (l.core !== was.core) {
    const c = S.core, run = (e: number) => { S.core = c + (l.core - c) * e }
    // Rest running: a straight, even drain. Anything else (rest starts, workout done) opens up quickly.
    if (l.core < c && c - l.core < 0.2) play('core', 1000, run, (x) => x)
    else play('core', 420, run)
  }
  if (l.on !== was.on) { spring.flip[0] += PI; haptic('turn') }
  kick()
}
/** The plate takes a hit: a set logged, weight going on or off. */
export function knock(v: number, light = false) {
  spring.tiltX[1] = -v
  if (light) sweep()
  kick()
}

/* ---------- moving up ---------- */

/** The two small plates roll in and come to rest on `spots`, the buttons you tap. */
export function offer(spots: HTMLElement[], labels: string[], unit: string) {
  if (rolling) { offered = () => { if (spots.every((s) => s.isConnected)) offer(spots, labels, unit) }; return }
  const page = host?.closest<HTMLElement>('.scroller')
  if (!gl || !page) return
  smalls = smalls.filter((m) => m.face !== null)
  spots.slice(0, 2).forEach((b, k) => {
    const i = k as 0 | 1, R = b.offsetWidth / 2
    let x = R, y = R
    for (let el: HTMLElement | null = b; el && el !== page; el = el.offsetParent as HTMLElement | null) { x += el.offsetLeft; y += el.offsetTop }
    const from = i ? pageWidth() + R * 1.4 : -R * 1.4
    const m: Small = { i, x: from, y, restX: x, R, scale: 1, rot: 0, tilt: 0, face: null }
    const felt = seats()
    drawSmall(i, labels[i], unit)
    smalls.push(m)
    window.setTimeout(() => {
      if (smalls.includes(m)) play(`small${i}`, 760, (e) => { m.x = from + (x - from) * e; m.rot = -(m.x - x) / R; felt(e) }, (v) => 1 - (1 - v) ** 3.4)
    }, i * 110)
  })
  kick()
}
/** A finger on a small plate. */
export function pinch(i: number, down: boolean) {
  const m = smalls.find((o) => o.i === i && o.face === null)
  if (!m) return
  const a = m.scale, b = down ? 0.93 : 1
  play(`pinch${i}`, 130, (e) => { m.scale = a + (b - a) * e })
}
/** This one: it flies up and lands on the big plate (`land`), the other rolls away. */
export function choose(i: number, land: () => void) {
  const m = smalls.find((o) => o.i === i && o.face === null), other = smalls.find((o) => o.i !== i && o.face === null)
  if (!m) { land(); return }
  smalls = [...smalls.filter((o) => o !== m), m]
  if (other) rollAway(other)
  stop(`pinch${i}`)
  const { x, y, R, rot } = m, onHub = home.R * 0.35
  play(`small${i}`, 600, (e) => {
    const up = Math.sin(PI * e)
    m.x = x + (home.x - x) * e
    m.y = y + (home.y - y) * e
    m.R = (R + (onHub - R) * e) * (1 + 0.3 * up)
    m.scale = 1
    m.tilt = -0.6 * up
    m.rot = rot * (1 - e)
    S.text = 1 - clamp((e - 0.7) / 0.3)
  }, (v) => (v < 0.5 ? 1.6 * v * v : 0.4 + 0.6 * ((v - 0.5) / 0.5) ** 1.5), () => {
    m.R = onHub
    m.face = S.flip
    sunk = true
    knock(5.2, true)
    land()
    // The new weight rises with the next showLift; never leave the plate blank if it doesn't come.
    window.setTimeout(() => { if (sunk) rise() }, 160)
  })
}
function rollAway(m: Small) {
  const a = m.x, to = m.i ? pageWidth() + m.R * 1.4 : -m.R * 1.4
  play(`small${m.i}`, 420, (e) => { m.x = a + (to - a) * e; m.rot = -(m.x - m.restX) / m.R }, (v) => v * v * 0.6 + v * 0.4, () => { smalls = smalls.filter((o) => o !== m) })
}
/** Undone while it is still on the hub: it comes off again. */
export function takeOff() {
  for (const m of smalls) if (m.face !== null) play(`off${m.i}`, 260, (e) => { m.scale = 1 - e }, inOut, () => { smalls = smalls.filter((o) => o !== m) })
}
/** Picked, or not now: free ones roll away, one on the hub sinks into the plate. */
function dropSmalls() {
  offered = null
  for (const m of smalls) {
    if (m.face === null) rollAway(m)
    else play(`small${m.i}`, 260, (e) => { m.scale = 1 - e }, inOut, () => { smalls = smalls.filter((o) => o !== m) })
  }
}

/* ---------- touch: press to tilt, tap to change the weight, drag to roll to another lift ---------- */

export function pressLift(x: number, y: number) {
  spring.tiltY[0] = x * 0.2
  spring.tiltX[0] = y * 0.2
  kick()
}
export function releaseLift() { spring.tiltX[0] = spring.tiltY[0] = 0; kick() }
export function dragLift(px: number) {
  if (roll || !gl) return
  stop('roll')
  spring.tiltX[0] = spring.tiltY[0] = 0
  S.slide = px / home.R
  kick()
}
/** Let go of a drag: far or fast enough goes to the next or previous lift, otherwise it rolls back. */
export function throwLift(px: number, speed: number, can: boolean) {
  const far = can && (Math.abs(px) > 90 || Math.abs(speed) > 0.45)
  if (!gl) { if (far) onStep?.(px < 0 ? 1 : -1); return }
  if (roll) return
  if (far) {
    const dir = px < 0 ? 1 : -1
    rollOut(dir, () => {
      roll = 'wait'
      onStep?.(dir)
      // The new lift comes with the next showLift; never leave the page without its plate if it doesn't.
      waiting = window.setTimeout(() => { if (roll === 'wait') rollIn() }, 600)
    })
    return
  }
  const a = S.slide
  play('roll', 420, (e) => { S.slide = a * (1 - e) }, undefined, landed)
}

/* ---------- on the page ---------- */

export function attachLift(el: HTMLElement, step: (d: 1 | -1) => void) {
  host = el
  onStep = step
  if (!gl) return
  pool = document.querySelector<HTMLElement>('.stage-pool')
  el.prepend(canvas)
  // Small plates wait until it has landed.
  if (arrive(el, play, stop, landed)) rolling = true
  watch.observe(el.closest('.td') ?? el)
  place()
}
export function detachLift() {
  const plate = lately
  if (host && plate) leaving(plate, (p, lean) => disc({ ...plate, ...p, turn: mul(lean, plate.turn) }))
  lately = null
  watch.disconnect()
  window.clearTimeout(waiting)
  clear()
  Object.assign(S, { slide: 0, tiltX: 0, tiltY: 0, sheen: -3, text: 1 })
  for (const k of ['tiltX', 'tiltY'] as const) spring[k][0] = spring[k][1] = 0
  roll = next = cur = offered = null
  rolling = sunk = false
  smalls = []
  if (gl) canvas.remove()
  host = pool = onStep = null
}
