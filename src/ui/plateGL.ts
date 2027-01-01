import { DIAL } from './dialShader'
import { FILM } from './filmShader'
import { FOOD_PLATE } from './foodPlateShader'
import { quickLetters, type Quick } from './letterGL'
import { FRAGMENT, VERTEX } from './plateShader'
import { between, GRAIN, GRAIN_VERTEX, GRAINS, LANDS, PICTURES, SMOKE_SHADER } from './smokeShader'

/* What every plate in the app is drawn with: one WebGL canvas with one shader (ui/plateShader.ts), the lettering, and the
   springs that move it. Home's plate is ui/plateEngine.ts, Train's is ui/liftEngine.ts. Only one is on screen at a time;
   the canvas goes where it is needed and each keeps its own lettering, so changing tabs is instant. */

export const PI = Math.PI
export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v))
export const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/* ---------- colours ---------- */

export type RGB = [number, number, number]
export const rgb = (hex: string): RGB => [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2) as RGB
export const CORE = rgb('#1b8246')
const RUBBER = { body: rgb('#17191a'), dish: rgb('#1b1e1d') }

/* ---------- WebGL ---------- */

const TEX = 1280 // lettering texture, px
export const UNIT = TEX / 2 / 1.02 // texture px per plate radius
export let gl: WebGL2RenderingContext | null = null
export let canvas: HTMLCanvasElement
type Spots = Record<string, WebGLUniformLocation | null>
let at: Spots = {}
let main: WebGLProgram | null = null
/** Add food's own plate; made when it is first needed (or a little before: `foodPlateReady`). */
let dinner: { program: WebGLProgram; at: Spots } | null = null
/** Settings' plate, made the same way. */
let dial: { program: WebGLProgram; at: Spots } | null = null
/** The launch film's; only there while it plays. */
let film: { program: WebGLProgram; at: Spots } | null = null
/** The film's smoke and grains of chalk (ui/smokeShader.ts); without them the film simply has none. */
let blast: { program: WebGLProgram; at: Spots } | null = null, grain: { program: WebGLProgram; at: Spots } | null = null
/** What the film's heavy moments are drawn on, a little smaller than the canvas, and the lettering of numbers that run. */
let soft: { frame: WebGLFramebuffer; w: number; h: number; tex: WebGLTexture } | null = null, quick: Quick | null = null
let noDial = false // this phone draws the other plates but not that one
let dead = false // this phone can't draw it: Today shows the flat Fuel Bar and Train a flat plate instead
let lost = false // iOS took the GPU away while the app was in the background

/** The lettering of one side of a plate, on its own texture unit. `key` says what's written there now. */
export interface Sheet { unit: number; tex: WebGLTexture | null; key: string }
const sheets: Sheet[] = []
export function sheet(): Sheet {
  const s: Sheet = { unit: sheets.length, tex: null, key: '' }
  sheets.push(s)
  return s
}

interface Painter { render: () => void; redraw: () => void }
const painters: Painter[] = []
/** An engine that draws on the canvas. Both calls must do nothing while it isn't on the page. */
export const paints = (p: Painter) => { painters.push(p) }
const redrawAll = () => painters.forEach((p) => p.redraw())
/** Draws whichever plate is on the page once more, as it stands. */
export const renderAll = () => painters.forEach((p) => p.render())

/** Gives the graphics card a shader to compile, without waiting for it. */
function begin(g: WebGL2RenderingContext, fragment: string, vertex = VERTEX): WebGLProgram | null {
  const program = g.createProgram()
  for (const [type, source] of [[g.VERTEX_SHADER, vertex], [g.FRAGMENT_SHADER, fragment]] as const) {
    const s = g.createShader(type)
    if (!s) return null
    g.shaderSource(s, source)
    g.compileShader(s)
    g.attachShader(program, s)
  }
  g.linkProgram(program)
  return program
}
function compile(g: WebGL2RenderingContext, fragment: string, program = begin(g, fragment)): { program: WebGLProgram; at: Spots } | null {
  if (!program || !g.getProgramParameter(program, g.LINK_STATUS)) return null
  const spots: Spots = {}
  for (let i = 0; i < g.getProgramParameter(program, g.ACTIVE_UNIFORMS); i++) {
    const { name } = g.getActiveUniform(program, i)!
    spots[name.replace('[0]', '')] = g.getUniformLocation(program, name)
  }
  return { program, at: spots }
}

/** Compiles the shader and makes the lettering textures. Runs once, and again if the GPU was lost. */
function build(g: WebGL2RenderingContext): boolean {
  const made = compile(g, FRAGMENT)
  dinner = dial = film = blast = grain = drift = soft = quick = null
  puffs = []
  if (!made) return false
  main = made.program
  at = made.at
  g.useProgram(main)
  for (const s of sheets) {
    s.tex = g.createTexture()
    s.key = ''
    g.activeTexture(g.TEXTURE0 + s.unit)
    g.bindTexture(g.TEXTURE_2D, s.tex)
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR_MIPMAP_LINEAR)
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE)
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE)
  }
  g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, true)
  g.clearColor(0, 0, 0, 0)
  // For the small plates on Train, which lie over the big one. On an empty canvas it changes nothing.
  g.enable(g.BLEND)
  g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA)
  return true
}

/** Whether this phone can draw a plate (WebGL 2: iOS 15 and later). Sets it up on the first call. */
export function plateWorks(): boolean {
  if (gl || dead) return !dead
  canvas = document.createElement('canvas')
  canvas.className = 'pl-canvas'
  canvas.setAttribute('aria-hidden', 'true')
  const g = canvas.getContext('webgl2', { antialias: false, premultipliedAlpha: true })
  if (!g || !build(g)) { dead = true; return false }
  gl = g
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true })
  canvas.addEventListener('webglcontextrestored', () => { lost = !build(g); redrawAll() })
  document.addEventListener('visibilitychange', () => { if (!document.hidden) redrawAll() })
  return true
}

/* ---------- the canvas on the page ---------- */

let W = 0 // the page's width, px
export const pageWidth = () => W

/** Lays the canvas over the top of the page (it moves with it) and says where the plate rests in its own space, `host`. */
export function lay(host: HTMLElement | null, minHeight: number, opacity = 1): { x: number; y: number; R: number } | null {
  const page = host?.closest<HTMLElement>('.scroller')
  if (!host || !page) return null
  let top = 0, left = 0
  for (let el: HTMLElement | null = host; el && el !== page; el = el.offsetParent as HTMLElement | null) { top += el.offsetTop; left += el.offsetLeft }
  W = page.clientWidth
  const R = Math.min(W / 2 - 20, 186) // as --hm-pr in today.css
  const y = top + R + 5
  const height = Math.ceil(Math.max(minHeight, y + R * 1.6)), d = Math.min(devicePixelRatio, 3)
  canvas.style.cssText = `top:${-top}px;left:${-left}px;width:${W}px;height:${height}px;opacity:${opacity}`
  if (canvas.width !== Math.round(W * d) || canvas.height !== Math.round(height * d)) {
    canvas.width = Math.round(W * d)
    canvas.height = Math.round(height * d)
  }
  return { x: W / 2, y, R }
}

/** Lays the canvas over any box: top, left, width and height in its parent's px. */
export function layBox(top: number, left: number, width: number, height: number) {
  W = width
  const d = Math.min(devicePixelRatio, 3)
  canvas.style.cssText = `top:${top}px;left:${left}px;width:${width}px;height:${height}px`
  if (canvas.width !== Math.round(width * d) || canvas.height !== Math.round(height * d)) {
    canvas.width = Math.round(width * d)
    canvas.height = Math.round(height * d)
  }
}

/* ---------- drawing ---------- */

type Mat = number[]
export const mul = (a: Mat, b: Mat): Mat => {
  const r: Mat = []
  for (let c = 0; c < 3; c++) for (let i = 0; i < 3; i++) r[c * 3 + i] = a[i] * b[c * 3] + a[3 + i] * b[c * 3 + 1] + a[6 + i] * b[c * 3 + 2]
  return r
}
export const turnX = (a: number): Mat => [1, 0, 0, 0, Math.cos(a), Math.sin(a), 0, -Math.sin(a), Math.cos(a)]
export const turnY = (a: number): Mat => [Math.cos(a), 0, -Math.sin(a), 0, 1, 0, Math.sin(a), 0, Math.cos(a)]
export const turnZ = (a: number): Mat => [Math.cos(a), Math.sin(a), 0, -Math.sin(a), Math.cos(a), 0, 0, 0, 1]

/** How far from the hub the green reaches for a share: by area, so half looks half full. */
export const reach = (share: number) => (share <= 0 ? 0.2 : Math.sqrt(0.215 ** 2 + clamp(share) * (0.789 ** 2 - 0.215 ** 2)))

/** What is being drawn on, px: the canvas, or something smaller that is laid over it by `show`. */
const area = { w: 0, h: 0, soft: false }
/** How sharp the film's heavy moments are drawn, for the size of the canvas. */
const SOFT = 2 / 3
/** Empties the canvas for a new frame. False when there's nothing to draw on. `lighter`: the frame is drawn a little smaller, which
 *  takes the graphics card less than half the time; end it with `show`. */
export function wipe(lighter = false): boolean {
  if (!gl || lost || !W) return false
  area.soft = lighter && smaller(gl)
  area.w = area.soft ? soft!.w : canvas.width
  area.h = area.soft ? soft!.h : canvas.height
  gl.bindFramebuffer(gl.FRAMEBUFFER, area.soft ? soft!.frame : null)
  gl.viewport(0, 0, area.w, area.h)
  gl.disable(gl.SCISSOR_TEST)
  gl.clear(gl.COLOR_BUFFER_BIT)
  return true
}

/** Makes the smaller picture for this canvas. */
function smaller(g: WebGL2RenderingContext): boolean {
  const w = Math.round(canvas.width * SOFT), h = Math.round(canvas.height * SOFT)
  if (soft?.w === w && soft.h === h) return true
  dropSoft()
  const tex = g.createTexture(), frame = g.createFramebuffer()
  g.activeTexture(g.TEXTURE0 + NAME)
  g.bindTexture(g.TEXTURE_2D, tex)
  g.texStorage2D(g.TEXTURE_2D, 1, g.RGBA8, w, h)
  g.bindTexture(g.TEXTURE_2D, named)
  g.bindFramebuffer(g.FRAMEBUFFER, frame)
  g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, tex, 0)
  soft = { frame, w, h, tex }
  return g.checkFramebufferStatus(g.FRAMEBUFFER) === g.FRAMEBUFFER_COMPLETE
}
function dropSoft() {
  if (soft) { gl?.deleteFramebuffer(soft.frame); gl?.deleteTexture(soft.tex) }
  soft = null
}
/** One that was drawn smaller goes on the canvas; whatever is drawn after it is as sharp as the canvas. */
export function show() {
  if (!gl || !area.soft || !soft) return
  gl.disable(gl.SCISSOR_TEST)
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, soft.frame)
  gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null)
  gl.blitFramebuffer(0, 0, soft.w, soft.h, 0, 0, canvas.width, canvas.height, gl.COLOR_BUFFER_BIT, gl.LINEAR)
  gl.bindFramebuffer(gl.FRAMEBUFFER, null)
  Object.assign(area, { w: canvas.width, h: canvas.height, soft: false })
  gl.viewport(0, 0, area.w, area.h)
}

const NO_SETS = new Array<number>(48).fill(0)

/** One plate. Everything is in plate radii and radians except where it is and how big (page px). Per side: front, back. */
export interface Disc {
  x: number
  y: number
  R: number
  turn: Mat
  faces: [Sheet, Sheet]
  reach: [number, number]
  /** The rim in pieces, one per set. `sets`: per piece, 12 a side, how far it has climbed to the next weight and whether it
   *  is done (0 to 1 each). */
  pieces?: [number, number]
  sets?: number[]
  core?: RGB
  sheen: number
  text: number
}
export function disc(o: Disc) {
  if (!gl) return
  const d = canvas.width / W, px = o.x * d, py = o.y * d, q = o.R * 1.6 * d
  // Only the square the plate and its shadow are in, not the whole canvas.
  gl.enable(gl.SCISSOR_TEST)
  gl.scissor(Math.floor(px - q), Math.floor(canvas.height - py - q), Math.ceil(q * 2), Math.ceil(q * 2))
  describe(at, o)
  gl.uniform1f(at.uCam, 7)
  gl.uniform1f(at.uShade, 1)
  gl.drawArrays(gl.TRIANGLES, 0, 3)
}
/** What Home's plate and the film's are told alike. */
function describe(at: Spots, o: Disc) {
  if (!gl) return
  const d = area.w / W, px = o.x * d, py = o.y * d
  gl.uniform1i(at.uA, o.faces[0].unit)
  gl.uniform1i(at.uB, o.faces[1].unit)
  gl.uniform2f(at.uRes, area.w, area.h)
  gl.uniform2f(at.uP, px, py)
  gl.uniform1f(at.uR, o.R * d)
  gl.uniform1f(at.uT, 0.1)
  gl.uniform1f(at.uTx, o.text)
  gl.uniform1f(at.uSh, o.sheen)
  gl.uniform1fv(at.uF, o.reach)
  gl.uniform1fv(at.uN, o.pieces ?? [0, 0])
  gl.uniform2fv(at.uSet, o.sets ?? NO_SETS)
  gl.uniform3fv(at.uCore, [...(o.core ?? CORE), ...CORE])
  gl.uniform3fv(at.uBody, RUBBER.body)
  gl.uniform3fv(at.uDish, RUBBER.dish)
  gl.uniformMatrix3fv(at.uM, false, o.turn)
}

/* ---------- the launch film ---------- */

type Vec = [number, number, number]
/** A moment of the film (ui/introFilm.ts): Home's plate, and the dumbbell it is the end of. Left out = as on Home. */
export interface FilmDisc extends Disc {
  /** The dumbbell; without it there is only the plate. */
  bar?: {
    /** From the middle of the picture to the plate that faces you, in plate radii. */
    at: Vec
    /** How far the black, green and outer plates are pulled apart. */
    gaps: Vec
    /** From the dumbbell's middle to its end plates. */
    half: number
    /** Level (-1 to 1) and tilt. */
    fuel: [number, number]
  }
  /** The plate says the app's name instead of its lettering. */
  name?: boolean
  /** How dark the hole is; 0 = you see the page through it. */
  bore?: number
  /** How high it is above the page (0 to 1): its shadow spreads. */
  lift?: number
  shade?: number
  hit?: number
  /** Chalk on the plates: laid on before the hit, and the marks it leaves (0 to 1). */
  chalk?: [number, number]
  /** Seconds since the slam, for the shadow the chalk in the air throws on it. */
  dust?: { age: number }
  /** Where the light comes from. */
  key?: Vec
  /** How far away it is seen from, in plate radii. */
  camera?: number
}
const KEY: Vec = [-0.46, 0.62, 0.64] // as in ui/plateShader.ts
const NAME = 15, PUFF = 14, DRIFT = 13, PUFF2 = 12 // the name's and the chalk's texture units: every phone with WebGL 2 has 16
let named: WebGLTexture | null = null, drift: WebGLTexture | null = null
/** The chalk's pictures, each made as it arrives: room for all of them at once had to be wiped first, which stopped the film for a
 *  tenth of a second. And which have arrived; the small ones first. */
let puffs: WebGLTexture[] = [], poured: boolean[] = [], drifts = false
let filming: WebGLProgram | null = null, blasting: WebGLProgram | null = null, graining: WebGLProgram | null = null

/** The film is coming: its shader compiles while the app's data loads. */
export function filmSoon() {
  if (!gl || lost) return
  filming = begin(gl, FILM)
  blasting = begin(gl, SMOKE_SHADER)
  graining = begin(gl, GRAIN, GRAIN_VERTEX)
}
/** Gets the film ready: its shader, and the picture of the name (public/name.webp). The chalk's pictures are still empty; pourSmoke fills them. False when this phone can't. */
export function filmReady(name: TexImageSource): boolean {
  if (!plateWorks() || !gl || lost) return false
  film ??= compile(gl, FILM, filming && gl.isProgram(filming) ? filming : undefined)
  blast ??= blasting && gl.isProgram(blasting) ? compile(gl, SMOKE_SHADER, blasting) : null
  grain ??= graining && gl.isProgram(graining) ? compile(gl, GRAIN, graining) : null
  filming = blasting = graining = null
  gl.useProgram(main)
  if (!film) return false
  named ??= gl.createTexture()
  hold(gl, NAME, named)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, name)
  if (blast && !drift) {
    hold(gl, DRIFT, drift = gl.createTexture())
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8, 2496, 816)
    poured = []
    drifts = false
  }
  return true
}
/** The texture of chalk picture `i`, ready to be filled. */
function puff(g: WebGL2RenderingContext, i: number) {
  if (puffs[i]) { g.activeTexture(g.TEXTURE0 + PUFF); g.bindTexture(g.TEXTURE_2D, puffs[i]); return }
  hold(g, PUFF, puffs[i] = g.createTexture())
  g.texStorage2D(g.TEXTURE_2D, 1, g.R8, 768, 1632)
}
/** The chalk comes one picture at a time (public/smoke), so that no single one holds up a frame: number `i`, or the small ones ('m'). */
export function pourSmoke(i: number | 'm', picture: TexImageSource) {
  if (!gl || lost || !drift) return
  if (i === 'm') {
    gl.activeTexture(gl.TEXTURE0 + DRIFT)
    gl.bindTexture(gl.TEXTURE_2D, drift)
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RED, gl.UNSIGNED_BYTE, picture)
    drifts = true
    return
  }
  puff(gl, i)
  gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RED, gl.UNSIGNED_BYTE, picture)
  poured[i] = true
}
/** The same for a picture that was unpacked beforehand (ui/chalk.worker.ts): third `n` of it (0 to 2), so that even handing it over
 *  is spread out. It counts as arrived with the last. */
export function pourThird(i: number | 'm', grey: Uint8Array<ArrayBuffer>, n: number) {
  if (!gl || lost || !drift) return
  const [w, h] = i === 'm' ? [2496, 272] : [768, 544], part = grey.subarray(n * w * h, (n + 1) * w * h)
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
  if (i === 'm') gl.activeTexture(gl.TEXTURE0 + DRIFT)
  else puff(gl, i)
  gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, n * h, w, h, gl.RED, gl.UNSIGNED_BYTE, part)
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true)
  if (n < 2) return
  if (i === 'm') drifts = true
  else poured[i] = true
}
/** Makes this the picture of that texture unit. */
function hold(gl: WebGL2RenderingContext, unit: number, tex: WebGLTexture | null, kind: number = gl.TEXTURE_2D) {
  gl.activeTexture(gl.TEXTURE0 + unit)
  gl.bindTexture(kind, tex)
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(kind, k, v)
}
/** It has been shown: its shaders and pictures leave the graphics card. */
export function filmOver() {
  gl?.deleteTexture(named)
  if (film) gl?.deleteProgram(film.program)
  for (const t of puffs) if (t) gl?.deleteTexture(t)
  puffs = []
  gl?.deleteTexture(drift)
  for (const p of [blast, grain]) if (p) gl?.deleteProgram(p.program)
  named = drift = film = blast = grain = null
  dropSoft()
}
/** One moment of it, on the whole canvas. False when it can't be drawn. */
export function filmPlate(o: FilmDisc): boolean {
  if (!gl || !film) return false
  const u = film.at, bar = o.bar
  gl.disable(gl.SCISSOR_TEST)
  gl.useProgram(film.program)
  describe(u, o)
  gl.uniform1f(u.uCam, o.camera ?? 7)
  gl.uniform1f(u.uShade, o.shade ?? 1)
  gl.uniform3fv(u.uKey, o.key ?? KEY)
  gl.uniform1f(u.uLift, o.lift ?? 0)
  gl.uniform1f(u.uBore, o.bore ?? 0)
  gl.uniform1f(u.uHit, o.hit ?? 0)
  gl.uniform2fv(u.uChalk, o.chalk ?? [0, 0])
  const air = o.dust && drifts ? between(o.dust.age, false) : null
  gl.uniform1i(u.uV, DRIFT)
  gl.uniform4f(u.uAir, air?.i ?? 0, air?.f ?? 0, air ? air.first * (1 - air.gone ** 3) : 0, 0)
  if (air) gl.uniform4fv(u.uBox, [...air.a.slice(1), ...air.b.slice(1)])
  gl.uniform1f(u.uNm, o.name ? 1 : 0)
  gl.uniform1i(u.uW, NAME)
  gl.uniform1f(u.uDb, bar ? 1 : 0)
  gl.uniform3fv(u.uO, bar?.at ?? [0, 0, 0])
  gl.uniform4fv(u.uX, bar ? [...bar.gaps, bar.half] : [0, 0, 0, 0])
  gl.uniform2fv(u.uFuel, bar?.fuel ?? [0, 0])
  gl.drawArrays(gl.TRIANGLES, 0, 3)
  gl.useProgram(main)
  return true
}
/** The chalk `age` seconds after a hit, round the dumbbell or plate where it is now. `front`: what is in front of it and the
 *  loose grains, otherwise what is behind; `land`: round the plate that landed on Home instead. `room`: how light the room is. */
let trying = false
/** Chalk drawn before its pictures are there counts as a try-out: it shows nothing, but the phone has made its shaders ready. */
export const trySmoke = (on: boolean) => { trying = on }
export function smoke(o: Dust, front: boolean, land = false) {
  const m = between(o.age, land)
  if (!gl || !blast || !(drifts || trying) || !m) return
  const d = area.w / W, x = o.x * d, y = o.y * d, at = (i: number) => (land ? PICTURES - Math.ceil(LANDS / 2) + (i >> 1) : i)
  gl.disable(gl.SCISSOR_TEST)
  if (trying) for (const i of [m.i, m.i + 1]) if (!puffs[at(i)]) puff(gl, at(i))
  if ((trying || (poured[at(m.i)] && poured[at(m.i + 1)])) && !(land && front)) {
    const u = blast.at
    gl.useProgram(blast.program)
    gl.uniform2f(u.uRes, area.w, area.h)
    gl.uniform2f(u.uP, x, y)
    gl.uniform1f(u.uR, o.R * d)
    for (const [unit, n] of [[PUFF, m.i], [PUFF2, m.i + 1]]) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, puffs[at(n)]) }
    gl.uniform1i(u.uS, PUFF)
    gl.uniform1i(u.uT, PUFF2)
    gl.uniform1i(u.uV, DRIFT)
    gl.uniform1f(u.uLay, front ? 0 : 1)
    gl.uniform1f(u.uLand, land ? 1 : 0)
    gl.uniform1f(u.uAge, o.age)
    gl.uniform1f(u.uRoom, o.room)
    gl.uniform1f(u.uFade, m.first * (1 - m.gone ** 4))
    gl.uniform4f(u.uWhen, m.i, m.f, m.back, m.on)
    gl.uniform4fv(u.uBox, [...m.a.slice(1), ...m.b.slice(1)])
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }
  if (grain && o.age > 0) {
    const u = grain.at
    gl.useProgram(grain.program)
    gl.uniform2f(u.uRes, area.w, area.h)
    gl.uniform2f(u.uP, x, y)
    gl.uniform1f(u.uR, o.R * d)
    gl.uniform1f(u.uCam, o.camera)
    gl.uniform1f(u.uAge, o.age)
    gl.uniform1f(u.uLand, land ? 1 : 0)
    gl.uniform1f(u.uD, d)
    gl.uniform1f(u.uSide, front ? 1 : -1)
    gl.uniform1f(u.uSunk, o.sunk ?? 0)
    gl.uniformMatrix3fv(u.uM, false, o.turn)
    gl.drawArrays(gl.TRIANGLES, 0, 6 * (land ? 110 : GRAINS))
  }
  gl.useProgram(main)
}
export interface Dust { age: number; x: number; y: number; R: number; turn: Mat; camera: number; room: number
  /** How far the dumbbell has gone down since the hit, in plate radii. */
  sunk?: number }
/** Says when the graphics card has finished everything it has been given so far. */
export function drawn(): () => boolean {
  const g = gl, mark = g?.fenceSync(g.SYNC_GPU_COMMANDS_COMPLETE, 0)
  g?.flush()
  return () => !g || !mark || g.isContextLost() || g.clientWaitSync(mark, 0, 0) !== g.TIMEOUT_EXPIRED
}

/** Gets Add food's plate ready before it is first shown, so it doesn't stutter then. */
export function foodPlateReady() {
  if (!plateWorks() || !gl || lost) return
  dinner ??= compile(gl, FOOD_PLATE, dining && gl.isProgram(dining) ? dining : undefined)
  dining = null
}
let dining: WebGLProgram | null = null
/** Has the graphics card start on it in the background, so foodPlateReady has little left to wait for. */
export function foodPlateSoon() { if (plateWorks() && gl && !lost && !dinner) dining ??= begin(gl, FOOD_PLATE) }

/** Add food's black dinner plate. Its letters are glazed in cream, the hot ones in `hot`. */
export function dinnerPlate(o: { x: number; y: number; R: number; turn: Mat; faces: [Sheet, Sheet]; sheen: number; text: number; hot: RGB }) {
  if (!gl) return
  foodPlateReady()
  if (!dinner) return
  const d = canvas.width / W, px = o.x * d, py = o.y * d, q = o.R * 1.6 * d, u = dinner.at
  gl.enable(gl.SCISSOR_TEST)
  gl.scissor(Math.floor(px - q), Math.floor(canvas.height - py - q), Math.ceil(q * 2), Math.ceil(q * 2))
  gl.useProgram(dinner.program)
  gl.uniform1i(u.uA, o.faces[0].unit)
  gl.uniform1i(u.uB, o.faces[1].unit)
  gl.uniform2f(u.uRes, canvas.width, canvas.height)
  gl.uniform2f(u.uP, px, py)
  gl.uniform1f(u.uR, o.R * d)
  gl.uniform1f(u.uTx, o.text)
  gl.uniform1f(u.uSh, o.sheen)
  gl.uniform3fv(u.uHot, o.hot)
  gl.uniformMatrix3fv(u.uM, false, o.turn)
  gl.drawArrays(gl.TRIANGLES, 0, 3)
  gl.useProgram(main)
}

/** Whether this phone can draw Settings' plate. Makes it on the first call. */
export function dialWorks(): boolean {
  if (!plateWorks() || noDial) return false
  if (!dial && gl && !lost) { dial = compile(gl, DIAL); noDial = !dial && !gl.isContextLost() }
  return !noDial
}

const INKS = ['#1a8a4a', '#2a5a41', '#4c9a72'].flatMap((c) => rgb(c))
/** Settings' plate (ui/dialShader.ts). Per side: how far its ring has turned (radians, clockwise), how many pieces the
 *  ring is cut into, 14 lights for those pieces, whether it is divided into portions, and where the three portions end. */
export function dialPlate(o: { x: number; y: number; R: number; turn: Mat; faces: [Sheet, Sheet]; reach: [number, number]; sheen: number; text: number; spin: [number, number]; pieces: [number, number]; on: number[]; wedge: [number, number]; cuts: number[]; day: [number, number] }) {
  if (!gl || !dialWorks() || !dial) return
  const d = canvas.width / W, px = o.x * d, py = o.y * d, q = o.R * 1.6 * d, u = dial.at
  gl.enable(gl.SCISSOR_TEST)
  gl.scissor(Math.floor(px - q), Math.floor(canvas.height - py - q), Math.ceil(q * 2), Math.ceil(q * 2))
  gl.useProgram(dial.program)
  gl.uniform1i(u.uA, o.faces[0].unit)
  gl.uniform1i(u.uB, o.faces[1].unit)
  gl.uniform2f(u.uRes, canvas.width, canvas.height)
  gl.uniform2f(u.uP, px, py)
  gl.uniform1f(u.uR, o.R * d)
  gl.uniform1f(u.uT, 0.1)
  gl.uniform1f(u.uTx, o.text)
  gl.uniform1f(u.uSh, o.sheen)
  gl.uniform1f(u.uCam, 7)
  gl.uniform1f(u.uShade, 1)
  gl.uniform1fv(u.uF, o.reach)
  gl.uniform1fv(u.uN, o.pieces)
  gl.uniform1fv(u.uSpin, o.spin)
  gl.uniform1fv(u.uOn, o.on)
  gl.uniform1fv(u.uWedge, o.wedge)
  gl.uniform1fv(u.uCut, o.cuts)
  gl.uniform1fv(u.uDay, o.day)
  gl.uniform3fv(u.uInk, INKS)
  gl.uniform3fv(u.uCore, [...CORE, ...CORE])
  gl.uniform3fv(u.uBody, RUBBER.body)
  gl.uniform3fv(u.uDish, RUBBER.dish)
  gl.uniformMatrix3fv(u.uM, false, o.turn)
  gl.drawArrays(gl.TRIANGLES, 0, 3)
  gl.useProgram(main)
}

/* ---------- lettering ---------- */

export type Pen = CanvasRenderingContext2D
export const BIG = '"DIN Condensed", "Avenir Next Condensed", "Arial Narrow", sans-serif'
export const SMALL = '"DIN Alternate", "Avenir Next", Arial, sans-serif'
export const font = (size: number, family: string) => `700 ${size}px ${family}`
export const lengthOf = (x: Pen, text: string, gap: number) => [...text].reduce((t, c) => t + x.measureText(c).width + gap, 0) - gap

let pen: Pen | null = null
/** Writes a side afresh when `key` changed. Red = raised, green = painted; the middle of the plate is (0, 0). */
export function engrave(s: Sheet, key: string, write: (x: Pen) => void) {
  if (!gl || s.key === key) return
  s.key = key
  const x = (pen ??= Object.assign(document.createElement('canvas'), { width: TEX, height: TEX }).getContext('2d')!)
  x.globalCompositeOperation = 'source-over'
  x.setTransform(1, 0, 0, 1, 0, 0)
  x.fillStyle = '#000'
  x.fillRect(0, 0, TEX, TEX)
  x.globalCompositeOperation = 'lighter'
  x.setTransform(1, 0, 0, 1, TEX / 2, TEX / 2)
  x.textAlign = 'center'
  x.textBaseline = 'alphabetic'
  write(x)
  gl.activeTexture(gl.TEXTURE0 + s.unit)
  gl.bindTexture(gl.TEXTURE_2D, s.tex)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, x.canvas)
  gl.generateMipmap(gl.TEXTURE_2D)
}

/** The same for numbers that run: the graphics card lays them out of ready letters, which takes next to no time (ui/letterGL.ts). */
export function engraveFast(s: Sheet, key: string, write: (x: Pen) => void) {
  if (!gl || lost || s.key === key) return
  if (!s.key || !s.tex || !(quick ??= quickLetters(gl))) { engrave(s, key, write); return }
  s.key = key
  quick.write(s.tex, s.unit, TEX, write)
  if (main) gl.useProgram(main)
}
/** Gets the letters for that ready. */
export function learnLetters(s: Sheet, fonts: [font: string, text: string][]) {
  if (!gl || lost || !(quick ??= quickLetters(gl))) return
  gl.activeTexture(gl.TEXTURE0 + s.unit)
  for (const [f, text] of fonts) quick.learn(f, text)
  gl.bindTexture(gl.TEXTURE_2D, s.tex)
  gl.useProgram(main)
}

/** Writes `text` letter by letter where `place` puts them, in the pen's font. `painted` (0 to 1) is how much of the word
 *  is painted, from the left: a macro's name fills up as you eat it. `hot` (blue) = in the warning colour, on Add food's
 *  plate only. */
export function letters(x: Pen, text: string, size: number, gap: number, painted: number, place: (o: number) => void, hot = false) {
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
      x.fillStyle = hot ? '#0ff' : '#0f0'
      x.fillText(c, 0, 0)
    }
    x.restore()
    s += w + gap
  }
}

/** A number `high` radii tall bent over the hub, with its unit right after it on the same curve. */
export function bigLine(x: Pen, big: string, unit: string | undefined, over: number, high: number) {
  const gap = 0.012 * UNIT, unitGap = 0.02 * UNIT, space = 0.055 * UNIT, unitSize = high * 0.46 * UNIT
  x.font = font(100, BIG)
  let size = (high * 100 * UNIT) / x.measureText('0').actualBoundingBoxAscent
  x.font = font(size, BIG)
  size *= Math.min(1, (1.35 * UNIT) / lengthOf(x, big, gap))
  x.font = font(size, BIG)
  const a = lengthOf(x, big, gap)
  x.font = font(unitSize, SMALL)
  const b = unit ? lengthOf(x, unit, unitGap) + space : 0
  const bend = (o: number) => { x.rotate(o / (over + 0.05 * UNIT)); x.translate(0, -over) }
  x.font = font(size, BIG)
  letters(x, big, size, gap, 1, (o) => bend(o - b / 2))
  if (!unit) return
  x.font = font(unitSize, SMALL)
  letters(x, unit, unitSize, unitGap, 1, (o) => bend(o + (a + space) / 2))
}

export type Part = [text: string, painted: number, hot?: boolean]
/** `scale`: smaller letters than usual. */
export interface Rim { parts: Part[]; deg: number; top?: boolean; scale?: number }

/** How long one word is on the rim, in radians of its arc. */
export function rimArc(x: Pen, text: string, top: boolean) {
  x.font = font(0.125 * UNIT, SMALL)
  return lengthOf(x, text, 0.018 * UNIT) / ((top ? 0.846 : 0.93) * UNIT)
}
/** Words round the rim, centred on `deg` (0 = right, 90 = bottom). Too long for its arc: the letters get smaller. */
export function rimText(x: Pen, { parts, deg, top = false, scale = 1 }: Rim) {
  const r = (top ? 0.846 : 0.93) * UNIT
  let size = 0.125 * scale * UNIT, gap = 0.018 * scale * UNIT, space = 0.07 * scale * UNIT
  const measure = () => { x.font = font(size, SMALL); return parts.map(([t]) => lengthOf(x, t, gap)) }
  let widths = measure()
  const whole = widths.reduce((a, b) => a + b, 0) + space * (parts.length - 1)
  const fit = Math.min(1, (r * (top ? 2.7 : 2)) / whole)
  if (fit < 1) { size *= fit; gap *= fit; space *= fit; widths = measure() }
  let s = -(whole * fit) / 2
  parts.forEach(([text, painted, hot], i) => {
    const mid = s + widths[i] / 2
    letters(x, text, size, gap, painted, (o) => {
      const a = (mid + o) / r
      x.rotate((deg * PI) / 180 + (top ? a : -a) + (top ? PI / 2 : -PI / 2))
      x.translate(0, top ? -r : r)
    }, hot)
    s += widths[i] + space
  })
}

/* ---------- motion ---------- */

/** Target, velocity, stiffness, damping. */
export type Spring = [number, number, number, number]
export const out = (x: number) => 1 - (1 - x) ** 3
export const inOut = (x: number) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2)

interface Move { tag: string; from: number; ms: number; ease: (x: number) => number; run: (v: number) => void; done?: () => void }

/** Moves an engine's state: springs pull the values in `spring`, and `play` runs a timed move. Draws while anything moves. */
export function motion<K extends string>(S: Record<K, number>, spring: Record<K, Spring>, render: () => void) {
  let moves: Move[] = []
  let raf = 0, last = 0
  const keys = Object.keys(spring) as K[]
  function kick() {
    if (raf) return
    last = performance.now()
    raf = requestAnimationFrame(loop)
  }
  function loop(t: number) {
    const dt = Math.min(0.032, Math.max(0, t - last) / 1000)
    last = t
    let busy = false
    for (const key of keys) {
      const s = spring[key]
      if (!reduced() && (Math.abs(s[0] - S[key]) > 0.0004 || Math.abs(s[1]) > 0.002)) {
        for (let i = 0; i < 4; i++) {
          s[1] += (((s[0] - S[key]) * s[2] - s[1] * s[3]) * dt) / 4
          S[key] = (S[key] + (s[1] * dt) / 4) as Record<K, number>[K]
        }
        busy = true
      } else { S[key] = s[0] as Record<K, number>[K]; s[1] = 0 }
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
  const stop = (tag: string) => { moves = moves.filter((m) => m.tag !== tag) }
  /** Plays one move; a new one with the same tag takes over from the old. */
  function play(tag: string, ms: number, run: (v: number) => void, ease = out, done?: () => void) {
    stop(tag)
    if (reduced()) { run(1); done?.(); render(); return }
    moves.push({ tag, from: performance.now(), ms, ease, run, done })
    kick()
  }
  /** Stops every move except those named. */
  const clear = (...keep: string[]) => { moves = moves.filter((m) => keep.includes(m.tag)) }
  return { play, stop, clear, kick }
}
