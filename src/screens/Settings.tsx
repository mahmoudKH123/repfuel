import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { deleteWeight, logWeight, saveSettings } from '../db/repo'
import { hasTraining, parseBackup, restoreBackup } from '../db/backup'
import { backupFolder, hasBackupFolder } from '../ui/backupFolder'
import { shareBackup, useBackupStamp } from '../ui/backupStamp'
import { BACKUP_EVERY, backupAgo, daysBetween } from '../logic/backupDue'
import type { DayType, Macros, Settings as SettingsT } from '../db/types'
import { addDays, formatDay, toKey } from '../logic/dates'
import { weeklyWeights } from '../logic/weight'
import { kcalFromMacros } from '../logic/macros'
import { say } from '../logic/day'
import { DEFAULT_WEEK, WEEKDAYS, weekCount, weekOf } from '../logic/schedule'
import { fmtWeight } from '../logic/train'
import { recordUndo, undoable } from '../db/undo'
import { getPass, setPass } from '../logic/ai'
import { ACTIVITY, suggestedWaterMl, waterGoalMl } from '../logic/water'
import { useSettings } from '../ui/hooks'
import { AVATARS, Avatar, isPhoto } from '../ui/Avatar'
import { PhotoCrop } from '../ui/PhotoCrop'
import { prepPhoto, type Crop } from '../ui/photo'
import { haptic, hapticsOn, hasHaptics, setHaptics } from '../ui/haptic'
import { DayGlyph } from '../ui/icons'
import { NUM, WHOLE, WORD } from '../ui/keys'
import { SwitchLine, lessMotion } from '../ui/addParts'
import { scrollPage, scroller, scrollToTop } from '../ui/scroller'
import { onTapUp } from '../ui/tap'
import { catchKnob, click, holdKnob, knob, pull, rowAt, SPAN, spinKnob, thump, unpull } from '../ui/dialEngine'
import { SetPlate, seatStyle, useDial, usePlate, type Grab } from '../ui/SetPlate'
import { Choice, Go, Sides, Step, whole } from '../ui/setParts'
import { TrainingPages } from './SettingsTraining'
import { LIFE, LifePages, type LifeStep } from './DaySetup'

/* Settings: one black plate. On the list it stands half off the page, a knob that points at a row (spinning it only plays; a tap opens).
   Open a row and it rolls in and is that page's tool. Drawn by ui/dialEngine.ts. */

type PageId = 'life' | 'targets' | 'training' | 'weight' | 'ai' | 'backup' | 'me'
export interface Nav { id: PageId; day?: string; lift?: string }

const k = (v: number) => Math.round(v).toLocaleString('en-US')
const WORDS: Record<PageId, string> = { life: 'My day', targets: 'Targets', training: 'Training', weight: 'Weight', ai: 'AI', backup: 'Backup', me: 'Profile' }
const ICONS: Record<string, ReactNode> = {
  life: <DayGlyph />,
  targets: <path d="M12 3a9 9 0 1 0 9 9M12 7a5 5 0 1 0 5 5M12 11a1 1 0 1 0 1 1" />,
  training: <path d="M6.5 7v10M17.5 7v10M3.5 9.5v5M20.5 9.5v5M6.5 12h11" />,
  weight: <><rect x="3.5" y="4" width="17" height="16" rx="4" /><path d="M8.5 9.5a5 5 0 0 1 7 0L12 13" /></>,
  foods: <path d="M7 3v8a2 2 0 0 0 4 0V3M9 11v10M16 3c-1.7 0-3 2-3 5s1.3 4 3 4v9" />,
  ai: <><path d="M3.5 13.5h17a8.5 6.5 0 0 1-17 0z" /><path d="M9.5 21h5" /><path d="M11 2.8c.35 1.9 1 2.55 2.9 2.9-1.9.35-2.55 1-2.9 2.9-.35-1.9-1-2.55-2.9-2.9 1.9-.35 2.55-1 2.9-2.9z" fill="currentColor" strokeWidth={1.2} /></>,
  backup: <path d="M7 18a4.5 4.5 0 0 1-.5-9A6 6 0 0 1 18 8.5a4 4 0 0 1-.5 9.5M12 12v8M9 17l3 3 3-3" />,
}
/** The row the knob points at: the one you opened, or left it on, last. */
let lastRow = 0
/** The height the list can fill, from the masthead (113 px) to the note above the tab bar's fade (82 px). Measured once per screen height. */
let room = { screen: 0, list: 0 }
function listRoom() {
  if (room.screen !== window.innerHeight) {
    const bar = document.querySelector('.tabs')?.getBoundingClientRect().top ?? window.innerHeight - 92
    const clock = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--top')) || 0
    room = { screen: window.innerHeight, list: bar - clock - 113 - 82 }
  }
  return room.list
}

export function Settings({ today, onOpenFoods }: { today: string; onOpenFoods: () => void }) {
  const settings = useSettings()
  const week = weekOf(today)
  const latest = useLiveQuery(() => db.weights.orderBy('date').last(), [])
  const foodCount = useLiveQuery(() => db.foods.filter((f) => f.archived !== 1).count(), []) ?? 0
  const wp = useLiveQuery(() => db.weeks.get(week), [week])
  const sessions = useLiveQuery(() => db.sessions.where('date').between(week, addDays(week, 6), true, true).toArray(), [week]) ?? []
  const plan = useLiveQuery(() => db.plan.orderBy('order').toArray(), []) ?? []
  const [nav, setNav] = useState<Nav | null>(null)
  const [aim, setAim] = useState(lastRow)
  const caught = useRef(false)
  const face = useRef<HTMLButtonElement>(null), from = useRef<DOMRect | null>(null)
  const section = useRef<HTMLElement>(null)
  const name = settings.name || 'Mahmoud'

  const workouts = weekCount(wp, sessions, settings.trainingWeek)
  const rows: { id: PageId | 'foods'; title: string; value: string }[] = [
    { id: 'life', title: 'My day', value: settings.life ? `Wake up ${say(settings.life.wake)}` : 'Not set up yet' },
    { id: 'targets', title: 'Targets', value: `${k(settings.targets.training.kcal)} kcal` },
    { id: 'training', title: 'Training', value: `${workouts.done} of ${workouts.total} done` },
    { id: 'weight', title: 'Weight', value: latest ? `${fmtWeight(latest.kg)} kg` : 'Not logged' },
    { id: 'foods', title: 'My foods', value: `${foodCount} saved` },
    { id: 'ai', title: 'AI', value: getPass() ? 'Connected' : 'Set passcode' },
    { id: 'backup', title: 'Backup', value: backupAgo(today, useBackupStamp().last) },
  ]

  /* ---------- the knob ---------- */
  const width = scroller()?.clientWidth || window.innerWidth, space = listRoom()
  // The plate is as tall as the list, and leaves the rows at least 160 px beside it.
  const row = Math.max(46, Math.min(space / rows.length, Math.min(width * 0.58, width - 160) / SPAN(rows.length)))
  const lead = Math.max(0, (space - row * rows.length) / 2)
  const spot = knob(width, { at: aim, of: rows.length, row, lead })
  /** How far a row (or the line above it) reaches, `at` rows down: to the plate, or to the page's margin where there is none. */
  const reach = (at: number) => Math.min(width - 48, spot.x - 24 - Math.sqrt(Math.max(0, spot.R ** 2 - (lead + at * row - spot.y) ** 2)))
  const openRow = (i: number) => {
    lastRow = i
    setAim(i)
    const { id } = rows[i]
    if (id === 'foods') onOpenFoods(); else setNav({ id })
  }
  usePlate(nav ? null : { key: 'list', list: { at: aim, of: rows.length, row, lead } }, {
    grab: (g: Grab) => {
      // At once: the light moves in the same frame as the mark. One click per row it passes, and nothing more when it rests.
      const spin = () => spinKnob((i) => { haptic('notch'); flushSync(() => setAim(i)) }, (i) => { lastRow = i })
      if (g.phase === 'down') caught.current = catchKnob()
      // A touch that only stops it opens nothing.
      else if (g.phase === 'tap' && caught.current) spin()
      else if (g.phase === 'tap') {
        const i = Math.round((spot.y - lead - Math.cos(g.a * 2 * Math.PI) * g.r * spot.R) / row - 0.5)
        if (rows[i]) { haptic(); openRow(i) }
      } else if (g.phase === 'move') {
        holdKnob(g.da * 2 * Math.PI)
        const i = rowAt(rows.length)
        if (i !== aim) { haptic('notch'); setAim(i) }
      } else if (g.phase === 'up') spin()
    },
  })

  /* ---------- back: the arrow, Escape, the Settings icon, or a pull from the left edge ---------- */
  const back = () => setNav((n) => (n?.lift === 'from' ? { ...n, lift: 'new' } : n?.lift ? { id: n.id, day: n.day } : n?.day ? { id: n.id } : null))
  const deep = !!nav
  useEffect(() => {
    if (!deep) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') back() }
    window.addEventListener('keydown', onKey)
    window.addEventListener('rf-again', back)
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('rf-again', back) }
  }, [deep])
  const slide = useRef<{ x: number; y: number; on?: boolean } | null>(null)
  const pulled = (p: number) => section.current?.style.setProperty('--pull', String(p))
  const edgeSwipe = {
    start: (e: globalThis.TouchEvent) => {
      const t = e.touches[0], busy = (e.target as Element).closest?.('.pc, .sx-hit, .sx-grip') // the photo cropper, the plate, a lift being moved
      slide.current = nav && t.clientX < 28 && !busy ? { x: t.clientX, y: t.clientY } : null
    },
    move: (e: globalThis.TouchEvent) => {
      const s = slide.current
      if (!s) return
      const dx = e.touches[0].clientX - s.x, dy = e.touches[0].clientY - s.y
      if (!s.on) { if (Math.abs(dy) > 14) { slide.current = null; return } if (dx < 10) return; s.on = true }
      const p = Math.max(0, dx / width)
      pulled(p)
      if (!nav?.day) pull(p)
    },
    end: (e: globalThis.TouchEvent) => {
      const s = slide.current
      slide.current = null
      pulled(0)
      if (!s?.on) return
      if (e.changedTouches[0].clientX - s.x > width * 0.3) back()
      else if (!nav?.day) unpull()
    },
  }
  // Heard on the whole window: the pull starts in the page's margin, outside this section.
  const swipe = useRef(edgeSwipe)
  useEffect(() => { swipe.current = edgeSwipe })
  useEffect(() => {
    if (!deep) return
    const on = { touchstart: (e: globalThis.TouchEvent) => swipe.current.start(e), touchmove: (e: globalThis.TouchEvent) => swipe.current.move(e), touchend: (e: globalThis.TouchEvent) => swipe.current.end(e), touchcancel: (e: globalThis.TouchEvent) => swipe.current.end(e) }
    const kinds = Object.keys(on) as (keyof typeof on)[]
    kinds.forEach((t) => window.addEventListener(t, on[t], { passive: true }))
    return () => kinds.forEach((t) => window.removeEventListener(t, on[t]))
  }, [deep])
  // A page opens at its top; going back returns you to the row you left.
  const depth = nav ? 1 + (nav.day ? 1 : 0) + (nav.lift === 'from' ? 2 : nav.lift ? 1 : 0) : 0
  const place = useRef({ depth, tops: [] as number[] })
  const go = (n: Nav) => { place.current.tops[depth] = scroller()?.scrollTop ?? 0; setNav(n) }
  const where = `${nav?.id}${nav?.day ?? ''}${nav?.lift ?? ''}`
  useLayoutEffect(() => {
    const top = depth < place.current.depth ? place.current.tops[depth] ?? 0 : 0
    place.current.depth = depth
    scrollPage(top)
    const raf = requestAnimationFrame(() => scrollPage(top)) // again: a flick still running would carry the new page along
    return () => cancelAnimationFrame(raf)
  }, [where]) // eslint-disable-line react-hooks/exhaustive-deps

  const day = plan.find((p) => p.id === nav?.day)
  const on = day ? (settings.trainingWeek ?? DEFAULT_WEEK).flatMap((d, i) => (d === day.id ? [WEEKDAYS[i]] : [])).join(' · ') : ''
  const [restSide, setRestSide] = useState(false)
  const word = nav?.id === 'life' && nav.day ? LIFE[nav.day as LifeStep].word : day ? day.short : nav ? WORDS[nav.id] : 'Settings'
  return (
    <section ref={section} className={`td hm sx${nav ? ' in' : ''}`}>
      <header className="hm-head">
        <h1 className="visually-hidden">{word}</h1>
        <small className="hm-kick">
          {nav
            ? <button type="button" className="sx-back" {...onTapUp(back)}><svg width="9" height="14" viewBox="0 0 8 13" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6.5 1.5l-5 5 5 5" /></svg>{nav.lift === 'from' ? 'New lift' : nav.lift ? day?.name : nav.day ? (nav.id === 'life' ? 'My day' : 'Training') : 'Settings'}</button>
            : <button ref={face} type="button" className="sx-face" aria-label="Edit name and picture" {...onTapUp(() => { from.current = face.current?.firstElementChild?.getBoundingClientRect() ?? null; setNav({ id: 'me' }) })}><Avatar value={settings.avatar} name={name} size={28} />{name}</button>}
        </small>
        <div className="hm-line">
          <Word word={word.toUpperCase()} outline={nav?.id === 'targets' && restSide} />
          {day && on && <span className="hm-day next">{on}</span>}
        </div>
      </header>

      <div className="sx-stage" style={{ '--rows': `${rows.length * row + lead * 2}px`, '--knob': `${spot.R}px` } as CSSProperties}>
        <SetPlate open={!!nav} />
        <ul className="sx-rows" inert={!!nav} style={{ '--row': `${row}px`, top: lead } as CSSProperties}>
          {rows.map((r, i) => (
            <li key={r.id} className={i === aim ? 'aim' : ''} style={{ '--w': `${reach(i + 0.5)}px`, '--l': `${reach(i)}px`, '--i': i } as CSSProperties}>
              <button type="button" {...onTapUp(() => openRow(i))} aria-label={`${r.title}: ${r.value}`}>
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ICONS[r.id]}</svg>
                <span><b>{r.title}</b><small>{r.value}</small></span>
              </button>
            </li>
          ))}
        </ul>
      </div>
      {!nav && <p className="sx-foot">RepFuel · your data stays on this phone</p>}

      {nav?.id === 'life' && <LifePages step={nav.day as LifeStep | undefined} open={(d) => go({ id: 'life', day: d })} back={back} />}
      {nav?.id === 'targets' && <TargetsPage settings={settings} onSide={setRestSide} />}
      {nav?.id === 'weight' && <WeightPage today={today} settings={settings} />}
      {nav?.id === 'training' && <TrainingPages today={today} settings={settings} plan={plan} nav={nav} go={go} back={back} />}
      {nav?.id === 'ai' && <AiPage />}
      {nav?.id === 'backup' && <BackupPage today={today} />}
      {nav?.id === 'me' && <ProfilePage settings={settings} name={name} from={from.current} />}
    </section>
  )
}

/** The big word: its letters drop in when the page opens. Another page: the old letters fall away and the new ones drop in, as on Home. */
export function Word({ word, outline }: { word: string; outline: boolean }) {
  const [shown, setShown] = useState<{ word: string; outline: boolean; old?: { word: string; outline: boolean }; n: number }>({ word, outline, n: 0 })
  if (shown.word !== word || shown.outline !== outline) setShown({ word, outline, old: { word: shown.word, outline: shown.outline }, n: shown.n + 1 })
  const letters = (w: string) => [...w].map((c, i) => <u key={i} style={{ '--i': i * 0.6 } as CSSProperties}>{c === ' ' ? '\u00a0' : c}</u>)
  const fit = Math.min(1, 9 / word.length)
  return (
    <span className="hm-word" aria-hidden="true" style={{ '--hm-fit': fit } as CSSProperties}>
      <b>
        {shown.old && <span key={`o${shown.n}`} className={`old${shown.old.outline ? ' rest' : ''}`}>{letters(shown.old.word)}</span>}
        <span key={shown.n} className={`in cold${outline ? ' rest' : ''}`}>{letters(word)}</span>
      </b>
    </span>
  )
}

/* ---------- Targets: portions on the plate ---------- */

const MACROS = [
  { key: 'protein', label: 'Protein', kcal: 4, max: 300 },
  { key: 'carbs', label: 'Carbs', kcal: 4, max: 500 },
  { key: 'fat', label: 'Fat', kcal: 9, max: 150 },
] as const
/** How many calories the whole plate holds: always a little more than is on it. */
const roomFor = (kcal: number) => Math.max(3000, Math.ceil((kcal * 1.12) / 500) * 500)

function TargetsPage({ settings, onSide }: { settings: SettingsT; onSide: (rest: boolean) => void }) {
  const [draft, setDraft] = useState(settings)
  const [type, setType] = useState<DayType>('training')
  const latestKg = useLiveQuery(() => db.weights.orderBy('date').last(), [])?.kg
  const kg = latestKg ?? settings.referenceWeightKg
  // Water a day: suggested from your weight, gender and activity (Profile), or your own amount.
  const suggested = suggestedWaterMl(kg, settings.gender, settings.activity)
  const [waterText, setWaterText] = useState(String(waterGoalMl(settings, latestKg) / 1000))
  // When the saved targets change (Save, or an undo), the form shows them.
  const savedKey = JSON.stringify(settings)
  useEffect(() => {
    setDraft(settings)
    setWaterText(String(waterGoalMl(settings, latestKg) / 1000))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedKey, latestKg])
  // The page's light goes with the side: green for training, blue-grey for rest.
  useLayoutEffect(() => {
    const root = document.documentElement, was = root.dataset.day
    root.dataset.day = type
    onSide(type === 'rest')
    return () => { root.dataset.day = was; onSide(false) }
  }, [type, onSide])

  const t = draft.targets[type]
  const set = (key: keyof Macros, v: number) => {
    const next = { ...t, [key]: Math.max(0, Math.round(v)) }
    // Changing protein, carbs or fat recalculates calories (4/4/9).
    if (key !== 'kcal') next.kcal = Math.round(kcalFromMacros(next))
    setDraft({ ...draft, targets: { ...draft.targets, [type]: next } })
  }
  const sum = t.protein * 4 + t.carbs * 4 + t.fat * 9
  const gap = sum - t.kcal, even = Math.abs(gap) <= 50
  const dirty = JSON.stringify(draft) !== JSON.stringify(settings)

  /* Taking hold of a portion stretches it: the ones after it move along, and the calories follow. The mark on the rim is
     the calories; the portions should end at it. */
  const grab = useRef<{ key: keyof Macros; from: number; turned: number; room: number } | null>(null)
  const [held, setHeld] = useState<{ key: keyof Macros; room: number } | null>(null)
  const room = held?.room ?? roomFor(Math.max(sum, t.kcal))
  const ends = MACROS.map((_, i) => MACROS.slice(0, i + 1).reduce((s, m) => s + t[m.key] * m.kcal, 0) / room) as [number, number, number]
  const heldMacro = MACROS.find((m) => m.key === held?.key)
  usePlate({
    key: `targets-${type}`,
    big: k(heldMacro ? t[heldMacro.key] : t.kcal), unit: heldMacro ? 'G' : undefined,
    caption: heldMacro ? heldMacro.label.toUpperCase() : even ? 'KCAL A DAY' : `${k(Math.abs(gap))} ${gap > 0 ? 'OVER' : 'UNDER'}`,
    wedge: { cuts: ends, names: MACROS.map((m) => [m.label.toUpperCase(), `${t[m.key]} G`]), aim: Math.min(0.99, t.kcal / room) }, marks: true,
  }, {
    label: 'calories',
    step: (by) => set('kcal', t.kcal + by * 50),
    grab: (g) => {
      if (g.phase === 'down') {
        const near = Math.abs(g.a - t.kcal / room - Math.round(g.a - t.kcal / room))
        const key = g.r > 0.79 && near < 0.05 ? 'kcal' : g.r < 0.24 ? null : (MACROS.find((_, i) => g.a < ends[i])?.key ?? (g.a < ends[2] + (1 - ends[2]) * 0.6 ? 'fat' : null))
        grab.current = key && { key, from: t[key], turned: 0, room }
        if (key) { haptic(); setHeld({ key, room }) }
        return
      }
      const c = grab.current
      if (!c) return
      if (g.phase !== 'move') { grab.current = null; setHeld(null); return }
      c.turned += g.da
      const m = MACROS.find((o) => o.key === c.key), step = m ? 5 : 50, most = m ? Math.min(m.max, Math.floor((c.room - (sum - t[m.key] * m.kcal)) / m.kcal / 5) * 5) : c.room
      const v = Math.max(0, Math.min(most, Math.round((c.from + (c.turned * c.room) / (m?.kcal ?? 1)) / step) * step))
      if (v !== t[c.key]) { haptic('tick'); set(c.key, v) }
    },
  })

  return (
    <div className="sx-page">
      <Sides sides={[{ id: 'training', label: 'Training day' }, { id: 'rest', label: 'Rest day' }]} value={type} onChange={setType} />
      <label className="fa-line"><span>Calories</span><span className="sx-in"><input {...WHOLE} value={t.kcal} aria-label="Calories" onChange={(e) => set('kcal', whole(e.target.value))} /> kcal</span></label>
      {MACROS.map((m) => (
        <label key={m.key} className="fa-line sx-macro"><i className={m.key} aria-hidden="true" /><span>{m.label}</span><em>{k(t[m.key] * m.kcal)} kcal</em><span className="sx-in"><input {...WHOLE} value={t[m.key]} aria-label={`${m.label} grams`} onChange={(e) => set(m.key, whole(e.target.value))} /> g</span></label>
      ))}
      <p className="sx-note">
        {even ? <>Protein, carbs and fat add up to {k(sum)} kcal.</> : <>They add up to {k(sum)} kcal, {k(Math.abs(gap))} {gap > 0 ? 'over' : 'under'} your target. <button type="button" onClick={() => set('kcal', sum)}>Use {k(sum)}</button></>}
      </p>
      <label className="fa-line"><span>Water a day</span><span className="sx-in"><input
        {...NUM} value={waterText} aria-label="Water a day in litres"
        onChange={(e) => {
          const text = e.target.value.replace(',', '.').replace(/[^\d.]/g, '')
          setWaterText(text)
          const l = Number(text)
          if (l > 0) setDraft({ ...draft, waterGoalMl: Math.round(Math.min(10, l) * 1000), waterAuto: false })
        }}
      /> L</span></label>
      <p className="sx-note">
        {suggested === null
          ? 'Add your gender and activity in Profile (tap your picture) for a suggested amount.'
          : draft.waterAuto
            ? <>Suggested from {fmtWeight(kg)} kg, {ACTIVITY.find((a) => a.id === settings.activity)?.label.toLowerCase()}. Updates with your weight.</>
            : <>Suggested {suggested / 1000} L. <button type="button" onClick={() => { setDraft({ ...draft, waterAuto: true, waterGoalMl: suggested }); setWaterText(String(suggested / 1000)) }}>Use suggested</button></>}
      </p>
      <Go show={dirty} onGo={() => { haptic('set'); thump(2.4, true); void undoable('Targets changed', () => saveSettings(draft)) }}>Save targets</Go>
    </div>
  )
}

/* ---------- Weight: a scale ---------- */

function WeightPage({ today, settings }: { today: string; settings: SettingsT }) {
  const logs = useLiveQuery(() => db.weights.orderBy('date').toArray(), []) ?? []
  const latest = logs.at(-1)
  const [kg, setKg] = useState<number | null>(null)
  const [date, setDate] = useState(today)
  const [all, setAll] = useState(false)
  const value = kg ?? latest?.kg ?? settings.referenceWeightKg
  const weeks = weeklyWeights(logs).slice(0, 6)
  const diff = latest ? Math.round((value - latest.kg) * 10) / 10 : 0
  const dial = { value, per: 10, step: 0.1, every: 1, min: 20.1, max: 299.9 }
  const grab = useDial(dial, setKg)
  usePlate({
    key: 'weight', big: value.toFixed(1), unit: 'KG', marks: true, dial: { ...dial, mark: latest?.kg },
    caption: !latest ? 'FIRST TIME' : diff ? `${diff > 0 ? '+' : '−'}${Math.abs(diff)}` : 'LAST TIME',
  }, { grab, label: 'weight', step: (by) => setKg(Math.min(dial.max, Math.max(dial.min, Math.round((value + by * 0.1) * 10) / 10))) })
  const log = async () => {
    if (!(value > 20 && value < 300)) return
    // The scale takes your weight.
    haptic('thud'); thump(4.6, true)
    await undoable(`Weigh-in ${value} kg · ${formatDay(date)}`, () => logWeight(date, value))
    setKg(null)
  }
  return (
    <div className="sx-page">
      <label className="fa-line sx-first"><span>Date</span><input type="date" className="sx-date" value={date} max={today} onChange={(e) => { if (e.target.value) setDate(e.target.value > today ? today : e.target.value) }} aria-label="Weigh-in date" /></label>
      {logs.length < 2 ? <p className="sx-note line">Log two weigh-ins to see your trend.</p> : <Trend logs={logs.slice(-30)} />}
      {weeks.length > 0 && <>
        <h2 className="sx-h">Weekly average</h2>
        {weeks.map((w) => (
          <div key={w.weekStart} className="fa-line sx-row"><span>{formatDay(w.weekStart, { day: 'numeric', month: 'short' })}<small>{w.count} weigh-in{w.count > 1 ? 's' : ''}</small></span>{w.vsPrev !== null && <em>{w.vsPrev > 0 ? '+' : w.vsPrev < 0 ? '−' : ''}{Math.abs(w.vsPrev)}</em>}<b className="lf-kg">{w.avgKg}<small>kg</small></b></div>
        ))}
      </>}
      {logs.length > 0 && <>
        <button type="button" className="sx-link" aria-expanded={all} onClick={() => setAll((v) => !v)}>{all ? 'Hide' : 'Show'} all weigh-ins ({logs.length})</button>
        {all && [...logs].reverse().map((l) => (
          <div key={l.date} className="fa-line sx-row"><button type="button" className="lf-minus" aria-label={`Delete ${l.date}`} onClick={() => { haptic('warn'); void undoable(`Removed weigh-in ${l.kg} kg · ${formatDay(l.date)}`, () => deleteWeight(l.date)) }}><svg width="14" height="14" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true"><path d="M5 12h14" /></svg></button><span>{formatDay(l.date)}</span><b className="lf-kg">{l.kg}<small>kg</small></b></div>
        ))}
      </>}
      <Go onGo={() => void log()}>Log {value.toFixed(1)} kg</Go>
    </div>
  )
}

function Trend({ logs }: { logs: { date: string; kg: number }[] }) {
  const W = 342, H = 96, vals = logs.map((l) => l.kg), min = Math.min(...vals) - 0.2, max = Math.max(...vals) + 0.2
  const x = (i: number) => 3 + (i / (logs.length - 1)) * (W - 9), y = (v: number) => 6 + (1 - (v - min) / (max - min)) * (H - 12)
  const end = logs.at(-1)!
  return (
    <figure className="sx-trend" aria-label="Weight trend">
      <svg viewBox={`0 0 ${W} ${H}`}>
        <path d={logs.map((l, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(l.kg).toFixed(1)}`).join('')} pathLength={1} />
        <circle cx={x(logs.length - 1)} cy={y(end.kg)} r="4.5" />
      </svg>
      <figcaption><span>{formatDay(logs[0].date, { day: 'numeric', month: 'short' })} · {logs[0].kg} kg</span><span>{formatDay(end.date, { day: 'numeric', month: 'short' })} · {end.kg} kg</span></figcaption>
    </figure>
  )
}

/* ---------- AI: a lock. Every letter clicks the ring on; Show writes them round it. ---------- */

function AiPage() {
  const [value, setValue] = useState(getPass)
  const [show, setShow] = useState(false)
  const [saved, setSaved] = useState(getPass)
  const has = !!saved
  usePlate({ key: 'ai', big: has ? 'READY' : 'LOCKED', caption: has ? 'AI IS ON' : 'NO PASSCODE', chars: [...value].map((c) => (show ? c : '•')), core: has ? 1 : 0 })
  const save = () => {
    const prev = getPass(), next = value.trim()
    if (next === prev) return
    setPass(next)
    setSaved(next)
    scrollToTop(true) // the lock turns up there
    click(1, 760)
    haptic(); thump(2, true)
    setValue(next)
    recordUndo(next ? 'AI passcode saved' : 'AI passcode removed', () => { setPass(prev); setSaved(prev); setValue(prev) })
  }
  return (
    <form className="sx-page" onSubmit={(e) => { e.preventDefault(); (document.activeElement as HTMLElement | null)?.blur(); save() }}>
      <div className="fa-line sx-first">
        <input {...WORD} className="sx-text" autoCapitalize="none" type={show ? 'text' : 'password'} placeholder="AI passcode" value={value} onChange={(e) => { click((e.target.value.length - value.length) / 24, 160); setValue(e.target.value) }} aria-label="AI passcode" />
        <button type="button" className="sx-txt" onClick={() => setShow((v) => !v)} aria-label={show ? 'Hide passcode' : 'Show passcode'}>{show ? 'Hide' : 'Show'}</button>
      </div>
      <p className="sx-note line">{has ? 'Describe a meal and AI ideas are ready.' : 'Add the passcode to use Describe a meal and AI ideas.'} Kept on this phone only. Typed once.</p>
      <Go show={value.trim() !== saved} onGo={save}>Save passcode</Go>
    </form>
  )
}

/* ---------- Backup: everything you have goes into the plate, and the ring locks it. The file is as it always was. ---------- */

const PARTS = ['Meals', 'Foods', 'Workouts', 'Weigh-ins'] as const
const sleep = (ms: number) => new Promise((r) => { window.setTimeout(r, ms) })

function BackupPage({ today }: { today: string }) {
  const [msg, setMsg] = useState('')
  const [persisted, setPersisted] = useState<boolean | null>(null)
  useEffect(() => { navigator.storage?.persisted?.().then(setPersisted).catch(() => setPersisted(null)) }, [])
  const counts = useLiveQuery(async () => [await db.entries.count(), await db.foods.filter((f) => f.archived !== 1).count(), await db.sessions.count(), await db.weights.count()], [])
  const { last } = useBackupStamp()
  const n = last ? Math.max(0, daysBetween(last, today)) : null
  // While it packs: how many of the four parts are in. The date on the plate changes once it is locked.
  const [busy, setBusy] = useState<{ lit: number; n: number | null } | null>(null)
  const shown = busy ? busy.n : n, fresh = shown !== null && shown < BACKUP_EVERY
  const list = useRef<HTMLDivElement>(null)
  // The iPhone app's backup folder: undefined in a browser, null until one is picked.
  const [folder, setFolder] = useState<string | null | undefined>(undefined)
  const readFolder = async () => { if (hasBackupFolder()) setFolder((await backupFolder.folder().catch(() => null))?.name ?? null) }
  useEffect(() => { void readFolder() }, [])
  const changeFolder = async () => {
    setMsg('')
    try { const picked = await backupFolder.choose(); if (picked.name) setFolder(picked.name) } catch (err) { setMsg((err as Error).message) }
  }
  usePlate({
    key: 'backup', big: shown === null ? 'NEVER' : shown === 0 ? 'TODAY' : String(shown), unit: shown ? (shown === 1 ? 'DAY' : 'DAYS') : undefined, caption: shown ? 'SINCE BACKUP' : 'BACKED UP',
    pieces: PARTS.map((p, i) => ({ label: p.toUpperCase(), on: busy ? (i < busy.lit ? 1 : 0) : fresh ? 1 : 0 })), core: shown === null ? 0 : Math.max(0, 1 - shown / BACKUP_EVERY),
  })

  /** Each line's picture goes into the plate (or comes back out of it), one after the other. */
  const carry = async (out: boolean, was: number | null) => {
    scrollToTop()
    const seat = document.querySelector('.sx-seat')?.getBoundingClientRect(), rows = [...(list.current?.children ?? [])]
    if (!seat || lessMotion()) return
    for (let i = 0; i < rows.length; i++) {
      const at = rows[out ? rows.length - 1 - i : i], a = at.getBoundingClientRect(), ghost = at.cloneNode(true) as HTMLElement
      ghost.className += ' sx-ghost'
      Object.assign(ghost.style, { left: `${a.left}px`, top: `${a.top}px`, width: `${a.width}px` })
      document.body.append(ghost)
      const inside = { transform: `translateY(${seat.top + seat.height / 2 - a.top - a.height / 2}px) scale(0.2)`, opacity: 0 }, half = { transform: `translateY(${(seat.top + seat.height / 2 - a.top) * 0.6}px) scale(0.7)`, opacity: 1, offset: 0.62 }
      const move = ghost.animate(out ? [inside, { ...half, offset: 0.38 }, { transform: 'none', opacity: 1 }] : [{ transform: 'none', opacity: 1 }, half, inside], { duration: 380, easing: 'cubic-bezier(0.45, 0.05, 0.5, 1)' })
      move.onfinish = move.oncancel = () => ghost.remove()
      await sleep(out ? 60 : 300)
      haptic('seat'); thump(out ? -1.2 : 1.7)
      setBusy({ lit: out ? rows.length - 1 - i : i + 1, n: was })
      if (out) await sleep(110)
    }
    await sleep(140)
  }

  const doExport = async () => {
    setMsg('')
    setBusy({ lit: 0, n })
    let done: string | null
    try { done = await shareBackup() } catch (err) { setBusy(null); setMsg((err as Error).message); return }
    if (!done) { setBusy(null); return }
    void readFolder()
    await carry(false, n)
    click(1, 700)
    await sleep(lessMotion() ? 0 : 420)
    setBusy(null)
    haptic('set'); thump(3, true)
    setMsg(done)
  }

  const doImport = async (file: File | undefined) => {
    if (!file) return
    try {
      const backup = parseBackup(await file.text())
      const training = hasTraining(backup)
      const day = formatDay(toKey(new Date(backup.exportedAt)), { day: 'numeric', month: 'long', year: 'numeric' })
      if (!window.confirm(training
        ? `Replace everything in RepFuel with the backup from ${day}? You can undo it right after.`
        : `Replace your food, weight and settings with the backup from ${day}? This file has no training data, so your training stays as it is now. You can undo it right after.`)) return
      await undoable('Backup restored', () => restoreBackup(backup), { onUndo: () => setMsg('') })
      setMsg(`Backup imported: ${backup.entries.length} logged items, ${backup.foods.filter((f) => f.archived !== 1).length} foods, ${training ? `${backup.sessions!.length} workouts` : 'training left as it was'}`)
      await carry(true, n)
      setBusy(null)
    } catch (err) {
      setBusy(null)
      setMsg((err as Error).message)
    }
  }

  return (
    <div className="sx-page">
      {msg && <p className="sx-note said" role="status">{msg}</p>}
      <div ref={list} className="sx-pack">
        {PARTS.map((p, i) => <div key={p} className="fa-line sx-row"><span>{p}</span><b className="lf-kg">{counts ? k(counts[i]) : ''}</b></div>)}
      </div>
      <p className="sx-note line">{folder === undefined ? 'Your data lives only on this phone. Export a backup to Files or iCloud Drive now and then.'
        : folder ? <>Your data lives only on this phone. Export saves the next numbered backup in {folder} › Backups. <button type="button" onClick={() => void changeFolder()}>Change folder</button></>
        : 'Your data lives only on this phone. Export asks once for your backup folder, then saves there every time.'}</p>
      {/* Only a browser can clear it; the iPhone app keeps its data until the app is deleted. */}
      {persisted === false && !hasBackupFolder() && <p className="sx-note">Storage isn&apos;t locked yet. Add RepFuel to your Home Screen so iOS keeps your data.</p>}
      <Go onGo={() => { if (!busy) void doExport() }} side={
        <label className="sx-soft">Import<input type="file" accept="application/json,.json" hidden onChange={(e) => { void doImport(e.target.files?.[0]); e.target.value = '' }} /></label>
      }>Export</Go>
    </div>
  )
}

/* ---------- Profile: your picture on the plate, your name round it ---------- */

function ProfilePage({ settings, name, from }: { settings: SettingsT; name: string; from: DOMRect | null }) {
  const { avatar: value, avatarPhoto: photo, gender, activity } = settings
  const input = useRef<HTMLInputElement>(null), pic = useRef<HTMLButtonElement>(null)
  const [error, setError] = useState(false), [feels, setFeels] = useState(hapticsOn)
  const [text, setText] = useState(name)
  const [framing, setFraming] = useState<{ src: string; start?: Crop } | null>(null)
  useEffect(() => { setText(name) }, [name])
  usePlate({ key: 'me', top: (text.trim() || name).toUpperCase(), bottom: ACTIVITY.find((a) => a.id === activity)?.label.toUpperCase() })
  // It comes from the corner of the list and lands on the plate.
  useLayoutEffect(() => {
    const el = pic.current
    if (!el || !from || lessMotion()) return
    const b = el.getBoundingClientRect()
    el.animate([{ transform: `translate(${from.left + from.width / 2 - b.left - b.width / 2}px, ${from.top + from.height / 2 - b.top - b.height / 2}px) scale(${from.width / b.width})` }, { transform: 'none' }], { duration: 620, easing: 'cubic-bezier(0.3, 0.9, 0.3, 1)' })
  }, [from])
  const pick = (avatar?: string, avatarPhoto?: SettingsT['avatarPhoto']) => { haptic(avatar ? 'tap' : 'warn'); thump(1.6); void undoable(avatar ? 'Profile picture changed' : 'Profile picture removed', () => saveSettings({ ...settings, avatar, avatarPhoto })) }
  // The first time both are set, water switches to the suggestion (unless you've chosen auto or manual before).
  const body = (g: SettingsT['gender'], a: SettingsT['activity']) => { haptic(); void undoable('Profile updated', () => saveSettings({ ...settings, gender: g, activity: a, waterAuto: settings.waterAuto ?? (g && a ? true : undefined) })) }
  /** Saves the name if it changed; an empty box goes back to the saved name. */
  const commitName = () => {
    const n = text.trim().slice(0, 24)
    if (!n) setText(name)
    else if (n !== name) void undoable(`Name: ${name} → ${n}`, () => saveSettings({ ...settings, name: n }))
  }
  // Going back while the name is being typed saves it too.
  const leaving = useRef(commitName)
  useEffect(() => { leaving.current = commitName })
  useEffect(() => () => leaving.current(), [])
  const choose = async (f?: File) => {
    if (!f) return
    try { setError(false); setFraming({ src: await prepPhoto(f) }) } catch { setError(true) }
  }
  const adjust = isPhoto(value) && photo ? () => setFraming({ src: photo.src, start: photo }) : null
  return (
    <div className="sx-page">
      <button ref={pic} type="button" className="sx-me" style={seatStyle(1.24)} onClick={() => (adjust ? adjust() : input.current?.click())} aria-label={adjust ? 'Adjust photo' : 'Choose photo'}><Avatar value={value} name={text || name} size={200} /></button>
      <label className="fa-line sx-first"><span>Name</span><input {...WORD} className="sx-text right" value={text} maxLength={24} aria-label="Your name" onChange={(e) => setText(e.target.value)} onBlur={commitName} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} /></label>
      <div className="fa-line sx-pics">
        <button type="button" className="sx-soft" onClick={() => input.current?.click()}>{isPhoto(value) ? 'New photo' : 'Choose photo'}</button>
        {adjust && <button type="button" className="sx-soft" onClick={adjust}>Adjust</button>}
        {value && <button type="button" className="sx-soft" onClick={() => pick(undefined)}>Remove</button>}
      </div>
      <input ref={input} type="file" accept="image/*" hidden onChange={(e) => { void choose(e.target.files?.[0]); e.target.value = '' }} />
      {error && <p className="sx-note said">That picture couldn&apos;t be opened. Try another one.</p>}
      <div className="sx-faces">
        {AVATARS.map((a) => <button key={a.id} type="button" className={value === a.id ? 'on' : ''} onClick={() => pick(a.id)} aria-label={a.label}><Avatar value={a.id} name={name} size={56} /></button>)}
      </div>
      <Choice label="Gender" options={[{ id: 'male', label: 'Male' }, { id: 'female', label: 'Female' }]} value={gender} onChange={(g) => body(g, activity)} />
      <Step label="Activity" words value={ACTIVITY.findIndex((a) => a.id === activity)} min={0} max={ACTIVITY.length - 1} show={(i) => ACTIVITY[i]?.label ?? 'Not set'} onChange={(i) => body(gender, ACTIVITY[i].id)} />
      <p className="sx-note line">Gender and activity set your suggested water.</p>
      {hasHaptics() && <SwitchLine label="Haptics" note="Clicks and thuds you feel" on={feels} onChange={(on) => { setHaptics(on); setFeels(on); haptic('thud') }} />}
      {framing && <PhotoCrop src={framing.src} start={framing.start} onCancel={() => setFraming(null)} onDone={(picture, crop) => { pick(picture, { src: framing.src, ...crop }); setFraming(null) }} />}
    </div>
  )
}
