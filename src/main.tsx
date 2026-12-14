import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import './index.css'
import App from './App'
import { CrashScreen } from './ui/CrashScreen'
import { mountIntro } from './ui/introGate'
import { ensureSeeded } from './db/db'
import { ensureWeek, syncRestDays } from './db/repo'
import { todayKey } from './logic/dates'
import { weekOf } from './logic/schedule'

// Ask the browser not to evict our data under storage pressure (granted for Home Screen apps on iOS).
navigator.storage?.persist?.().catch(() => {})

// Home Screen app (iOS): mark it so the layout keeps content out of the band iOS blurs under the clock (see --band and .aurora-cover in index.css).
const standalone = (navigator as Navigator & { standalone?: boolean }).standalone === true || window.matchMedia('(display-mode: standalone)').matches
if (standalone) document.documentElement.dataset.standalone = ''

// Cold start only: this file runs once per launch, so the intro plays after the app was fully closed, not when it comes back from the background.
mountIntro()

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

// On-screen keyboard open (touch devices): html[data-kb] hides the floating tab bar and fades the bottom of the
// background into the page colour (index.css). iOS shifts fixed layers while scrolling with the keyboard up, and the
// gaps around its floating toolbar show the plain page colour, so the background would end in a hard line.
{
  const root = document.documentElement
  const touch = window.matchMedia('(pointer: coarse)')
  const noKeyboard = new Set(['checkbox', 'radio', 'range', 'button', 'submit', 'reset', 'file', 'color', 'image', 'hidden'])
  const typing = (el: Element | null) =>
    el instanceof HTMLTextAreaElement || (el instanceof HTMLElement && el.isContentEditable) ||
    (el instanceof HTMLInputElement && !noKeyboard.has(el.type) && !el.hasAttribute('switch'))
  const sync = () => {
    if (touch.matches && typing(document.activeElement)) root.dataset.kb = ''
    else if ('kb' in root.dataset) {
      delete root.dataset.kb
      // Keyboard gone: iOS can leave the screen panned up by the keyboard's height (a black band at the bottom until the
      // next scroll, which then makes everything jump). The page itself never scrolls, so put it straight back.
      window.scrollTo(0, 0)
    }
  }
  // The part of the screen the keyboard leaves visible, so bottom sheets can sit right above it (index.css, --vvh/--vvt).
  const vv = window.visualViewport
  const fit = () => {
    if (!vv) return
    root.style.setProperty('--vvh', `${vv.height}px`)
    root.style.setProperty('--vvt', `${vv.offsetTop}px`)
  }
  vv?.addEventListener('resize', fit)
  vv?.addEventListener('scroll', fit)
  fit()
  addEventListener('focusin', sync)
  // focusout fires before focus moves to the next field, so check once focus has settled.
  addEventListener('focusout', () => setTimeout(sync, 0))
}

// Bottom sheet or Settings panel open: a drag on it or on the dim area behind it doesn't move the page. With the keyboard up iOS
// otherwise pans the whole screen and the sheet slides under the keyboard until --vvt catches up.
// A sheet or panel taller than the screen still scrolls inside itself, up to its ends.
{
  let lastY = 0
  addEventListener('touchstart', (e) => { lastY = e.touches[0]?.clientY ?? 0 }, { passive: true })
  addEventListener('touchmove', (e) => {
    const t = e.target as Element
    const back = t.closest?.('.wd-backdrop, .st-scrim')
    if (!back || e.touches.length !== 1) return
    const y = e.touches[0].clientY, dy = y - lastY
    lastY = y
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
