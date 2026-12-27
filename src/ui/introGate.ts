import { LAND, TOP } from './introFilm'
import { cutFilm, plateReady, playFilm, settlePlate, threadFilm } from './plateEngine'
import { drawn, filmOver, filmSoon, plateWorks, pourSmoke } from './plateGL'
import { PICTURES } from './smokeShader'

/* The launch film on the page. What it looks like is ui/introFilm.ts; Home's plate engine plays it on Home's own canvas,
   over Home's own light, which a black sheet (.intro) keeps dark. The rest of the page waits, already drawn (index.css),
   and comes in as the plate lands. */

// Hold the page's counters, word and water until the plate has landed on Today.
let queue: (() => void)[] | null = null

/** Runs `f` now, or when the intro releases the page (`later` ms after that). Returns a cancel function. */
export function afterIntro(f: () => void, later = 0): () => void {
  if (!queue) { f(); return () => {} }
  let timer = 0
  const run = later ? () => { timer = window.setTimeout(f, later) } : f
  queue.push(run)
  return () => { window.clearTimeout(timer); if (queue) queue = queue.filter((x) => x !== run) }
}

/** True while the launch intro is still holding the page. */
export function introRunning(): boolean {
  return queue !== null
}

function flush() {
  const q = queue ?? []
  queue = null
  q.forEach((f) => f())
}

const layer = (name: string) => {
  const el = document.createElement('div')
  el.className = name
  el.setAttribute('aria-hidden', 'true')
  return document.body.appendChild(el)
}

/** Has the chalk of the hits (public/smoke) unpacked in the background, from the moment the app opens. `pour` hands the graphics
 *  card the next picture that is ready, one a call. */
function unpackChalk() {
  const ready: { i: number | 'm'; grey: Uint8Array<ArrayBuffer> }[] = []
  let worker: Worker | null = null, failed = false
  const fail = () => { failed = true; stop() }
  const stop = () => { worker?.terminate(); worker = null; ready.length = 0 }
  if (typeof OffscreenCanvas === 'undefined') failed = true
  else try {
    worker = new Worker(new URL('./chalk.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (e) => { if (e.data) ready.push(e.data); else fail() }
    worker.onerror = fail
    worker.postMessage({ base: import.meta.env.BASE_URL, names: ['m', ...Array(PICTURES).keys()] })
  } catch { failed = true }
  return { stop, failed: () => failed, pour: () => { const next = ready.shift(); if (next) pourSmoke(next.i, next.grey) } }
}

/** Cold start only: main.tsx runs once per launch, so this plays after the app was fully closed,
 *  not when it comes back from the background. Off when the phone has Reduce Motion on, or can't draw the plate. */
export function mountIntro() {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || !plateWorks()) return
  const root = document.documentElement
  filmSoon()
  const chalk = unpackChalk()
  queue = []
  root.dataset.intro = 'film'
  const veil = layer('intro'), skip = layer('intro-skip')
  let frame = 0, over = false
  /** Off the page. Before the plate has landed, that puts it straight in its place. */
  const finish = () => {
    if (over) return
    over = true
    cancelAnimationFrame(frame)
    chalk.stop()
    settlePlate()
    if (queue) flush()
    filmOver()
    veil.remove()
    skip.remove()
    delete root.dataset.intro
  }
  const land = () => {
    root.dataset.intro = 'reveal'
    skip.remove()
    veil.style.opacity = '0'
    flush()
    arrive()
    // The page goes back to normal once nothing moves any more.
    window.setTimeout(finish, 1500)
  }

  // The name's picture; without it there is no film.
  const name = new Image()
  let ready = false
  name.src = `${import.meta.env.BASE_URL}name.webp`
  name.decode().then(() => { ready = true }, finish)
  /** The chalk of the hits, for a phone that can't unpack it in the background: one picture a frame while the name is on screen.
   *  The film never waits for it, and goes on without it. */
  const smoke = async () => {
    const get = async (i: number | 'm') => {
      const picture = new Image()
      picture.src = `${import.meta.env.BASE_URL}smoke/${i}.webp`
      await picture.decode()
      return picture
    }
    const all = (['m', ...Array(PICTURES).keys()] as const).map((i, n) => ({ i, n, picture: null as Promise<HTMLImageElement> | null }))
    for (const one of all) {
      // Three ahead: the next is always ready, and the phone is never busy with all of them at once.
      for (const next of all.slice(one.n, one.n + 3)) { next.picture ??= get(next.i); next.picture.catch(() => {}) }
      const picture = await one.picture!
      await new Promise((go) => requestAnimationFrame(go))
      if (over) return
      pourSmoke(one.i, picture)
    }
  }

  // It starts when Today is on the page, the graphics card has drawn everything once and the phone is calm (three frames
  // in a row on time), so nothing gets in its way. Until then the screen is black, which is also how the film begins.
  let done: (() => boolean) | null = null, waited = 0, calm = 0, last = 0
  const start = (time: number) => {
    frame = requestAnimationFrame(start)
    calm = time - last < 25 ? calm + 1 : 0
    last = time
    if (!done) {
      if (!ready || !plateReady()) return
      if (!threadFilm(name)) { finish(); return }
      done = drawn()
      waited = time
    } else if ((done() && calm > 2) || time - waited > 600) {
      cancelAnimationFrame(frame)
      window.clearTimeout(timeout)
      window.setTimeout(() => { if (root.dataset.intro !== 'reveal') finish() }, LAND * 2)
      window.setTimeout(() => { if (chalk.failed()) smoke().catch(() => {}) }, 350)
      let lit = false
      // At once, also from the Home Screen: by now iOS has taken its own launch screen away.
      playFilm((dark, t) => {
        veil.style.opacity = Math.min(0.99, dark).toFixed(3)
        chalk.pour()
        // The strip under the clock comes up with the room (today.css).
        if (!lit && t > TOP) { lit = true; root.dataset.intro = 'light' }
      }, land)
    }
  }
  frame = requestAnimationFrame(start)
  const timeout = window.setTimeout(finish, 5200)
  skip.addEventListener('pointerdown', cutFilm)
}

/** The page comes in around the plate, pushed outwards as it lands; the big word drops in by itself (ui/DayWord.tsx).
 *  Individual translate leaves the tab bar's centring transform intact. */
function arrive() {
  // The page is on screen from here on, so its own fade-in (.screen, index.css) must not play again when the intro ends.
  const page = document.querySelector<HTMLElement>('.screen')
  if (page) page.style.animationDuration = '0s'
  const enter = (selector: string, from: number, delay: number) => {
    document.querySelectorAll(selector).forEach((el) => el.animate([
      { opacity: 0, translate: `0 ${from}px` }, { opacity: 1, translate: '0 0' },
    ], { duration: 540, delay, easing: 'cubic-bezier(0.2, 1.42, 0.36, 1)', fill: 'backwards' }))
  }
  enter('.hm-kick, .hm-day, .hm-word svg', 26, 0)
  enter('.hm .td-report', 26, 50)
  enter('.hm-water', -34, 0)
  enter('.hm .dayview', -38, 50)
  enter('.hm .hm-week', -42, 100)
  enter('.app > .tabs', 40, 90)
}
