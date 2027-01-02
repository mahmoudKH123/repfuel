import {
  PI, SMALL, UNIT, bigLine, canvas, clamp, dialPlate, dialWorks, engrave, font, gl, inOut, lay, letters, motion, mul, out, pageWidth, paints, reach, reduced, renderAll, rimArc,
  rimText, sheet, turnX, turnY, turnZ, wipe, type Pen, type Sheet, type Spring,
} from './plateGL'
import { haptic, seats } from './haptic'
import { arrive, carried, grounded, leaving, underway } from './travel'

/* Settings' plate, My day's and the weekly report's. On the list it stands half off the right edge, a big knob whose mark points at a row: it spins round and round and rests on one. Open a row and it
   rolls to its place on the page and is that page's tool: a scale, a clock, a week, portions, a lock. Moving between two
   sides of a page (or a page inside a page) turns it over. Its ring turns by itself (ui/dialShader.ts). */

export interface Dial {
  value: number
  /** One whole turn of the ring is worth this much. */
  per: number
  step: number
  /** A number is written on the ring every so much. */
  every: number
  min: number
  clock?: boolean
  /** Its numbers are times of day. */
  time?: boolean
  /** A green-to-cream mark on the ring: where you were. */
  mark?: number
}
export interface Look {
  /** Another key is another side: the plate turns over (or rolls, to and from the list). */
  key: string
  big?: string
  unit?: string
  caption?: string
  /** Round the rim. */
  top?: string
  bottom?: string
  pieces?: { label: string; sub?: string; on: number }[]
  dial?: Dial
  /** Portions: where each ends (0 to 1, clockwise from the top), what's written on the rim beside it, and the calorie mark. */
  wedge?: { cuts: [number, number, number]; names: [string, string][]; aim: number }
  /** Letters standing round the ring (the passcode). */
  chars?: string[]
  /** − and + beside the hub. */
  marks?: boolean
  /** How far the green reaches, 0 to 1. */
  core?: number
  /** A day on the ring (24 hours, turned by `dial`): stretches of it in green (tone 0 to 1), and small marks for the meals. */
  day?: { arcs: { from: number; to: number; tone: number; name?: string }[]; dots: { at: number; full: boolean }[] }
  /** Scores round the ring: each has an equal part of it, green up to its share (0 to 1). `on` = the one in the middle. */
  scores?: { name: string; value: string; share: number; on: boolean }[]
  /** The number of the question it belongs to. Another question is another plate: this one rolls off, the new one rolls in. */
  page?: number
  /** The list: the row it points at, of how many, and how tall a row is. */
  list?: { at: number; of: number; row: number; lead: number }
}

/* ---------- state ---------- */

type Key = 'flip' | 'tiltX' | 'tiltY' | 'turn' | 'spin0' | 'spin1' | 'core0' | 'core1' | 'c0' | 'c1' | 'c2' | 'c3' | 'c4' | 'c5'
const S = { slide: 0, at: 0, flip: 0, tiltX: 0, tiltY: 0, turn: 0, spin0: 0, spin1: 0, core0: 0, core1: 0, c0: 0, c1: 0, c2: 0, c3: 0, c4: 0, c5: 0, sheen: -3, text: 1 }
const soft = (): Spring => [0, 0, 260, 27]
const spring: Record<Key, Spring> = {
  flip: [0, 0, 74, 13], tiltX: [0, 0, 190, 17], tiltY: [0, 0, 190, 17], turn: [0, 0, 230, 23], spin0: soft(), spin1: soft(),
  core0: [0, 0, 60, 14], core1: [0, 0, 60, 14], c0: soft(), c1: soft(), c2: soft(), c3: soft(), c4: soft(), c5: soft(),
}
let faces: [Sheet, Sheet] = [sheet(), sheet()]
/** From My day to its report or back the last plate is still to be seen as it turns: the new page is written on its other side.
 *  (No sheets to spare: the texture units are all in use, ui/plateGL.ts.) */
const shown = new WeakMap<object, Sheet>()
/** The knob on the list keeps its own lettering: it never changes, so Settings opens without writing it again. */
const knobFace = sheet()
/** What each side shows now. */
let sides: [Look | null, Look | null] = [null, null]
let vis: 0 | 1 = 0
let cur: Look | null = null
let host: HTMLElement | null = null
let pool: HTMLElement | null = null
let marks: HTMLElement[] = []
let home = { x: 0, y: 0, R: 0 }
let waiting = false // the plate is rolling and hasn't changed its lettering yet
let passing: number | null = null // the question whose plate is rolling in
let ghost: { side: 0 | 1; slide: number } | null = null // the plate rolling off meanwhile
let entering = -1e9 // when the page asked for the next plate to roll in
let held = false // a finger is turning the ring: it follows the finger, not the number
const watch = new ResizeObserver(() => place())

/** The knob's mark rides on the rim, this far out in radii, and climbs this near its highest point for the first row. */
const MARK = 0.89, TOP = 0.97
/** The plate's radius, in row heights: so that its mark stands exactly level with every row, the first and the last too. */
export const SPAN = (of: number) => (of - 1) / 2 / (MARK * TOP)
/** The knob on the list: exactly half a plate, as tall as the list. Its middle stands on the screen's edge, level with the
 *  middle of the list, which starts `lead` px down. */
export const knob = (width: number, { row, of, lead }: NonNullable<Look['list']>) => ({ x: width, y: lead + (row * of) / 2, R: row * SPAN(of) })
const spot = () => {
  const l = cur?.list ?? lastList
  const top = home.y - home.R - 5
  if (!l) return { x: home.x * 3, y: home.y, R: home.R * 1.8 }
  const k = knob(pageWidth(), l)
  return { x: k.x, y: top + k.y, R: k.R }
}
let lastList: Look['list']
/** How far the knob has turned (clockwise) to point at a row. */
export const pointAt = ({ at, of }: { at: number; of: number }) => Math.asin((1 - (2 * at) / (of - 1)) * TOP)
/** The knob has two marks, opposite each other: as one leaves the list at the bottom the other comes in at the top, so it turns
 *  round and round and the first row follows the last. Every half turn points at the same row; this is the closest to where it is. */
const near = (turn: number, to = S.turn) => turn + PI * Math.round((to - turn) / PI)
/** The row a mark is level with. */
export const rowAt = (of: number) => clamp(Math.round(((1 - Math.sin(S.turn - PI * Math.round(S.turn / PI)) / TOP) * (of - 1)) / 2), 0, of - 1)

/* ---------- lettering ---------- */

const RING = 0.82 * UNIT
/** Letters on a circle, `deg` clockwise from the top; upside up below the middle when `flip`. */
function arc(x: Pen, text: string, size: number, r: number, deg: number, painted: number, flip = false) {
  x.font = font(size * UNIT, SMALL)
  letters(x, text, size * UNIT, size * 0.16 * UNIT, painted, (o) => {
    x.rotate((deg * PI) / 180 + ((flip ? -o : o) / r) + (flip ? PI : 0))
    x.translate(0, flip ? r : -r)
  })
}
function bar(x: Pen, deg: number, from: number, to: number, wide: number, painted = true) {
  x.save()
  x.rotate((deg * PI) / 180)
  x.fillStyle = painted ? '#ff0' : '#f00'
  x.beginPath()
  x.roundRect((-wide / 2) * UNIT, -to * UNIT, wide * UNIT, (to - from) * UNIT, wide * 0.3 * UNIT)
  x.fill()
  x.restore()
}
const clockText = (v: number) => `${Math.floor(v / 60)}:${String(v % 60).padStart(2, '0')}`
const tidy = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1))

const hourText = (v: number) => { const h = ((Math.round(v / 60) % 24) + 24) % 24; return String(h % 12 || 12) }
/** The 24 hours of a day round the ring, midnight at the top before it turns. */
function writeDay(x: Pen, day: NonNullable<Look['day']>) {
  const r = 0.885 * UNIT, turn = (t: number) => (t / 1440) * 2 * PI
  for (const a of day.arcs) {
    x.save()
    x.strokeStyle = `rgb(0,0,${Math.round(a.tone * 255)})`
    x.lineWidth = 0.128 * UNIT
    x.beginPath()
    x.arc(0, 0, r, turn(a.from) - PI / 2 + 0.008, turn(a.to) - PI / 2 - 0.008)
    x.stroke()
    x.restore()
    if (!a.name) continue
    // The name goes in the longest stretch without a meal on it.
    const cuts = [a.from - 12, ...day.dots.map((m) => m.at).filter((t) => t > a.from - 12 && t < a.to + 12).sort((p, q) => p - q), a.to + 12]
    const [from, to] = cuts.slice(1).map((t, i) => [cuts[i], t]).reduce((m, c) => (c[1] - c[0] > m[1] - m[0] ? c : m))
    const scale = Math.min(0.82, (turn(to - from) - 0.17) / rimArc(x, a.name, true))
    if (scale > 0.42) rimText(x, { parts: [[a.name, 1]], deg: ((from + to) / 2 / 1440) * 360 - 90, top: true, scale })
  }
  for (const m of day.dots) {
    x.save()
    x.rotate(turn(m.at))
    x.translate(0, -r)
    x.beginPath()
    x.arc(0, 0, (m.full ? 0.03 : 0.024) * UNIT, 0, 2 * PI)
    if (m.full) { x.fillStyle = '#ff0'; x.fill() } else { x.strokeStyle = '#ff0'; x.lineWidth = 0.013 * UNIT; x.stroke() }
    x.restore()
  }
  for (let h = 0; h < 24; h++) {
    if (h % 3) bar(x, h * 15, 0.7, 0.722, 0.009)
    else arc(x, `${h % 12 || 12}${h < 12 ? 'AM' : 'PM'}`, 0.058, 0.69 * UNIT, h * 15, 1)
  }
}

/** Scores on the ring, the first one starting at the top, with each number inside it. */
function writeScores(x: Pen, scores: NonNullable<Look['scores']>) {
  const gap = 0.014, len = (2 * PI) / scores.length - gap * 2
  // Filled, not stroked: after the thin mark, iOS drew the next part with the mark's own line.
  const ring = (r: number, from: number, to: number, wide: number, color: string) => {
    if (to - from < 0.002) return
    x.save()
    x.fillStyle = color
    x.beginPath()
    x.arc(0, 0, (r + wide / 2) * UNIT, from, to)
    x.arc(0, 0, (r - wide / 2) * UNIT, to, from, true)
    x.closePath()
    x.fill()
    x.restore()
  }
  scores.forEach((s, k) => {
    const from = (k / scores.length) * 2 * PI - PI / 2 + gap, mid = ((k + 0.5) / scores.length) * 360, up = mid < 100 || mid > 260
    ring(0.885, from, from + len, 0.128, 'rgb(0,0,51)')
    ring(0.885, from, from + len * clamp(s.share), 0.128, '#00f')
    rimText(x, { parts: [[s.name, 1]], deg: mid - 90, top: up, scale: Math.min(0.9, (len - 0.16) / rimArc(x, s.name, up)) })
    arc(x, s.value, 0.105, (up ? 0.665 : 0.735) * UNIT, mid, 1, !up)
    if (s.on) ring(0.765, from + 0.03, from + len - 0.03, 0.014, '#ff0')
  })
}

/** The name moulded round the knob in plain rubber. Its mark is not painted on: it stays level (`level`, below). */
const writeKnob = () => engrave(knobFace, 'knob', (x) => {
  for (const a of [-146, -34, 34, 146]) arc(x, 'REPFUEL', 0.1, (Math.abs(a) > 90 ? 0.914 : 0.843) * UNIT, a, 0, Math.abs(a) > 90)
})

function write(i: 0 | 1) {
  const s = sides[i]
  if (!s) return
  if (s.list) { writeKnob(); return }
  const d = s.dial, near = d ? Math.round(d.value / d.every) : 0
  const key = JSON.stringify([s.key, s.big, s.unit, s.caption, s.top, s.bottom, s.pieces?.map((p) => [p.label, p.sub]), s.scores, s.day, d && [s.day ? 0 : near, d.mark, d.per], s.wedge, s.chars, s.marks])
  engrave(faces[i], key, (x) => {
    const tight = s.day || s.scores || s.pieces?.some((p) => p.sub) // the days' names (or the hours, or the scores) stand round it
    if (s.big) bigLine(x, s.big, s.unit, 0.372 * UNIT, tight ? 0.24 : 0.3)
    if (s.caption) {
      const r = 0.55 * UNIT, size = 0.15 * UNIT * Math.min(1, 9 / s.caption.length)
      x.font = font(size, SMALL)
      letters(x, s.caption, size, size * 0.22, 1, (o) => { x.rotate(-o / r); x.translate(0, r) })
    }
    if (s.top) rimText(x, { parts: [[s.top, 1]], deg: -90, top: true })
    if (s.bottom) rimText(x, { parts: [[s.bottom, 1]], deg: 90 })
    s.pieces?.forEach((p, k, all) => {
      const c = ((k + 0.5) / all.length) * 360, up = c < 100 || c > 260
      const scale = Math.min(1, ((2 * PI) / all.length - 0.12) / rimArc(x, p.label, up))
      rimText(x, { parts: [[p.label, 1]], deg: c - 90, top: up, scale })
      if (p.sub) arc(x, p.sub, 0.078, (up ? 0.695 : 0.75) * UNIT, c, 1, !up)
    })
    if (s.scores) writeScores(x, s.scores)
    if (s.day) writeDay(x, s.day)
    else if (d) {
      for (let v = 0; v < d.per - d.step / 2; v += d.step) {
        const long = Math.abs(v / d.every - Math.round(v / d.every)) < 1e-6
        bar(x, (v / d.per) * 360, long ? 0.902 : 0.916, 0.945, long ? 0.013 : 0.008)
      }
      const n = Math.round(d.per / d.every)
      for (let k = near - Math.ceil(n / 2) + 1; k <= near + Math.floor(n / 2); k++) {
        const v = k * d.every
        if (v < d.min && !d.time) continue
        arc(x, d.time ? hourText(v) : d.clock ? clockText(v) : tidy(v), 0.085, RING, ((v / d.per) * 360) % 360, 1)
      }
      if (d.mark !== undefined && Math.abs(d.mark - d.value) < d.per / 2) bar(x, ((d.mark / d.per) * 360) % 360, 0.888, 0.95, 0.024)
    }
    if (s.wedge) {
      let from = 0
      s.wedge.cuts.forEach((c, k) => {
        const mid = ((from + c) / 2) * 360, room = (c - from) * 2 * PI - 0.08, up = mid < 100 || mid > 260
        from = c
        const [name, amount] = s.wedge!.names[k], full = rimArc(x, `${name} ${amount}`, up)
        const parts: [string, number][] = room / full > 0.62 ? [[name, 1], [amount, 1]] : [[amount, 1]]
        const scale = Math.min(0.92, room / rimArc(x, parts.map((p) => p[0]).join(' '), up))
        if (scale > 0.5) rimText(x, { parts, deg: mid - 90, top: up, scale })
      })
      bar(x, s.wedge.aim * 360, 0.8, 0.952, 0.034)
    }
    s.chars?.forEach((c, k, all) => {
      const step = Math.min(14, 330 / all.length)
      arc(x, c, 0.13, (c === '•' ? 0.83 : 0.835) * UNIT, (k - (all.length - 1) / 2) * step, 1)
    })
    if (s.marks) {
      const mx = 0.52 * UNIT, long = 0.07 * UNIT, thin = 0.018 * UNIT
      x.globalCompositeOperation = 'lighten'
      x.fillStyle = '#ff0'
      for (const [w, h, cx] of [[long, thin, -mx], [long, thin, mx], [thin, long, mx]]) { x.beginPath(); x.roundRect(cx - w, -h, w * 2, h * 2, thin * 0.6); x.fill() }
    }
  })
}

/* ---------- drawing ---------- */

function place() {
  const at = lay(host, Math.min(980, innerHeight + 60))
  if (!at) return
  home = at
  if (cur?.list && !held) S.turn = spring.turn[0] = near(pointAt(cur.list))
  render()
}
/** The plate as it was last drawn on the page. */
let lately: Parameters<typeof dialPlate>[0] | null = null
/** Something is painted on the ring in green (ui/dialShader.ts, uDay). */
const onRing = (s: Look | null) => (s?.day || s?.scores ? 1 : 0)
function render() {
  if (!host || !cur || !wipe()) return
  const e = S.at, k = spot(), of = (s: Look | null) => s?.pieces?.length ?? 0
  // `slide`: how far it has rolled along the floor, in radii. It turns by exactly as much.
  const plate = (slide: number, flip: number): Parameters<typeof dialPlate>[0] => ({
    x: k.x + (home.x - k.x) * e + slide * home.R, y: k.y + (home.y - k.y) * e, R: k.R + (home.R - k.R) * e,
    turn: mul(turnZ(-slide), mul(mul(turnX(S.tiltX), turnY(S.tiltY + flip)), turnZ(-S.turn))), faces: [sides[0]?.list ? knobFace : faces[0], sides[1]?.list ? knobFace : faces[1]], reach: [reach(S.core0), reach(S.core1)], sheen: S.sheen, text: S.text,
    spin: [S.spin0, S.spin1], pieces: [of(sides[0]), of(sides[1])], on: sides.flatMap((s) => Array.from({ length: 14 }, (_, i) => s?.pieces?.[i]?.on ?? 0)),
    wedge: [sides[0]?.wedge ? 1 : 0, sides[1]?.wedge ? 1 : 0], cuts: [S.c0, S.c1, S.c2, S.c3, S.c4, S.c5], day: [onRing(sides[0]), onRing(sides[1])],
  })
  const mine = lately = plate(S.slide, S.flip), way = underway(mine, 0.55 + 0.45 * e)
  if (way) {
    // On its way here from another page (ui/travel.ts). The knob's white lines only show once it lies flat.
    if (way.old) way.old(way.pose, way.lean)
    else dialPlate({ ...mine, ...way.pose, turn: mul(way.lean, mine.turn) })
    level(way.pose.x, way.pose.y, way.pose.R, clamp((way.e - 0.82) / 0.16))
    if (pool) pool.style.opacity = way.glow.toFixed(3)
    return
  }
  if (ghost) dialPlate(plate(ghost.slide, ghost.side * PI))
  dialPlate(mine)
  level(k.x + (home.x - k.x) * e, k.y + (home.y - k.y) * e, k.R + (home.R - k.R) * e)
  // The light on the page follows the plate: it dims as it rolls away.
  const away = Math.min(Math.abs(S.slide), Math.abs(ghost?.slide ?? 9))
  if (pool) pool.style.opacity = ((0.55 + 0.45 * e) * (1 - 0.5 * Math.min(1, away / 1.6))).toFixed(3)
}
paints({ render, redraw: () => { if (!host) return; write(0); write(1); render() } })
const { play, stop, clear, kick } = motion(S, spring, render)
const sweep = (ms = 900) => play('sheen', ms, (e) => { S.sheen = -1.7 + 3.4 * e }, inOut, () => { S.sheen = -3 })

/* ---------- showing something ---------- */

const ringAt = (d: Dial, value = d.value) => (-value / d.per) * 2 * PI
/** Puts a look on a side. `now`: its ring, green and portions are simply there; otherwise they move to it. */
function put(i: 0 | 1, l: Look, now: boolean) {
  sides[i] = l
  const aim = (k: Key, v: number) => { spring[k][0] = v; if (now) { S[k] = v; spring[k][1] = 0 } }
  if (l.dial) { if (!held || now) aim(`spin${i}`, ringAt(l.dial)) } else aim(`spin${i}`, now ? 0 : spring[`spin${i}`][0])
  aim(`core${i}`, l.core ?? 0)
  l.wedge?.cuts.forEach((c, k) => aim(`c${i * 3 + k}` as Key, Math.min(0.9985, c)))
  write(i)
}

/** Rolls between the list and a page: one movement, the lettering changes on the way. */
function roll(to: 0 | 1, l: Look) {
  const from = S.at, k = spot(), way = ((home.x - k.x) * (to - from)) / ((home.R + k.R) / 2), a = S.turn
  const rest = l.list ? pointAt(l.list) : 0, b = rest + Math.round((a + way - rest) / (2 * PI)) * 2 * PI
  waiting = true
  const swap = () => {
    if (!waiting) return
    waiting = false
    const l = cur!
    S.flip = spring.flip[0] = 0
    spring.flip[1] = 0
    vis = 0
    sides = [null, null]
    // The ring comes in turning and settles on its number.
    put(0, l, true)
    if (l.dial && !reduced()) S.spin0 += 0.9
    if (l.wedge && !reduced()) S.c0 = S.c1 = S.c2 = 0
    if (l.core) S.core0 = 0
  }
  spring.tiltX[0] = spring.tiltY[0] = 0
  const felt = seats()
  play('roll', to ? 640 : 560, (e) => {
    felt(e)
    S.at = from + (to - from) * e
    S.turn = spring.turn[0] = a + (b - a) * e
    spring.turn[1] = 0
    if (e > 0.5) swap()
    S.text = clamp(e < 0.5 ? 1 - e / 0.4 : (e - 0.55) / 0.4)
  }, (x) => 1 - (1 - x) ** 2.7, () => { swap(); S.at = to; S.text = 1; S.turn = spring.turn[0] = rest; if (to) sweep(800) })
}

/** Off the page, in radii from where it rests. Two plates this far apart just don't touch. */
const far = () => (pageWidth() / 2 + home.R * 1.12) / home.R
/** Starts slowly, runs, goes a touch too far and rocks back: a heavy plate coming to rest. */
const settle = (x: number) => { const u = x ** 1.35; return 1 + 1.8 * (u - 1) ** 3 + 0.8 * (u - 1) ** 2 }
/** A question is answered: its plate rolls off one side and the next one rolls in from the other. */
function pass(l: Look, dir: 1 | -1, alone = false) {
  const old = vis, k = `spin${vis ? 0 : 1}` as const, run = far()
  passing = l.page ?? 0
  held = false
  vis = vis ? 0 : 1
  S.flip = spring.flip[0] = vis * PI
  spring.flip[1] = spring.tiltX[0] = spring.tiltY[0] = 0
  put(vis, l, true)
  if (!reduced()) {
    if (l.core) S[`core${vis}`] = 0
    // A day on its ring goes round once before it stops; any other ring just comes in turning.
    if (l.day) { const to = spring[k][0]; play('ring', 1700, (e) => { S[k] = spring[k][0] = to + PI * 1.5 * (1 - e); spring[k][1] = 0 }) } else if (l.dial) S[k] += 1.6
  }
  const felt = seats()
  play('pass', 860, (e) => {
    felt(e)
    S.slide = dir * run * (1 - e)
    ghost = alone || e >= 1 ? null : { side: old, slide: -dir * run * e }
  }, settle, () => {
    ghost = null
    S.slide = 0
    const on = passing
    passing = null
    spring.tiltY[1] = -dir * 0.9
    // Answered faster than it rolls: straight on to the newest question.
    if (cur?.page !== undefined && cur.page !== on) pass(cur, cur.page > on! ? 1 : -1)
    else sweep(800)
  })
}
/** The last question is answered: its plate rolls off, then `then`. */
export function leave(then: () => void) {
  if (!gl || !host || passing !== null) { then(); return }
  const run = far()
  play('pass', 300, (e) => { S.slide = -run * e }, (x) => x * x * 0.4 + x * 0.6, then)
}
/** The next plate shown on a new page rolls in instead of being there. */
export const rollsIn = () => { entering = performance.now() }

export function show(l: Look) {
  if (l.list) lastList = l.list
  if (!gl) { cur = l; return }
  const was = cur
  cur = l
  if (!was || !host) {
    S.at = l.list ? 0 : 1; S.turn = spring.turn[0] = l.list ? pointAt(l.list) : 0; put(vis, l, true)
    const wait = performance.now() - entering
    if (wait < 1500 && !reduced() && host) {
      grounded()
      host.prepend(canvas)
      entering = Math.min(entering, performance.now() - 1400) // used up in a moment: the page may be set up twice at once
      pass(l, 1, true)
    }
    render()
    return
  }
  if (passing !== null) { if ((l.page ?? 0) === passing) put(vis, l, false); return }
  if (was.page !== undefined && l.page !== undefined && was.page !== l.page) { pass(l, l.page > was.page ? 1 : -1); return }
  if (!!was.list !== !!l.list) { catchKnob(); held = false; roll(l.list ? 0 : 1, l); return }
  if (waiting) return // it shows the newest look when the lettering changes
  if (l.list) { if (!held) spring.turn[0] = near(pointAt(l.list)); sides[vis] = l; kick(); return }
  if (was.key !== l.key) {
    held = false
    stop('ring')
    vis = vis ? 0 : 1
    put(vis, l, true)
    if (l.dial && !reduced()) S[`spin${vis}`] += 0.7
    spring.flip[0] += PI
    haptic('turn')
    kick()
    return
  }
  put(vis, l, false)
  kick()
}

/* ---------- touch ---------- */

/** Where a touch is on the plate: `a` in turns clockwise from the top, `r` in radii. On the list the knob's own middle. */
export function onPlate(clientX: number, clientY: number): { a: number; r: number } | null {
  if (!host) return null
  const b = host.getBoundingClientRect()
  let x: number, y: number, R: number
  if (cur?.list) {
    const page = host.closest('.scroller')!.getBoundingClientRect(), k = knob(page.width, cur.list)
    x = page.left + k.x; y = b.top + k.y; R = k.R
  } else { R = Math.min(document.documentElement.clientWidth / 2 - 20, 186); x = b.left + b.width / 2; y = b.top + R + 5 }
  const dx = clientX - x, dy = clientY - y
  return { a: (Math.atan2(dx, -dy) / (2 * PI) + 1) % 1, r: Math.hypot(dx, dy) / R }
}
/** The ring follows the finger to this (unrounded) value. */
export function hold(value: number) {
  const d = cur?.dial, k = `spin${vis}` as const
  held = true
  if (!d) return
  stop('ring')
  S[k] = spring[k][0] = ringAt(d, value)
  spring[k][1] = 0
  kick()
}
/** Where the knob was a moment ago, for how fast it is let go; and whether it is spinning on by itself. */
let trail: [time: number, turn: number][] = [], coasting = false
/** The fastest it spins (radians a second): almost four times round. */
const FASTEST = 22
/** The knob follows the finger, round and round. */
export function holdKnob(by: number) {
  if (!cur?.list) return
  held = true
  const now = performance.now()
  S.turn = spring.turn[0] = S.turn + by
  spring.turn[1] = 0
  trail = [...trail.filter(([t]) => now - t < 90), [now, S.turn]]
  kick()
}
/** A finger lands on the knob: it stops there. True when it was still spinning. */
export function catchKnob(): boolean {
  const was = coasting
  stop('coast')
  coasting = false
  trail = []
  return was
}
/** Let go of the knob: it spins on, the harder it was flicked the longer, and comes to rest level with a row.
 *  `pass` hears every row it goes by, `rest` the one it stays on, `still` the moment a spin looks finished: the last hair's
 *  breadth takes it another half second. */
export function spinKnob(pass: (row: number) => void, rest: (row: number) => void, still: () => void) {
  const l = cur?.list
  if (!l) return
  const now = performance.now(), a = S.turn, [t0, a0] = trail[0] ?? [now, a], last = trail.at(-1)?.[0] ?? 0
  // A finger that stood still before it let go doesn't throw it.
  const v = reduced() || now - last > 60 || now - t0 < 12 ? 0 : clamp(((a - a0) / (now - t0)) * 1000, -FASTEST, FASTEST)
  const time = 0.7 + Math.abs(v) * 0.12, aim = a + (v * time) / 3
  const rows = Array.from({ length: l.of }, (_, at) => near(pointAt({ at, of: l.of }), aim))
  const to = rows.reduce((best, r, i) => (Math.abs(r - aim) < Math.abs(rows[best] - aim) ? i : best), 0), way = rows[to] - a
  trail = []
  let row = rowAt(l.of)
  const by = (i: number) => { if (i !== row) { row = i; pass(i) } }
  const stay = () => { coasting = held = false; spring.turn[0] = rows[to]; by(to); rest(to); kick() }
  if (Math.abs(v) < 0.8 || way * v <= 0) { stay(); return }
  coasting = true
  let moving = true
  // It leaves the finger exactly as fast as the finger went.
  play('coast', Math.min(time * 1.5, (3 * way) / v) * 1000, (e) => {
    S.turn = spring.turn[0] = a + way * e
    spring.turn[1] = 0
    by(rowAt(l.of))
    if (moving && Math.abs(rows[to] - S.turn) < 0.012) { moving = false; still() }
  }, (x) => 1 - (1 - x) ** 3, stay)
}
/** The white lines that ride the knob's rim. They turn with the knob but never tilt, so they always point straight at a row. */
function level(x: number, y: number, R: number, seen = 1) {
  marks.forEach((m, i) => {
    const a = S.turn + i * PI
    m.style.opacity = sides[vis]?.list ? (S.text * seen).toFixed(3) : '0'
    m.style.transform = `translate(${(x - Math.cos(a) * R * MARK - home.x).toFixed(2)}px, ${(y - Math.sin(a) * R * MARK - (home.y - home.R - 5)).toFixed(2)}px)`
  })
}
export function letGo() {
  held = false
  if (cur?.dial) spring[`spin${vis}`][0] = ringAt(cur.dial)
  if (cur?.list) spring.turn[0] = near(pointAt(cur.list))
  kick()
}
export function press(x: number, y: number) { spring.tiltY[0] = x * 0.14; spring.tiltX[0] = y * 0.14; kick() }
export function release() { spring.tiltX[0] = spring.tiltY[0] = 0; kick() }
/** The plate takes something: a weigh-in, a saved week. */
export function thump(v: number, light = false) { spring.tiltX[1] = -v; if (light) sweep(); kick() }
/** The ring gives a turn and stops (a click for each letter, a lock closing). */
export function click(turns: number, ms = 520) {
  const k = `spin${vis}` as const, a = S[k]
  if (cur?.dial) return
  play('click', ms, (e) => { S[k] = spring[k][0] = a + turns * 2 * PI * e; spring[k][1] = 0 }, ms > 300 ? inOut : out)
}
/** A finger pulls the page back to the list: 0 = the page, 1 = the list. */
export function pull(p: number) {
  stop('roll')
  S.at = 1 - clamp(p) * 0.9
  S.turn = spring.turn[0] = clamp(p) * 0.9
  S.text = clamp(1 - p * 1.4)
  kick()
}
export function unpull() {
  const a = S.at, t = S.turn, x = S.text
  play('roll', 320, (e) => { S.at = a + (1 - a) * e; S.turn = spring.turn[0] = t * (1 - e); S.text = x + (1 - x) * e })
}

/** Makes the plate ready while Home is still, so opening My day or Settings the first time doesn't hold up the tab bar. */
export function dialReady() {
  if (host || !dialWorks()) return
  // The phone finishes the shader at its first drawing: one speck in the corner, wiped as the page's own plate is drawn again.
  dialPlate({ x: 0, y: 0, R: 1, turn: turnZ(0), faces, reach: [0.2, 0.2], sheen: -3, text: 0, spin: [0, 0], pieces: [0, 0], on: Array(28).fill(0), wedge: [0, 0], cuts: Array(6).fill(0), day: [0, 0] })
  renderAll()
  window.setTimeout(writeKnob, 250)
}

/* ---------- on the page ---------- */

export function attach(el: HTMLElement) {
  host = el
  if (!gl) return
  pool = document.querySelector<HTMLElement>('.stage-pool')
  marks = [...el.querySelectorAll<HTMLElement>('.sx-mark')]
  el.prepend(canvas)
  arrive(el, play, stop)
  const old = carried()
  if (old && shown.get(old) === faces[0]) faces = [faces[1], faces[0]]
  watch.observe(el.closest('.sx') ?? el)
  place()
}
export function detach() {
  const plate = lately
  if (host && plate) {
    const as = (p: { x: number; y: number; R: number }, lean: number[]) => dialPlate({ ...plate, ...p, turn: mul(lean, plate.turn) })
    shown.set(as, faces[vis])
    leaving(plate, as)
  }
  lately = null
  watch.disconnect()
  clear()
  held = waiting = coasting = false
  trail = []
  passing = ghost = null
  cur = null
  sides = [null, null]
  vis = 0
  Object.assign(S, { slide: 0, at: 0, flip: 0, tiltX: 0, tiltY: 0, sheen: -3, text: 1 })
  for (const k of ['flip', 'tiltX', 'tiltY'] as const) spring[k][0] = spring[k][1] = 0
  if (gl) canvas.remove()
  if (pool) pool.style.opacity = ''
  host = pool = null
  marks = []
}
