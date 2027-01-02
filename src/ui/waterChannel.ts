/* The water line on Today: a shallow channel, drawn on a small canvas. Its surface is a row of springs, so a drink
   lands as a drop, splashes and the wave really travels along it, and a heavy move of the plate above rocks it. */

const N = 64 // springs along the surface
const PAD = 4 // room at both ends for splashes
const HEIGHT = 44
const FLOOR = 25 // y of the channel's bottom
const DEPTH = 6

interface Drop { x: number; y: number; vx: number; vy: number; r: number; push: number }

export interface Channel {
  /** Share of the goal, 0 to 1: the water flows to it. */
  to(share: number): void
  /** A finger moves the water: it keeps up with it, until to() lets go. */
  drag(share: number): void
  /** A drink: one drop falls in at the water's edge. */
  drop(): void
  /** Starts from an empty line (the launch intro). */
  empty(): void
  stop(): void
}

/** Where the water last stood, so coming back to Today carries on from there. */
let last = 0
let live: ((force: number) => void) | null = null
/** Rocks the water, as when the plate flips or rolls in. */
export function slosh(force: number): void { live?.(force) }

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v))

export function openChannel(canvas: HTMLCanvasElement): Channel {
  const x = canvas.getContext('2d')!
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches
  const h = new Float32Array(N), v = new Float32Array(N)
  let width = 0, level = -1, speed = 0, aim = last
  let drops: Drop[] = []
  let held = false
  let frame = 0, before = 0, owed = 0, splash = 0, seen = true

  /** Little water makes little waves. */
  const calm = () => clamp(level / 150, 0.3)
  const hit = (px: number, force: number) => {
    const i = clamp(Math.round((px / width) * (N - 1)), 1, N - 2)
    force *= calm()
    v[i] += force
    v[i - 1] += force * 0.6
    v[i + 1] += force * 0.6
  }

  const step = () => {
    for (let i = 0; i < N; i++) {
      const l = h[i ? i - 1 : 0], r = h[i < N - 1 ? i + 1 : i]
      v[i] += (l + r - 2 * h[i]) * 0.16 - h[i] * 0.012
      v[i] *= 0.972
    }
    for (let i = 0; i < N; i++) h[i] = clamp(h[i] + v[i], -4.5, 11)
    speed = held ? (aim * width - level) * 0.35 : (speed + (aim * width - level) * 0.018) * 0.86
    level += speed
    // Pushed along by a finger, the water piles up at its edge, and dips when pulled back.
    if (held && level > 8 && Math.abs(speed) > 0.2) hit(level - 6, clamp(speed * 0.22, -0.9, 0.9))
    drops = drops.filter((o) => {
      o.vy += 0.16
      o.y += o.vy
      o.x += o.vx
      if (o.y <= FLOOR - DEPTH || o.vy <= 0) return true
      if (o.x < level) hit(o.x, o.push)
      return false
    })
  }

  const draw = (t: number) => {
    x.clearRect(-PAD, 0, width + PAD * 2, HEIGHT)
    if (level > 1) {
      const surface = (px: number, k: number, phase: number) => {
        const i = (px / width) * (N - 1), a = clamp(Math.floor(i), 0, N - 1), q = i - a
        const wave = h[a] * (1 - q) + h[Math.min(N - 1, a + 1)] * q
        const sway = 0.75 * Math.sin(px * 0.085 + t * 1.7 + phase) + 0.45 * Math.sin(px * 0.05 - t * 1.15 + phase * 2)
        // Rounded off at both ends.
        return FLOOR - (DEPTH + wave * k + sway) * Math.sqrt(clamp((level - px) / 7)) * Math.sqrt(clamp(px / 4 + 0.25))
      }
      const body = (k: number, phase: number) => {
        x.beginPath()
        x.moveTo(0, FLOOR - 2)
        for (let p = 0; p <= level; p += 2) x.lineTo(p, surface(p, k, phase))
        x.lineTo(level, FLOOR - 1)
        x.quadraticCurveTo(level, FLOOR, Math.max(0, level - 2), FLOOR)
        x.lineTo(3, FLOOR)
        x.quadraticCurveTo(0, FLOOR, 0, FLOOR - 2)
        x.closePath()
        x.fill()
      }
      x.fillStyle = 'rgba(120, 190, 222, 0.45)'
      body(0.75, 2.1)
      const g = x.createLinearGradient(0, FLOOR - DEPTH - 8, 0, FLOOR)
      g.addColorStop(0, '#a9def3')
      g.addColorStop(0.5, '#6fb9da')
      g.addColorStop(1, '#3f8fba')
      x.fillStyle = g
      body(1, 0)
      x.beginPath()
      for (let p = 2; p <= level - 4; p += 2) x.lineTo(p, surface(p, 1, 0))
      x.strokeStyle = 'rgba(255, 255, 255, 0.6)'
      x.lineWidth = 1
      x.stroke()
    }
    x.fillStyle = '#8fcfe9'
    for (const o of drops) { x.beginPath(); x.arc(o.x, o.y, o.r, 0, 7); x.fill() }
  }

  const loop = (t: number) => {
    frame = requestAnimationFrame(loop)
    owed += Math.min(50, t - before)
    before = t
    while (owed > 16) { step(); owed -= 16 }
    draw(t / 1000)
  }
  /** Runs only while the line is on screen. */
  const run = () => {
    cancelAnimationFrame(frame)
    if (still) { draw(0); return }
    if (!seen) return
    before = performance.now()
    frame = requestAnimationFrame(loop)
  }

  const size = new ResizeObserver(() => {
    const w = canvas.clientWidth - PAD * 2
    if (w <= 0) return
    const d = Math.min(devicePixelRatio, 3)
    level = level < 0 || still ? aim * w : (level / width) * w
    width = w
    canvas.width = canvas.clientWidth * d
    canvas.height = HEIGHT * d
    x.setTransform(d, 0, 0, d, PAD * d, 0)
    draw(performance.now() / 1000)
  })
  size.observe(canvas)
  const view = new IntersectionObserver(([e]) => { seen = e.isIntersecting; run() })
  view.observe(canvas)

  const rock = (force: number) => { for (let i = 0; i < N; i++) v[i] += force * calm() * 0.42 * Math.cos((i / N) * Math.PI * 1.5) }
  live = rock

  return {
    to(share) {
      held = false
      last = aim = clamp(share)
      if (still && width) { level = aim * width; draw(0) }
    },
    drag(share) {
      held = true
      aim = clamp(share)
      if (still && width) { level = aim * width; draw(0) }
    },
    drop() {
      if (still || !width) return
      const px = Math.max(8, Math.min(aim * width, width) - 10)
      drops.push({ x: px, y: -2, vx: 0, vy: 1.2, r: 2.6, push: -3.2 })
      splash = window.setTimeout(() => {
        for (let i = 0; i < 5; i++) {
          drops.push({ x: px, y: FLOOR - DEPTH - 1, vx: (i - 2) * 0.42 + (Math.random() - 0.5) * 0.3, vy: -1.5 - Math.random() * 0.9, r: 0.8 + Math.random() * 0.8, push: -0.5 })
        }
        hit(px, 2.6)
      }, 240)
    },
    empty() { level = 0; speed = 0 },
    stop() {
      cancelAnimationFrame(frame)
      window.clearTimeout(splash)
      size.disconnect()
      view.disconnect()
      if (live === rock) live = null
    },
  }
}
