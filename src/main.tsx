import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import './index.css'
import './today.css'
import './train.css'
import './add.css'
import './settings.css'
import './day.css'
import './report.css'
import App from './App'
import { CrashScreen } from './ui/CrashScreen'
import { feelButtons } from './ui/haptic'
import { mountIntro } from './ui/introGate'
import { ensureSeeded } from './db/db'
import { ensureWeek, getSettings, syncRestDays } from './db/repo'
import { setWake, todayKey } from './logic/dates'
import { START } from './logic/day'
import { weekOf } from './logic/schedule'

// Ask the browser not to evict our data under storage pressure (granted for Home Screen apps on iOS).
navigator.storage?.persist?.().catch(() => {})

// Home Screen app (iOS): mark it so full-screen layers reach the real bottom edge (see --lift in index.css).
const standalone = (navigator as Navigator & { standalone?: boolean }).standalone === true || window.matchMedia('(display-mode: standalone)').matches
if (standalone) document.documentElement.dataset.standalone = ''

// Cold start only: this file runs once per launch, so the intro plays after the app was fully closed, not when it comes back from the background.
mountIntro()
feelButtons()

// Rows and buttons look pressed only for a real tap: once the finger moves (a scroll), the pressed look is dropped, like iOS lists.
{
  let x0 = 0, y0 = 0
  const root = document.documentElement
  addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; root.classList.remove('scrolling') }, { passive: true })
  addEventListener('touchmove', (e) => {
    const t = e.touches[0]
    if (Math.abs(t.clientX - x0) > 6 || Math.abs(t.clientY - y0) > 6) root.classList.add('scrolling')
  }, { passive: true })
  addEventListener('touchend', () => root.classList.remove('scrolling'), { passive: true })
}

// The keyboard, one way for the whole app (Home Screen app and Safari alike). While it is up (html[data-kb], touch devices):
// - every full-screen layer (page, background, sheets) ends exactly at the top of the keyboard
//   (--vvt/--vvh, index.css), so nothing is drawn behind it and every keyboard sits on the same plain colour;
// - the Add button rides just above the keyboard, the tab bar and other bottom bars step aside;
// - the field being typed in is scrolled into the middle of what is left visible. iOS does this only for the page
//   itself, which never scrolls here, so on its own it leaves fields under the keyboard or pushed off the top.
{
  const root = document.documentElement
  const touch = window.matchMedia('(pointer: coarse)')
  // Inputs that open a picker or nothing at all, not the keyboard.
  const noKeyboard = new Set(['checkbox', 'radio', 'range', 'button', 'submit', 'reset', 'file', 'color', 'image', 'hidden', 'date', 'time', 'datetime-local', 'month', 'week'])
  const typing = (el: Element | null): el is HTMLElement =>
    el instanceof HTMLTextAreaElement || (el instanceof HTMLElement && el.isContentEditable) ||
    (el instanceof HTMLInputElement && !noKeyboard.has(el.type) && !el.hasAttribute('switch'))
  const up = () => 'kb' in root.dataset
  const vv = window.visualViewport

  // The part of the screen the keyboard leaves, placed like every keyboard layer in index.css (--vvt/--vvh). Measuring
  // this box, not visualViewport, keeps the numbers in the same frame as the layers: in the Home Screen app iOS also
  // scrolls the page itself a little, which visualViewport doesn't count. Its padding is the clock strip at the top.
  const probe = document.createElement('div')
  probe.style.cssText = 'position:fixed;left:0;width:0;top:var(--vvt,0px);height:var(--vvh,100%);box-sizing:border-box;padding-top:env(safe-area-inset-top);visibility:hidden;pointer-events:none'
  document.body.append(probe)

  const scrollParent = (el: Element): HTMLElement | null => {
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const oy = getComputedStyle(p).overflowY
      if ((oy === 'auto' || oy === 'scroll') && p.scrollHeight > p.clientHeight + 1) return p
    }
    return null
  }
  // Scroll the focused field into the middle of the visible part of its scroll area (below the clock, above the
  // keyboard and the Add button). A field taller than that space (a long note) shows its end, where the caret is.
  // Where the page was before it moved for the keyboard: it goes back there when the keyboard closes, unless it moved since.
  let lifted: { sc: HTMLElement; was: number; at: number } | null = null
  // On the Add food pages what is on the page glides to its new place instead of jumping there.
  let gliding: Animation[] = []
  const slide = (by: number, ms: number, easing: string) => {
    if (root.dataset.world !== 'add' || Math.abs(by) < 1 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    for (const a of gliding) a.cancel()
    const mine = (gliding = [...document.querySelectorAll('.addpage > :not(.add-cover):not(.fa-kb)')].map((el) => el.animate([{ translate: `0 ${by}px` }, { translate: '0 0' }], { duration: ms, easing })))
    void Promise.allSettled(mine.map((a) => a.finished)).then(() => { if (gliding === mine) { gliding = []; if (up()) reveal() } })
  }
  const reveal = () => {
    if (gliding.length) return
    const el = document.activeElement
    if (!vv || !up() || !typing(el)) return
    const sc = scrollParent(el)
    if (!sc) return
    const box = sc.getBoundingClientRect(), vis = probe.getBoundingClientRect()
    const top = Math.max(box.top, vis.top + parseFloat(getComputedStyle(probe).paddingTop)) + 12
    let bottom = Math.min(box.bottom, vis.bottom) - 12
    const dock = document.querySelector('.add-dock')
    if (dock && !sc.closest('.wd-backdrop')) bottom = Math.min(bottom, dock.getBoundingClientRect().top - 8, vis.bottom - (dock as HTMLElement).offsetHeight - 8)
    const r = el.getBoundingClientRect()
    if (r.top >= top && r.bottom <= bottom) return
    const was = lifted?.sc === sc ? lifted.was : sc.scrollTop
    const before = sc.scrollTop
    sc.scrollTop += r.height > bottom - top ? r.bottom - bottom : (r.top + r.bottom) / 2 - (top + bottom) / 2
    lifted = { sc, was, at: sc.scrollTop }
    slide(sc.scrollTop - before, 320, 'cubic-bezier(0.2, 0.8, 0.3, 1)')
  }
  let frame = 0
  const later = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(reveal) }

  const sync = () => {
    if (touch.matches && typing(document.activeElement)) root.dataset.kb = ''
    else if (up()) {
      const back = lifted && Math.abs(lifted.sc.scrollTop - lifted.at) < 2 ? lifted : null
      const sc = lifted?.sc, before = sc?.scrollTop ?? 0
      lifted = null
      delete root.dataset.kb
      if (back) back.sc.scrollTop = back.was
      if (sc) slide(sc.scrollTop - before, 420, 'cubic-bezier(0.5, 0, 0.3, 1)')
      // Keyboard gone: iOS can leave the screen panned up by the keyboard's height (a black band at the bottom until the
      // next scroll, which then makes everything jump). The page itself never scrolls, so put it straight back.
      window.scrollTo(0, 0)
    }
  }
  // The part of the screen the keyboard leaves visible (index.css, --vvh/--vvt).
  const fit = () => {
    if (!vv) return
    root.style.setProperty('--vvh', `${vv.height}px`)
    root.style.setProperty('--vvt', `${vv.offsetTop}px`)
  }
  vv?.addEventListener('resize', () => { fit(); later() })
  vv?.addEventListener('scroll', fit)
  fit()
  addEventListener('focusin', () => {
    sync()
    // Moving between fields with the keyboard's arrows doesn't resize anything, so reveal once the move has settled.
    setTimeout(later, 300)
  })
  // focusout fires before focus moves to the next field, so check once focus has settled.
  addEventListener('focusout', () => setTimeout(sync, 0))
  // A note that grows while typing keeps its last line in view.
  addEventListener('input', (e) => { if (e.target instanceof HTMLTextAreaElement) later() })
}

// A drag that can't scroll anything doesn't move the screen: on a bottom sheet (and the dim area behind
// it), and anywhere while the keyboard is up. iOS otherwise pans the whole screen and the layers slide under the
// keyboard until --vvt catches up. Lists and sheets still scroll inside themselves up to their ends, and
// sideways drags (chips, swipes) are left alone.
{
  const root = document.documentElement
  let lastX = 0, lastY = 0
  addEventListener('touchstart', (e) => { lastX = e.touches[0]?.clientX ?? 0; lastY = e.touches[0]?.clientY ?? 0 }, { passive: true })
  addEventListener('touchmove', (e) => {
    const t = e.target as Element
    const back = t.closest?.('.wd-backdrop') ?? ('kb' in root.dataset ? document.body : null)
    if (!back || e.touches.length !== 1) return
    const x = e.touches[0].clientX, y = e.touches[0].clientY, dx = x - lastX, dy = y - lastY
    lastX = x
    lastY = y
    if (Math.abs(dx) > Math.abs(dy)) return
    for (let el: Element | null = t; el && el !== back; el = el.parentElement) {
      const oy = getComputedStyle(el).overflowY
      if ((oy === 'auto' || oy === 'scroll') && el.scrollHeight > el.clientHeight + 1) {
        const atTop = el.scrollTop <= 0, atEnd = el.scrollTop + el.clientHeight >= el.scrollHeight - 1
        if ((dy > 0 && !atTop) || (dy < 0 && !atEnd)) return
      }
    }
    e.preventDefault()
  }, { passive: false })
}

// It's an app, not a web page: no pinch zoom and no double-tap zoom anywhere.
// iOS ignores user-scalable=no, so its pinch gesture events are cancelled here; the photo cropper uses
// pointer events for its own pinch, which this doesn't touch.
for (const g of ['gesturestart', 'gesturechange', 'gestureend']) addEventListener(g, (e) => e.preventDefault(), { passive: false })
addEventListener('touchmove', (e) => { if (e.touches.length > 1 && !(e.target as Element).closest?.('.pc-stage')) e.preventDefault() }, { passive: false })

// Offline support: the service worker caches the app so it opens with no connection.
registerSW({ immediate: true })

const root = createRoot(document.getElementById('root')!)
ensureSeeded()
  // When your day starts, before anything asks what today is (App.tsx keeps it up to date).
  .then(async () => setWake((await getSettings()).life?.wake ?? START.wake))
  // Food rest days follow the training plan, then this week's schedule is created so Today's training/rest day follows it.
  .then(() => syncRestDays(todayKey()))
  .then(() => ensureWeek(weekOf(todayKey()), todayKey()))
  .catch((err) => console.error('Seeding failed', err))
  .finally(() => {
    root.render(
      <StrictMode>
        <CrashScreen>
          <App />
        </CrashScreen>
      </StrictMode>,
    )
  })
