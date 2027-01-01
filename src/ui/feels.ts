/* What everything in the app feels like, all in one place. A beat is [when, intensity, sharpness, length]: seconds, 0 to 1, 0 to 1
   (0 = a dull thump, 1 = a crisp click), seconds (0 = one knock). `fade` turns the whole thing up and down over time. */

export type Beat = [when: number, intensity: number, sharpness: number, length: number]
export interface Pattern { beats: Beat[]; fade?: [when: number, strength: number][] }

/** Each page is made of something, and everything you touch on it feels like that. */
export type Page = 'today' | 'day' | 'add' | 'train' | 'settings' | 'report'
/** tap: a button. tick: a number's step. set: done, saved, logged. enter: the page opens. */
export type Touch = 'tap' | 'tick' | 'set' | 'enter'

const p = (beats: Beat[], fade?: Pattern['fade']): Pattern => ({ beats, fade })

export const PAGES: Record<Page, Record<Touch, Pattern>> = {
  // Rubber: a loaded plate set down on a gym floor, with its small bounce.
  today: {
    tap: p([[0, 0.8, 0.2, 0]]),
    tick: p([[0, 0.6, 0.3, 0]]),
    set: p([[0, 1, 0.15, 0], [0, 0.6, 0.05, 0.1]], [[0, 1], [0.1, 0]]),
    enter: p([[0, 1, 0.12, 0], [0, 0.7, 0.05, 0.14], [0.15, 0.5, 0.2, 0]], [[0, 1], [0.14, 0.5], [0.16, 0.8]]),
  },
  // A clock: tick, tock.
  day: {
    tap: p([[0, 0.7, 1, 0]]),
    tick: p([[0, 0.55, 1, 0]]),
    set: p([[0, 0.8, 1, 0], [0.11, 1, 0.6, 0]]),
    enter: p([[0, 0.75, 1, 0], [0.14, 0.9, 0.55, 0], [0.28, 0.5, 1, 0]]),
  },
  // A dish: soft, with a light clink of china.
  add: {
    tap: p([[0, 0.6, 0.55, 0]]),
    tick: p([[0, 0.5, 0.7, 0]]),
    set: p([[0, 0.8, 0.2, 0], [0.06, 0.6, 0.9, 0], [0.12, 0.35, 1, 0]]),
    enter: p([[0, 0.5, 0.1, 0.13], [0.13, 0.75, 0.85, 0], [0.19, 0.35, 1, 0]], [[0, 0.3], [0.12, 1]]),
  },
  // Iron: plates going home on a bar.
  train: {
    tap: p([[0, 0.9, 0.45, 0]]),
    tick: p([[0, 0.75, 0.5, 0]]),
    set: p([[0, 1, 0.3, 0], [0.012, 1, 0.6, 0], [0, 0.9, 0.1, 0.16], [0.075, 0.7, 0.5, 0]], [[0, 1], [0.08, 0.9], [0.16, 0]]),
    enter: p([[0, 1, 0.55, 0], [0.085, 1, 0.3, 0], [0.085, 0.8, 0.1, 0.15]], [[0, 1], [0.12, 1], [0.235, 0]]),
  },
  // A ratchet: teeth, then it locks.
  settings: {
    tap: p([[0, 0.8, 0.75, 0]]),
    tick: p([[0, 0.65, 0.8, 0]]),
    set: p([[0, 0.6, 0.85, 0], [0.04, 0.75, 0.8, 0], [0.1, 1, 0.4, 0]]),
    enter: p([[0, 0.55, 0.9, 0], [0.035, 0.65, 0.85, 0], [0.08, 0.75, 0.8, 0], [0.145, 1, 0.45, 0]]),
  },
  // Paper: a page turned and laid flat.
  report: {
    tap: p([[0, 0.55, 0.35, 0]]),
    tick: p([[0, 0.45, 0.45, 0]]),
    set: p([[0, 0.45, 0.5, 0.1], [0.11, 0.8, 0.3, 0]], [[0, 0.4], [0.1, 1]]),
    enter: p([[0, 0.5, 0.55, 0.18], [0.19, 0.8, 0.25, 0]], [[0, 0.2], [0.1, 1], [0.17, 0.5], [0.19, 1]]),
  },
}

/** The same on every page. */
export const SHARED = {
  /** The Settings wheel comes to rest. */
  settle: p([[0, 1, 0.3, 0], [0.018, 1, 0.1, 0], [0, 0.8, 0.05, 0.14]], [[0, 1], [0.14, 0]]),
  /** A plate that rolled comes to rest in its place, and rocks once. */
  seat: p([[0, 0.9, 0.2, 0], [0, 0.5, 0.05, 0.08], [0.09, 0.4, 0.3, 0]]),
  /** A plate turns over. */
  turn: p([[0, 0.45, 0.25, 0.16], [0.19, 0.8, 0.35, 0]], [[0, 0.3], [0.1, 1], [0.16, 0.5], [0.19, 1]]),
  /** A food lands on the plate. */
  drop: p([[0, 0.7, 0.35, 0], [0.05, 0.35, 0.8, 0]]),
  /** Water goes in. */
  pour: p([[0, 0.55, 0.3, 0.34], [0.36, 0.8, 0.15, 0]], [[0, 0.15], [0.3, 1]]),
  /** Weight lands on a plate. */
  thud: p([[0, 1, 0.15, 0], [0.015, 1, 0.4, 0], [0, 1, 0.05, 0.2]], [[0, 1], [0.08, 0.8], [0.2, 0]]),
  /** A set that reached the reps that move you up. */
  best: p([[0, 1, 0.3, 0], [0.012, 1, 0.6, 0], [0, 1, 0.1, 0.3], [0.11, 1, 0.45, 0], [0.22, 1, 0.6, 0]], [[0, 1], [0.22, 1], [0.3, 0]]),
  /** The last three seconds of a rest, one each. */
  count: p([[0, 0.8, 0.9, 0]]),
  /** The rest is over: get up. */
  go: p([[0, 1, 0.5, 0], [0.12, 1, 0.5, 0], [0.24, 1, 0.3, 0], [0.24, 1, 0.15, 0.25]], [[0, 1], [0.3, 1], [0.49, 0]]),
  /** The whole workout is done. */
  win: p([[0, 1, 0.2, 0], [0, 1, 0.05, 0.2], [0.24, 0.7, 0.5, 0], [0.36, 0.85, 0.6, 0], [0.48, 1, 0.7, 0], [0.48, 0.9, 0.3, 0.35]], [[0, 1], [0.1, 0.7], [0.24, 1], [0.55, 1], [0.83, 0]]),
  /** Something is taken away. */
  warn: p([[0, 0.9, 0.5, 0], [0.1, 0.6, 0.2, 0], [0.1, 0.5, 0.05, 0.16]], [[0, 1], [0.12, 1], [0.26, 0]]),
  on: p([[0, 0.5, 0.5, 0], [0.07, 0.9, 0.7, 0]]),
  off: p([[0, 0.8, 0.5, 0], [0.07, 0.4, 0.2, 0]]),
  undo: p([[0, 0.5, 0.3, 0.14], [0.15, 0.85, 0.5, 0]], [[0, 1], [0.13, 0.2], [0.15, 1]]),
  /** The AI is looking: a slow breath. */
  think: p([[0, 0.35, 0.05, 0.5]], [[0, 0], [0.22, 1], [0.5, 0]]),
  // The launch film (ui/introFilm.ts). The plate swings round and the strain builds, the iron chatters, the hit, and the landing.
  wind: p([[0, 0.6, 0.08, 0.3]], [[0, 0], [0.3, 1]]),
  clink: p([[0, 0.55, 0.9, 0]]),
  slam: p([
    [0, 1, 0.2, 0], [0.014, 1, 0.55, 0], [0.03, 1, 0.1, 0], [0, 1, 0.02, 0.75],
    [0.08, 1, 0.3, 0], [0.135, 1, 0.25, 0], [0.19, 0.85, 0.2, 0], [0.25, 0.7, 0.2, 0], [0.32, 0.55, 0.15, 0],
  ], [[0, 1], [0.2, 1], [0.38, 0.55], [0.75, 0]]),
  /** The plate hits the page, hops (230 ms) and comes down again. */
  land: p([[0, 1, 0.15, 0], [0.015, 1, 0.45, 0], [0, 1, 0.03, 0.2], [0.23, 0.8, 0.2, 0], [0.23, 0.5, 0.05, 0.12]], [[0, 1], [0.08, 0.9], [0.2, 0.2], [0.23, 1], [0.35, 0]]),
} satisfies Record<string, Pattern>

/** One click of the Settings wheel, `gap` ms after the last one: light and quick in a fast spin, a deep clunk as it slows. */
export function notch(gap: number): Pattern {
  const slow = Math.min(1, Math.max(0, (gap - 40) / 180))
  return p([[0, 0.9 + 0.1 * slow, 0.7 - 0.4 * slow, 0], [0.012, 0.35 + 0.65 * slow, 0.4 - 0.25 * slow, 0]])
}
