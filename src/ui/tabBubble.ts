import { useCallback, useEffect, useLayoutEffect, useRef } from 'react'
import { haptic } from './haptic'

/* The tab bar's bubble: one white circle that sits on the page you're on. Tap a tab or slide a finger along the bar and it
   lifts, stretches like a drop and bends the icons it passes over, then lands. It is white the whole time. Icons and bubble are drawn
   together on one small WebGL canvas, because Safari can't bend what's behind an element with CSS. The buttons underneath
   are real and keep their names for screen readers. The light comes from the top left, like the plate's. */

const SLOTS = 5 // Today, Week, +, Train, Settings
const PAD = 6 // the bar's side padding (matches .tabs)
const ROOM = 26 // canvas px round the bar, for the lifted bubble and its shadow
const HOLD_MS = 140 // press this long to lift the bubble without moving
const MOVE_PX = 6 // or slide this far

const REST = 24 // the circle's radius
const WIDE = 38, TALL = 30 // half sizes of the lifted drop
const STRETCH = 30 // the most it draws out at speed, px

const VERTEX = `#version 300 es
void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2.0 - 1.0, 0, 1); }`

const FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 uBar;      // the bar, px
uniform vec2 uCanvas;   // the canvas, device px
uniform float uDpr;
uniform vec4 uLens;     // centre, half sizes
uniform float uLift;   // 0 resting and flat, 1 lifted: a drop with a rounded edge
uniform vec3 uInk, uDim, uOn;
uniform sampler2D uIcons;
out vec4 o;

float icon(vec2 p, float lod) { return textureLod(uIcons, p / uBar, lod).a; }
float pill(vec2 p, vec2 h) {
  float r = min(h.x, h.y);
  vec2 q = abs(p) - h + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, uCanvas.y - gl_FragCoord.y) / uDpr - ${ROOM}.0;
  vec2 c = uLens.xy, h = uLens.zw, q = p - c;
  float d = pill(q, h);
  float aa = 0.6 / uDpr;
  float inside = 1.0 - smoothstep(-aa, aa, d);

  // Outside: the quiet icons, and the soft shadow of the lifted bubble.
  float a = icon(p, 1.0);
  float ds = pill(q - vec2(0.0, 5.0), h);
  float shade = uLift * 0.34 * exp(-max(ds, 0.0) / 9.0);
  vec4 under = vec4(uDim * a, a + shade * (1.0 - a));

  // The bubble is a drop: a flat top with a rounded edge. A ray straight down bends where the edge slopes (Snell, 1.5), so the
  // icons stretch along the rim the way they do under a real drop.
  float r = min(h.x, h.y);
  vec2 e = max(abs(q) - h + r, 0.0) * sign(q);
  vec2 n = e / max(length(e), 1e-3);
  float band = r * 0.8;
  float s = clamp(-d / band, 0.0, 1.0);
  float k = 1.0 - s, k4 = k * k * k * k;
  float height = pow(max(1.0 - k4, 1e-4), 0.25);
  float slope = k * k * k * pow(max(1.0 - k4, 1e-3), -0.75) * (15.0 / band);
  float tilt = atan(slope);
  float bend = tan(tilt - asin(sin(tilt) / 1.5)) * (height * 13.0 + 9.0) * uLift;
  float mag = 1.0 + 0.2 * uLift;
  vec2 at = c + q / mag;
  vec2 way = vec2(n.x, n.y * 0.4) * bend; // mostly sideways, the way it travels: full strength would fold icons onto the top rim
  float lod = 1.0 - log2(mag);
  // Colours part by a hair, only where the edge bends most.
  vec3 ic = vec3(icon(at - way * 0.99, lod), icon(at - way, lod), icon(at - way * 1.01, lod));

  // White all the time; the icon under it is dark.
  vec3 body = uInk;
  // Lifted, the edge turns away from the lamp: a thin soft shade on the far side gives it its roundness.
  float face = dot(n, normalize(vec2(-0.55, -0.84)));
  body *= 1.0 - uLift * k * k * (0.02 + 0.09 * max(-face, 0.0));
  vec4 lens = vec4(mix(body, uOn, ic), 1.0);

  o = mix(under, lens, inside);
}`

/* ---------- the canvas ---------- */

let canvas: HTMLCanvasElement | null = null
let gl: WebGL2RenderingContext | null = null
let at: Record<string, WebGLUniformLocation | null> = {}
let dead = false, lost = false
let nav: HTMLElement | null = null
let W = 0, H = 0, dpr = 1
let colours: Record<'uInk' | 'uDim' | 'uOn', [number, number, number]> | null = null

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
  for (const u of ['uBar', 'uCanvas', 'uDpr', 'uLens', 'uLift', 'uInk', 'uDim', 'uOn']) at[u] = g.getUniformLocation(program, u)
  g.bindTexture(g.TEXTURE_2D, g.createTexture())
  g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR_MIPMAP_LINEAR)
  g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE)
  g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE)
  g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
  return true
}

function works(): boolean {
  if (gl || dead) return !dead
  canvas = document.createElement('canvas')
  canvas.className = 'tab-canvas'
  canvas.setAttribute('aria-hidden', 'true')
  const g = canvas.getContext('webgl2', { antialias: false, premultipliedAlpha: true })
  if (!g || !build(g)) { dead = true; return false }
  gl = g
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true })
  canvas.addEventListener('webglcontextrestored', () => { lost = !build(g); measure(true) })
  document.addEventListener('visibilitychange', () => { if (!document.hidden) draw() })
  window.addEventListener('resize', () => measure())
  new MutationObserver(() => { colours = null; draw() }).observe(document.documentElement, { attributeFilter: ['data-day'] })
  return true
}

/** The five icons, drawn from the buttons' own SVGs at twice the screen's sharpness (the drop magnifies them). */
function drawIcons() {
  if (!gl || !nav) return
  const c = document.createElement('canvas'), z = dpr * 2, x = c.getContext('2d')!
  c.width = Math.round(W * z)
  c.height = Math.round(H * z)
  const w = (W - PAD * 2) / SLOTS
  nav.querySelectorAll('svg').forEach((svg, i) => {
    x.setTransform(z, 0, 0, z, (PAD + w * (i + 0.5) - 12) * z, (H / 2 - 12) * z)
    x.lineWidth = Number(svg.getAttribute('stroke-width'))
    x.lineCap = x.lineJoin = 'round'
    for (const el of svg.children) {
      const v = (name: string) => Number(el.getAttribute(name))
      const path = new Path2D(el.tagName === 'path' ? el.getAttribute('d')! : undefined)
      if (el.tagName === 'circle') path.arc(v('cx'), v('cy'), v('r'), 0, Math.PI * 2)
      if (el.tagName === 'rect') path.roundRect(v('x'), v('y'), v('width'), v('height'), v('rx'))
      x.stroke(path)
    }
  })
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c)
  gl.generateMipmap(gl.TEXTURE_2D)
}

function measure(force = false) {
  if (!nav) return
  const w = nav.offsetWidth, h = nav.offsetHeight, d = Math.min(devicePixelRatio, 3)
  if (!w || (!force && w === W && h === H && d === dpr)) return
  const moved = w !== W
  W = w; H = h; dpr = d
  if (!gl || !canvas) return
  canvas.width = Math.round((W + ROOM * 2) * d)
  canvas.height = Math.round((H + ROOM * 2) * d)
  drawIcons()
  if (moved && !s && slot >= 0) rest(slot)
  draw()
}

function draw() {
  if (!gl || lost || !nav || !W || !canvas) return
  if (!colours) {
    const css = getComputedStyle(document.documentElement), x = document.createElement('canvas').getContext('2d')!
    // fillStyle hands any CSS colour back as #rrggbb, however the build has shortened it.
    const hex = (name: string) => { x.fillStyle = css.getPropertyValue(name).trim(); return [1, 3, 5].map((i) => parseInt(String(x.fillStyle).slice(i, i + 2), 16) / 255) as [number, number, number] }
    colours = { uInk: hex('--hm-ink'), uDim: hex('--hm-dim'), uOn: hex('--hm-on') }
  }
  const gap = head.x - tail.x
  const pull = STRETCH * Math.tanh(Math.abs(gap) / 46)
  const l = lift.x, thin = 1 - 0.2 * (pull / STRETCH)
  gl.viewport(0, 0, canvas.width, canvas.height)
  gl.uniform2f(at.uBar, W, H)
  gl.uniform2f(at.uCanvas, canvas.width, canvas.height)
  gl.uniform1f(at.uDpr, dpr)
  gl.uniform4f(at.uLens, (head.x + tail.x) / 2, H / 2, REST + (WIDE - REST) * l + pull * 0.6, (REST + (TALL - REST) * l) * thin)
  gl.uniform1f(at.uLift, round)
  for (const [name, v] of Object.entries(colours)) gl.uniform3fv(at[name], v)
  gl.drawArrays(gl.TRIANGLES, 0, 3)
}

/* ---------- how it moves ---------- */

interface Spring { x: number; v: number }
const head: Spring = { x: 0, v: 0 } // the front of the drop, quick
const tail: Spring = { x: 0, v: 0 } // the back, a little behind: the gap between them is the stretch
const lift: Spring = { x: 0, v: 0 }
let round = 0
let slot = -1
let goal = 0
let raf = 0, last = 0

const centre = (i: number) => PAD + ((W - PAD * 2) / SLOTS) * (i + 0.5)
const pullTo = (o: Spring, to: number, k: number, c: number, dt: number) => { o.v += ((to - o.x) * k - o.v * c) * dt; o.x += o.v * dt }
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches

function rest(i: number) {
  slot = i
  goal = head.x = tail.x = centre(i)
  head.v = tail.v = lift.x = lift.v = round = 0
  cancelAnimationFrame(raf)
  raf = 0
  draw()
  const go = waiting
  waiting = []
  go.forEach((f) => window.setTimeout(f))
}

let waiting: (() => void)[] = []
/** Runs `f` once the bubble lies still, so heavy work never holds it up on its way. Returns a cancel function. */
export function afterBubble(f: () => void): () => void {
  let on = true
  const run = () => { if (on) f() }
  if (raf) waiting.push(run)
  else window.setTimeout(run)
  return () => { on = false }
}

function frame(now: number) {
  // Opening a page can hold up a frame; never let the bubble skip ahead because of it.
  const dt = Math.min((now - last) / 1000, 1 / 45)
  last = now
  const held = !!s?.lifted
  const N = 6
  let up = held
  for (let i = 0; i < N; i++) {
    const t = dt / N
    pullTo(head, goal, held ? 900 : 235, held ? 52 : 24, t)
    pullTo(tail, goal, held ? 420 : 125, held ? 38 : 20, t)
    const mid = (head.x + tail.x) / 2, speed = Math.abs(head.v + tail.v) / 2
    up = held || Math.abs(goal - mid) > 13 || speed > 190
    pullTo(lift, up ? 1 : 0, up ? 420 : 260, up ? 30 : 21, t)
    round += ((up ? 1 : 0) - round) * (1 - Math.exp(-t * (up ? 26 : 13)))
  }
  if (!up && round < 0.004 && Math.abs(lift.x) + Math.abs(lift.v) < 0.01 && Math.abs(tail.x - goal) < 0.05 && Math.abs(tail.v) < 1) { rest(slot); return }
  draw()
  raf = requestAnimationFrame(frame)
}

function run() {
  if (raf) return
  last = performance.now()
  raf = requestAnimationFrame(frame)
}

function to(i: number) {
  if (slot < 0 || !W || !gl || still()) { rest(i); return }
  slot = i
  goal = centre(i)
  run()
}

/* ---------- the finger ---------- */

let s: null | { id: number; x0: number; x: number; lifted: boolean; slot: number; timer: number } = null

function hold(bar: HTMLElement, pick: (slot: number) => void) {
  let swallowUntil = 0
  const barX = (x: number) => x - bar.getBoundingClientRect().left
  const slotAt = (x: number) => Math.max(0, Math.min(SLOTS - 1, Math.floor((barX(x) - PAD) / ((W - PAD * 2) / SLOTS))))
  // Past the ends it gives a little, like rubber.
  const aim = (x: number) => {
    const v = barX(x), a = centre(0), b = centre(SLOTS - 1)
    goal = v < a ? a - 12 * Math.tanh((a - v) / 40) : v > b ? b + 12 * Math.tanh((v - b) / 40) : v
  }
  const raise = () => {
    if (!s || s.lifted) return
    s.lifted = true
    try { bar.setPointerCapture(s.id) } catch { /* pointer already gone */ }
    s.slot = slotAt(s.x)
    aim(s.x)
    haptic('lift')
    if (gl) run()
  }
  const down = (e: PointerEvent) => {
    if (s || (e.pointerType === 'mouse' && e.button !== 0)) return
    s = { id: e.pointerId, x0: e.clientX, x: e.clientX, lifted: false, slot: -1, timer: window.setTimeout(raise, HOLD_MS) }
  }
  const move = (e: PointerEvent) => {
    if (!s || e.pointerId !== s.id) return
    s.x = e.clientX
    if (!s.lifted && Math.abs(e.clientX - s.x0) > MOVE_PX) raise()
    if (!s.lifted) return
    aim(s.x)
    const n = slotAt(s.x)
    if (n !== s.slot) { s.slot = n; haptic('slide') }
  }
  const end = (e: PointerEvent) => {
    if (!s || e.pointerId !== s.id) return
    const was = s
    s = null
    window.clearTimeout(was.timer)
    swallowUntil = e.timeStamp + 500 // the click that follows this release must not also press a button
    // A plain tap opens its page as the finger lifts: Safari drops the click of a tap while a page is still coming in.
    if (!was.lifted) { if (e.type === 'pointerup') pick(slotAt(e.clientX)); return }
    if (e.type === 'pointerup') { to(was.slot); pick(was.slot) } else to(slot)
  }
  const click = (e: MouseEvent) => { if (e.timeStamp < swallowUntil) { e.stopPropagation(); e.preventDefault() } }

  bar.addEventListener('pointerdown', down)
  bar.addEventListener('pointermove', move)
  bar.addEventListener('pointerup', end)
  bar.addEventListener('pointercancel', end)
  bar.addEventListener('click', click, true)
  return () => {
    if (s) { window.clearTimeout(s.timer); s = null }
    bar.removeEventListener('pointerdown', down)
    bar.removeEventListener('pointermove', move)
    bar.removeEventListener('pointerup', end)
    bar.removeEventListener('pointercancel', end)
    bar.removeEventListener('click', click, true)
  }
}

/**
 * The bubble on the tab bar. `on` is the slot of the page that's open; `onPick` opens the one the finger let go on.
 * Returns a callback ref for the <nav>. The bar steps aside while you pick foods; the canvas moves over to it when it's back.
 */
export function useTabBubble(on: number, onPick: (slot: number) => void) {
  const pick = useRef(onPick)
  const start = useRef(on)
  useEffect(() => { pick.current = onPick })
  const ref = useCallback((bar: HTMLElement | null) => {
    if (!bar) return
    nav = bar
    if (works() && canvas) {
      bar.append(canvas)
      bar.classList.add('gl')
    }
    measure()
    if (slot < 0) rest(start.current) // the first bar: straight to its place
    else draw()
    const off = hold(bar, (i) => pick.current(i))
    return () => { off(); if (nav === bar) nav = null }
  }, [])
  useLayoutEffect(() => { if (on !== slot) to(on) }, [on])
  return ref
}
