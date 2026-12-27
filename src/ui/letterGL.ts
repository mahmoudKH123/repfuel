import type { Pen } from './plateGL'

/* Lettering put together by the graphics card, for numbers that change on every frame. Writing a whole side with a canvas and
   sending it over takes longer than a frame lasts on a phone; here each letter is written once, on a sheet of its own, and a
   side is a few of them laid in place. It is used like the canvas pen, with the few calls the lettering needs (plateGL.ts). */

const WIDE = 2048, HIGH = 1024
/** Letters are kept larger than they are shown, so they stay sharp when they are turned. */
const SHARP = 1.5
const PAD = 4

const VERTEX = `#version 300 es
layout(location=0) in vec2 aP;
layout(location=1) in vec3 aU;
out vec3 vU;
void main() { vU=aU; gl_Position=vec4(aP,0,1); }`
const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D uA;
in vec3 vU;
out vec4 o;
void main() {
  float a=texture(uA,vU.xy).r;
  o=vec4(vU.z<.5?a:0.,vU.z>.5?a:0.,vU.z>1.5?a:0.,1);
}`

/** Where a letter is on the sheet (px), and where its corner is from the point it is written at, in font sizes. */
interface Letter { x: number; y: number; w: number; h: number; left: number; top: number; size: number }

export interface Quick {
  /** Writes these letters in this font ahead of time. Leaves its own sheet on the active texture unit. */
  learn: (font: string, text: string) => void
  /** Writes a side of `size` px into `tex`, which is on texture unit `unit`. */
  write: (tex: WebGLTexture, unit: number, size: number, words: (x: Pen) => void) => void
}

export function quickLetters(g: WebGL2RenderingContext): Quick | null {
  const program = g.createProgram()
  for (const [type, source] of [[g.VERTEX_SHADER, VERTEX], [g.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const s = g.createShader(type)
    if (!s) return null
    g.shaderSource(s, source)
    g.compileShader(s)
    g.attachShader(program, s)
  }
  g.linkProgram(program)
  const ink = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true })
  if (!ink || !g.getProgramParameter(program, g.LINK_STATUS)) return null
  const place = g.getUniformLocation(program, 'uA'), frame = g.createFramebuffer(), room = g.createBuffer(), lay = g.createVertexArray(), sheet = g.createTexture()
  g.bindVertexArray(lay)
  g.bindBuffer(g.ARRAY_BUFFER, room)
  g.enableVertexAttribArray(0)
  g.vertexAttribPointer(0, 2, g.FLOAT, false, 20, 0)
  g.enableVertexAttribArray(1)
  g.vertexAttribPointer(1, 3, g.FLOAT, false, 20, 8)
  g.bindVertexArray(null)

  const known = new Map<string, Letter[]>()
  const split = (font: string): [number, string] => { const m = /([\d.]+)px (.*)/.exec(font)!; return [+m[1], m[2]] }
  let made = false, nextX = 0, nextY = 0, row = 0
  /** The letter in this size or a little larger; written on the sheet when it isn't there yet. The sheet is on the active unit. */
  function find(size: number, family: string, c: string): Letter | null {
    const key = c + family, all = known.get(key) ?? []
    const has = all.find((l) => l.size >= size * 0.999 && l.size < size * 1.6)
    if (has) return has
    const px = size * SHARP
    ink!.font = `700 ${px}px ${family}`
    ink!.textAlign = 'center'
    const m = ink!.measureText(c)
    const left = Math.ceil(m.actualBoundingBoxLeft) + PAD, top = Math.ceil(m.actualBoundingBoxAscent) + PAD
    const w = Math.max(1, left + Math.ceil(m.actualBoundingBoxRight) + PAD), h = Math.max(1, top + Math.ceil(m.actualBoundingBoxDescent) + PAD)
    if (nextX + w > WIDE) { nextX = 0; nextY += row; row = 0 }
    if (nextY + h > HIGH) return null
    ink!.canvas.width = w
    ink!.canvas.height = h
    ink!.font = `700 ${px}px ${family}`
    ink!.textAlign = 'center'
    ink!.fillStyle = '#000'
    ink!.fillRect(0, 0, w, h)
    ink!.fillStyle = '#fff'
    ink!.fillText(c, left, top)
    g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, false)
    g.texSubImage2D(g.TEXTURE_2D, 0, nextX, nextY, g.RED, g.UNSIGNED_BYTE, ink!.canvas)
    g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, true)
    const l = { x: nextX, y: nextY, w, h, left: left / px, top: top / px, size }
    nextX += w
    row = Math.max(row, h)
    known.set(key, [...all, l])
    return l
  }
  /** Puts the sheet of letters on the active unit. */
  function open() {
    g.bindTexture(g.TEXTURE_2D, sheet)
    if (made) return
    made = true
    g.texStorage2D(g.TEXTURE_2D, 1, g.R8, WIDE, HIGH)
    for (const [k, v] of [[g.TEXTURE_MIN_FILTER, g.LINEAR], [g.TEXTURE_MAG_FILTER, g.LINEAR], [g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE]]) g.texParameteri(g.TEXTURE_2D, k, v)
  }

  const ruler = document.createElement('canvas').getContext('2d')!
  ruler.textAlign = 'center'
  const widths = new Map<string, TextMetrics>()
  let corners: number[] = [], half = 0
  /** The pen: remembers where it is and lays letters instead of drawing them. */
  const pen = {
    at: [1, 0, 0, 1, 0, 0], cut: null as [number, number] | null, kept: [] as [number[], [number, number] | null][],
    set: '', size: 0, family: '', fillStyle: '',
    get font() { return this.set },
    set font(f: string) { if (f !== this.set) { this.set = f; [this.size, this.family] = split(f) } },
    measureText(t: string) {
      // By the letter: a width at 100 px holds for every size.
      const key = t + this.family
      let m = widths.get(key)
      if (!m) { ruler.font = `700 100px ${this.family}`; widths.set(key, m = ruler.measureText(t)) }
      const k = this.size / 100
      return { width: m.width * k, actualBoundingBoxAscent: m.actualBoundingBoxAscent * k }
    },
    save() { this.kept.push([this.at, this.cut]) },
    restore() { [this.at, this.cut] = this.kept.pop()! },
    rotate(a: number) { const [p, q, r, s, x, y] = this.at, c = Math.cos(a), n = Math.sin(a); this.at = [p * c + r * n, q * c + s * n, r * c - p * n, s * c - q * n, x, y] },
    translate(u: number, v: number) { const [p, q, r, s, x, y] = this.at; this.at = [p, q, r, s, x + p * u + r * v, y + q * u + s * v] },
    beginPath() {},
    rect(x: number, _y: number, w: number) { this.cut = [x, x + w] },
    clip() {},
    fillText(c: string) {
      const l = find(this.size, this.family, c)
      if (!l) return
      const k = this.size / (l.size * SHARP), em = this.size
      // Its box on the page, cut off where the paint ends.
      const x0 = -l.left * em, y0 = -l.top * em
      const from = Math.max(x0, this.cut?.[0] ?? x0), to = Math.min(x0 + l.w * k, this.cut?.[1] ?? Infinity)
      if (to <= from) return
      const u0 = (l.x + (from - x0) / k) / WIDE, u1 = (l.x + (to - x0) / k) / WIDE, v0 = l.y / HIGH, v1 = (l.y + l.h) / HIGH, y1 = y0 + l.h * k
      const [p, q, r, s, x, y] = this.at, tint = this.fillStyle === '#f00' ? 0 : this.fillStyle === '#0f0' ? 1 : 2
      const put = (a: number, b: number, u: number, v: number) => corners.push((x + p * a + r * b) / half, -(y + q * a + s * b) / half, u, v, tint)
      put(from, y0, u0, v0); put(to, y0, u1, v0); put(from, y1, u0, v1)
      put(from, y1, u0, v1); put(to, y0, u1, v0); put(to, y1, u1, v1)
    },
  }
  return {
    learn(font, text) {
      const [size, family] = split(font)
      open()
      for (const c of text) find(size, family, c)
    },
    write(tex, unit, size, words) {
      g.activeTexture(g.TEXTURE0 + unit)
      open()
      corners = []
      half = size / 2
      pen.at = [1, 0, 0, 1, 0, 0]
      pen.cut = null
      words(pen as unknown as Pen)
      g.bindFramebuffer(g.FRAMEBUFFER, frame)
      g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, tex, 0)
      g.viewport(0, 0, size, size)
      g.disable(g.SCISSOR_TEST)
      g.clearColor(0, 0, 0, 1)
      g.clear(g.COLOR_BUFFER_BIT)
      g.clearColor(0, 0, 0, 0)
      g.useProgram(program)
      g.uniform1i(place, unit)
      g.blendFunc(g.ONE, g.ONE)
      g.bindVertexArray(lay)
      g.bindBuffer(g.ARRAY_BUFFER, room)
      g.bufferData(g.ARRAY_BUFFER, new Float32Array(corners), g.STREAM_DRAW)
      g.drawArrays(g.TRIANGLES, 0, corners.length / 5)
      g.bindVertexArray(null)
      g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA)
      g.bindFramebuffer(g.FRAMEBUFFER, null)
      g.bindTexture(g.TEXTURE_2D, tex)
      g.generateMipmap(g.TEXTURE_2D)
    },
  }
}
