import { createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { Intro } from './Intro'
import { plateWorks } from './plateEngine'

// Hold the page's counters, word and water until the plate has landed on Today.
let queue: (() => void)[] | null = null

/** Runs `f` now, or when the intro releases the page. Returns a cancel function. */
export function afterIntro(f: () => void): () => void {
  if (!queue) { f(); return () => {} }
  queue.push(f)
  return () => { if (queue) queue = queue.filter((x) => x !== f) }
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

/** Cold start only: main.tsx runs once per launch, so this plays after the app was fully closed,
 *  not when it comes back from the background. Off when the phone has Reduce Motion on, or can't draw the plate. */
export function mountIntro() {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || !plateWorks()) return
  queue = []
  document.documentElement.dataset.intro = 'build'
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  let done = false
  const finish = () => {
    if (done) return
    done = true
    if (queue) flush()
    delete document.documentElement.dataset.intro
    root.unmount()
    host.remove()
  }
  const land = () => {
    document.documentElement.dataset.intro = 'reveal'
    flush()
  }
  root.render(createElement(Intro, { onLand: land, onDone: finish }))
}
