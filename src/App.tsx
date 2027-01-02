import { useLiveQuery } from 'dexie-react-hooks'
import { Fragment, useEffect, useInsertionEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { getSettings, landPicked, logFoodAt } from './db/repo'
import { setWake, todayKey } from './logic/dates'
import { START } from './logic/day'
import { Today } from './screens/Today'
import { Day } from './screens/Day'
import { Report } from './screens/Report'
import { Settings } from './screens/Settings'
import { AddFood } from './screens/AddFood'
import { Train } from './screens/Train'
import { dialReady } from './ui/dialEngine'
import { foodReady } from './ui/foodEngine'
import { KeepFoods } from './ui/foodList'
import { enterPage } from './ui/haptic'
import { afterIntro } from './ui/introGate'
import { Missed } from './ui/Missed'
import { rollAway } from './ui/plateEngine'
import { foodPlateSoon } from './ui/plateGL'
import { UndoPill } from './ui/UndoPill'
import { IconPlus, IconSettings, IconToday, IconTrain, IconDay } from './ui/icons'
import { afterBubble, useTabBubble } from './ui/tabBubble'
import { scroller, scrollToTop } from './ui/scroller'
import { Stage } from './ui/Stage'
import { travel, type Page } from './ui/travel'

type Tab = 'today' | 'week' | 'train' | 'settings'
const TABS: { id: Tab; label: string; icon: ReactNode }[] = [
  { id: 'today', label: 'Today', icon: <IconToday /> },
  { id: 'week', label: 'My day', icon: <IconDay /> },
  { id: 'train', label: 'Train', icon: <IconTrain /> },
  { id: 'settings', label: 'Settings', icon: <IconSettings /> },
]

/** Set once the first questions have come up by themselves; after that they wait on My day. */
const ASKED = 'rf-day-asked'

/** Keeps "today" correct if the app stays open into the next day, is resumed then, or you change when you get up. */
function useToday(): string {
  const [today, setToday] = useState(todayKey())
  const wake = useLiveQuery(async () => (await getSettings()).life?.wake ?? START.wake)
  useEffect(() => {
    if (wake === undefined) return // still reading: main.tsx has set it
    setWake(wake)
    setToday(todayKey())
  }, [wake])
  useEffect(() => {
    const tick = () => setToday(todayKey())
    const id = window.setInterval(tick, 60_000)
    document.addEventListener('visibilitychange', tick)
    return () => { window.clearInterval(id); document.removeEventListener('visibilitychange', tick) }
  }, [])
  return today
}

export default function App() {
  const today = useToday()
  // Heavier weights picked in a workout that ended early.
  useEffect(() => { void landPicked(today) }, [today])
  const [tab, setTab] = useState<Tab>('today')
  const [date, setDate] = useState(today)
  const [adding, setAdding] = useState(false)
  const [addTabs, setAddTabs] = useState(true) // Add food opens on its list, which keeps the bar
  // The weekly report: opened from My day or from Home; any tab change closes it.
  const [report, setReport] = useState(false)
  const [seenToday, setSeenToday] = useState(today)
  if (seenToday !== today) {
    // Day rolled over while the app was open: jump to the new day.
    setSeenToday(today)
    setDate(today)
  }

  const openAdd = (at?: number) => {
    logFoodAt(at ?? null)
    // Only Today shows which day you're on, so from any other tab food always goes to today.
    if (tab !== 'today') setDate(today)
    // Settings and Train have no food day on screen, so come back to Today after adding.
    if (tab === 'settings' || tab === 'train') setTab('today')
    setAdding(true)
  }

  // The first time the app opens, the intro ends in the questions My day is made from: Home's plate rolls off, theirs rolls in.
  const [first, setFirst] = useState(() => !localStorage.getItem(ASKED))
  const free = useRef(true)
  useEffect(() => { free.current = tab === 'today' && !adding }, [tab, adding])
  useEffect(() => {
    if (!first) return
    let timer = 0
    const cancel = afterIntro(() => {
      timer = window.setTimeout(async () => {
        const answered = !!(await getSettings()).life
        // Already busy with something else: they come up next time.
        if (answered || free.current) localStorage.setItem(ASKED, '1')
        if (answered || !free.current) setFirst(false)
        else rollAway(() => { setTab('week'); setFirst(false) })
      }, 1300)
    })
    return () => { cancel(); window.clearTimeout(timer) }
  }, [first])

  // The numbers on Home have counted up by then, the water is still, and nothing moves. The first questions need it sooner.
  const [soon] = useState(first)
  // Then Add food's plate and list, one at a time and never while the bubble is moving.
  const [keep, setKeep] = useState(false)
  useEffect(() => {
    let timer = 0, still = () => {}
    const next = (f: () => void, ms: number) => { timer = window.setTimeout(() => { still = afterBubble(f) }, ms) }
    const cancel = afterIntro(() => {
      timer = window.setTimeout(() => {
        dialReady()
        foodPlateSoon()
        next(() => { setKeep(true); next(foodReady, 400) }, 400)
      }, soon ? 1100 : 2800)
    })
    return () => { cancel(); still(); window.clearTimeout(timer) }
  }, [soon])

  // Like an iOS tab bar: a new screen opens at its top, not where the last one was scrolled to.
  useEffect(() => { scrollToTop() }, [tab, adding, report])

  // Content that has scrolled up fades out under the clock (.scroller.under, index.css).
  useEffect(() => {
    const s = scroller()
    if (!s) return
    const look = () => s.classList.toggle('under', s.scrollTop > 0)
    look()
    s.addEventListener('scroll', look, { passive: true })
    return () => s.removeEventListener('scroll', look)
  }, [])

  // The plate goes along to the page you open (ui/travel.ts): after the old page is gone, before the new one is set up.
  const page: Page = adding ? 'add' : tab === 'week' && report ? 'report' : tab, lastPage = useRef(page)
  useInsertionEffect(() => {
    if (lastPage.current !== page) travel(lastPage.current, page)
    lastPage.current = page
  }, [page])

  // And its own feel (ui/feels.ts).
  useLayoutEffect(() => { enterPage(adding ? 'add' : tab === 'week' ? (report ? 'report' : 'day') : tab) }, [adding, tab, report])

  // Each tab has its own colour world (see index.css); on <html> so sheets and panels follow too.
  useEffect(() => { document.documentElement.dataset.world = adding ? 'add' : tab === 'week' && !report ? 'settings' : tab }, [adding, tab, report])

  // Add food's list has no plate, so no pool of light; its plates bring their own (ui/foodEngine.ts).
  useLayoutEffect(() => {
    const pool = adding ? document.querySelector<HTMLElement>('.stage-pool') : null
    if (!pool) return
    pool.style.opacity = '0'
    return () => { pool.style.opacity = '' }
  }, [adding])

  // The tab bar. On Add food's list it stays up with the bubble behind the + (you're adding); a tab takes you there.
  const go = (t: Tab) => { logFoodAt(null); if (t === tab && !adding) window.dispatchEvent(new Event('rf-again')); setAdding(false); setReport(false); setTab(t) }
  // Slide a finger along the bar and let go: open the tab under it (slot 2 is the +).
  const slot = adding ? 2 : [0, 1, 3, 4][TABS.findIndex((t) => t.id === tab)] ?? 0
  const navRef = useTabBubble(slot, (slot) => {
    if (slot === 2) { if (!adding) openAdd(); return }
    go(TABS[slot > 2 ? slot - 1 : slot].id)
  })
  const tabBar = (
    <>
      <div className="aurora tabs-edge" aria-hidden="true"><div className="edge-strip"><div className="aurora edge-page"><Stage /></div></div></div>
      <nav ref={navRef} className="tabs" aria-label="Sections" style={{ '--slot': slot } as CSSProperties}>
        {TABS.map((t, i) => (
          <Fragment key={t.id}>
            {i === 2 && (
              <button onClick={adding ? undefined : () => openAdd()} aria-label="Add food" aria-current={adding ? 'page' : undefined}><IconPlus /></button>
            )}
            <button aria-current={!adding && tab === t.id ? 'page' : undefined} onClick={() => go(t.id)}>
              {t.icon}
              <span>{t.label}</span>
            </button>
          </Fragment>
        ))}
      </nav>
    </>
  )

  // One frame for every page: Add food only changes what's inside it, so the lights and the bar stay up and the bubble never
  // waits for them to be built again.
  return (
    <><div className="app">
      <div className="aurora" aria-hidden="true"><Stage /><div className="stage"><i className="stage-pool" /></div></div>
      <div className="scroller">
        {adding ? <AddFood date={date} today={today} onClose={() => { logFoodAt(null); setAdding(false); setAddTabs(true) }} onTabs={setAddTabs} /> : <>
          {/* Keeps the pages clear of the status bar; each page's own masthead is its title. */}
          <header className="appbar" />
          <main key={report && tab === 'week' ? 'report' : tab} className="screen">
            {tab === 'today' && <Today date={date} today={today} onDateChange={setDate} onOpenReport={() => { setAdding(false); setTab('week'); setReport(true); scrollToTop() }} />}
            {tab === 'week' && (report
              ? <Report today={today} onClose={() => setReport(false)} />
              : <Day onTrain={() => setTab('train')} onAdd={openAdd} onReport={() => { setReport(true); scrollToTop() }} />)}
            {tab === 'train' && <Train today={today} />}
            {tab === 'settings' && (
              <Settings today={today} onOpenFoods={() => { setDate(today); setAdding(true) }} />
            )}
          </main>
        </>}
      </div>
      {(!adding || addTabs) && tabBar}
    </div>{keep && !adding && <KeepFoods date={tab === 'today' ? date : today} today={today} />}<UndoPill /><Missed today={today} canAsk={!first && !adding && (tab === 'today' || tab === 'train')} /></>
  )
}
