import { PI, clamp, inOut, mul, out, turnX, turnY, turnZ, type FilmDisc } from './plateGL'

/* The launch film, "One Rep": one shot of one thing. The dark the app opens on is the hole in a plate; you come out of it
   past the steel and the name, the plate swings round and is the end of a dumbbell, its plates slam together, it does one
   rep while the fuel in it rises, and it turns its other end to you: today's plate, which drops onto Home.
   Everything here is a plain function of the time, so any moment can be drawn on its own. Played by ui/plateEngine.ts. */

/* The beats, in ms. */
/** The first frame shown: the steel is just coming into the picture. Before it there is only the dark inside of the hole,
 *  which looks like an empty grey screen. */
export const START = 90
const NAME = 1080 // the whole name is in the picture
const SWING = 1480 // time to read it, then the plate swings round
export const SLAM = 1930 // the last plates hit home
const LIFT = 2290 // bottom of the rep
const TURN = 2490 // halfway round: from here it is the other end that faces you
const TOP = 2720 // top of the rep
export const LAND = 3440 // the plate hits the page
export const DROP = LAND - 110 // it is let go

/** From the dumbbell's middle to its end plates, closed (as in the shader). */
const HALF = 1.25
/** The front plate's place at rest on Home. */
export interface Spot { x: number; y: number; R: number }
export type Shot = Omit<FilmDisc, 'faces' | 'reach' | 'text' | 'pieces' | 'green' | 'core'> & {
  /** How dark the page behind it is: 1 = black, 0 = Home's own light. */
  dark: number
}

/** A smooth way through [time, value] points: never stops at one, never swings past one. */
function path(points: [number, number][]): (t: number) => number {
  const n = points.length, step = points.slice(1).map(([t, v], i) => (v - points[i][1]) / (t - points[i][0]))
  const slope = points.map((_, i) => {
    if (!i || i === n - 1) return 0
    const a = step[i - 1], b = step[i]
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b)
  })
  return (t) => {
    if (t <= points[0][0]) return points[0][1]
    if (t >= points[n - 1][0]) return points[n - 1][1]
    let i = 0
    while (t > points[i + 1][0]) i++
    const [t0, a] = points[i], [t1, b] = points[i + 1], w = t1 - t0, x = (t - t0) / w
    return a * (1 + 2 * x) * (1 - x) ** 2 + b * x * x * (3 - 2 * x) + w * x * (1 - x) * (slope[i] * (1 - x) - slope[i + 1] * x)
  }
}
const part = (t: number, from: number, to: number) => clamp((t - from) / (to - from))
/** A knock at `at`: straight there, then it rings out. */
const knock = (t: number, at: number, ring: number, fade: number) => (t < at ? 0 : Math.sin(((t - at) / ring) * PI) * Math.exp((at - t) / fade))

/** How far the closed dumbbell reaches left and right of its middle in the picture, in plate radii. */
function span(turn: number[], camera: number): [number, number] {
  let left = 0, right = 0
  for (const z of [-HALF - 0.1, 0.1 - HALF, HALF - 0.1, HALF + 0.1]) for (let i = 0; i < 24; i++) {
    const c = Math.cos((i * PI) / 12), s = Math.sin((i * PI) / 12)
    const x = ((turn[0] * c + turn[3] * s + turn[6] * z) * camera) / (camera - turn[2] * c - turn[5] * s - turn[8] * z)
    left = Math.min(left, x)
    right = Math.max(right, x)
  }
  return [left, right]
}

/** The film for a screen of `w` x `h` px that ends with the plate at `home`. */
export function film(w: number, h: number, home: Spot): (t: number) => Shot {
  const u = Math.min(w, h * 0.56), far = 7 * home.R // the eye's distance on Home, px
  const near = Math.log(Math.hypot(w, h) * 6.4), name = Math.log(0.545 * u), held = Math.log(home.R * 1.24)
  // How much of the picture is the dumbbell's (0 = one plate close up), and how much of the width it fills.
  const wide = path([[SWING - 10, 0], [SLAM - 30, 1], [TOP - 60, 1], [LAND - 130, 0]])
  const fill = path([[SWING - 10, 1.05], [SLAM - 170, 1.5], [SLAM, 1.42], [LIFT - 30, 0.95], [TOP, 1]])
  const eye = path([[SWING - 10, far / (0.527 * u)], [SLAM, 4.7], [TOP, 4.7], [LAND - 130, far / (home.R * 1.24)]])
  const yaw = path([[0, -0.34], [NAME - 180, -0.1], [SWING - 70, -0.04], [SWING + 50, 0.03], [SLAM, 1.02], [LIFT, 1.24], [TURN, PI / 2], [TOP + 20, 1.95], [LAND - 120, PI]])
  const y = path([[0, h * 0.5], [NAME, h * 0.47], [SWING, h * 0.47], [SLAM, h * 0.5], [LIFT - 20, h * 0.585], [TOP, home.y - 8], [LAND, home.y]])
  const pitch = path([[0, 0.2], [NAME - 140, 0.02], [SWING + 10, 0], [SLAM, 0.17], [LIFT, 0.26], [TOP, -0.06], [LAND - 140, 0]])
  const lean = path([[SWING + 10, 0], [SLAM, -0.13], [LIFT, -0.16], [TOP, 0.02], [LAND - 140, 0]])
  const level = path([[SLAM, -0.42], [LIFT, -0.3], [TOP + 60, 0.74]])
  // The room comes out of the black with the name, a step brighter as the plates hit, and all the way as the plate lands.
  const dark = path([[480, 1], [NAME + 100, 0.6], [SLAM - 20, 0.56], [SLAM + 160, 0.32], [TOP, 0.28], [LAND, 0]])
  return (t) => {
    const today = t >= TURN, jolt = knock(t, SLAM, 74, 80), k = wide(t), drop = part(t, DROP, LAND) ** 2
    // The plates come in from both sides and hit one after the other: black, green, then the big ones.
    const shut = (gap: number, at: number) => gap * (1 - part(t, SWING + 40, at) ** 2.4) + 0.035 * Math.abs(knock(t, at, 60, 46))
    const gaps: [number, number, number] = [shut(0.4, SLAM - 130), shut(0.85, SLAM - 66), shut(1.35, SLAM)], half = HALF + gaps[2]
    // The name spins into place at the start; today's numbers do as the plate comes round.
    const spin = today ? -0.95 * (1 - out(part(t, TURN + 60, LAND - 40))) : 3.1 * (1 - part(t, 0, NAME + 40)) ** 2.3
    const pose = mul(mul(turnX(pitch(t)), turnZ(lean(t) - 0.03 * jolt)), turnY(yaw(t) - (today ? PI : 0))), turn = mul(pose, turnZ(spin))
    // Out of the hole: fast at first, slower and slower until the whole name is in the picture. At the end the plate is
    // held up close, then drops.
    const close = t < TURN ? name - 0.034 * part(t, NAME - 40, SWING + 200) + (near - name) * (1 - part(t, 0, NAME)) ** 2.5 : held + Math.log(1 - drop * (1 - 1 / 1.24))
    const camera = k > 0 ? eye(t) : far / Math.exp(close)
    let R = Math.exp(close), aside = 0
    if (k > 0) {
      const [left, right] = span(pose, camera)
      R = Math.exp(close + (Math.log((w * fill(t)) / (right - left)) - close) * k)
      aside = -((left + right) / 2) * R * k
    }
    R *= 1 + 0.028 * jolt
    return {
      x: w / 2 + aside, y: y(t) + 9 * jolt, R, turn, camera,
      key: sun(t),
      lift: 1 - drop,
      shade: part(t, LAND - 190, LAND - 10),
      sheen: t < SLAM ? -1.7 + 3.4 * inOut(part(t, NAME - 60, SWING + 70)) : -3,
      name: !today, bore: 1,
      bar: { at: [turn[6] * half * k, turn[7] * half * k, turn[8] * half * k], gaps, half, fuel: [level(t), 0.3 * knock(t, SLAM, 150, 260)] },
      dark: dark(t),
    }
  }
}
/** The lamp swings over the steel as you come out of the hole and stops where Home has it. */
function sun(t: number): [number, number, number] {
  const a = 2.21 + 2.3 * (1 - out(part(t, 0, NAME)))
  return [Math.cos(a) * 0.772, Math.sin(a) * 0.772, 0.64]
}
