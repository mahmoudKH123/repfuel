import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { addExerciseToDay, removeExerciseFromDay, renamePlanDay, reorderDay, saveExercise, saveSettings, saveTrainingWeek, setSuperset } from '../db/repo'
import { undoable } from '../db/undo'
import type { Exercise, PlanDay, Settings as SettingsT } from '../db/types'
import { dayList, partnerOf, type DayExercise } from '../logic/plan'
import { DEFAULT_WEEK, FULL_DAY, WEEKDAYS } from '../logic/schedule'
import { DEFAULT_REST, describeChange, fmtClock, fmtWeight, withWeight } from '../logic/train'
import { SwitchLine } from '../ui/addParts'
import { thump } from '../ui/dialEngine'
import { haptic } from '../ui/haptic'
import { NUM, WORD } from '../ui/keys'
import { loadRest } from '../ui/rest'
import { alertsBlocked, canNotify, enableRestPush, syncRestPush } from '../ui/restPush'
import { useDial, usePlate } from '../ui/SetPlate'
import { Chev, Go, Sides, Step } from '../ui/setParts'
import { onListTap } from '../ui/tap'
import type { Nav } from './Settings'

/* Settings > Training. The week is the plate's rim in seven pieces: drag a day round to another place. Turned over, the
   plate is the rest clock. A workout day is a plate with a piece per lift, and a lift is a dial for its weight. */

export function TrainingPages({ today, settings, plan, nav, go, back }: { today: string; settings: SettingsT; plan: PlanDay[]; nav: Nav; go: (n: Nav) => void; back: () => void }) {
  const base = settings.trainingWeek ?? DEFAULT_WEEK
  const [days, setDays] = useState(base)
  // The saved week changed (Save, or an undo): show it.
  useEffect(() => { setDays(base) }, [base.join()]) // eslint-disable-line react-hooks/exhaustive-deps
  const [thisWeek, setThisWeek] = useState(true)
  const [side, setSide] = useState<'week' | 'rest'>('week')
  const exercises = useLiveQuery(() => db.exercises.toArray(), [])
  if (!exercises || !plan.length) return null
  const day = plan.find((p) => p.id === nav.day)
  if (day && nav.lift) return <LiftPages key={`${day.id}${nav.lift === 'from' ? 'new' : nav.lift}`} day={day} lift={nav.lift} plan={plan} exercises={exercises} settings={settings} go={go} back={back} />
  if (day) return <DayPage key={day.id} day={day} plan={plan} exercises={exercises} go={go} />
  return (
    <div className="sx-page">
      <Sides sides={[{ id: 'week', label: 'Your week' }, { id: 'rest', label: 'Rest timer' }]} value={side} onChange={setSide} />
      {side === 'week' ? <Week today={today} base={base} days={days} setDays={setDays} thisWeek={thisWeek} setThisWeek={setThisWeek} plan={plan} exercises={exercises} go={go} /> : <RestSide settings={settings} />}
    </div>
  )
}

/* ---------- the week ---------- */

function Week({ today, base, days, setDays, thisWeek, setThisWeek, plan, exercises, go }: { today: string; base: string[]; days: string[]; setDays: (d: string[]) => void; thisWeek: boolean; setThisWeek: (on: boolean) => void; plan: PlanDay[]; exercises: Exercise[]; go: (n: Nav) => void }) {
  const [pick, setPick] = useState<number | null>(null)
  const [held, setHeld] = useState<number | null>(null)
  const byId = new Map(exercises.map((e) => [e.id, e]))
  const short = (id: string) => (id === 'rest' ? 'Rest' : plan.find((p) => p.id === id)?.short ?? id)
  const dirty = days.join() !== base.join()
  const missing = plan.filter((p) => !days.includes(p.id))
  const train = days.filter((d) => d !== 'rest').length
  const at = held ?? pick
  // Days move while the finger does: what's under it is always the newest.
  const now = useRef({ days, held: null as number | null })
  useEffect(() => { now.current.days = days })
  usePlate({
    key: 'week', big: at === null ? String(train) : short(days[at]).toUpperCase(), unit: at === null ? 'DAYS' : undefined, caption: at === null ? `${7 - train} REST` : FULL_DAY[at].toUpperCase(),
    pieces: days.map((d, i) => ({ label: short(d).toUpperCase(), sub: WEEKDAYS[i].toUpperCase(), on: at === i ? (d === 'rest' ? 0.4 : 1.9) : d === 'rest' ? 0 : 1 })),
  }, {
    grab: (g) => {
      const c = now.current, i = Math.floor(g.a * 7) % 7
      if (g.phase === 'down') { if (g.r > 0.34) { c.held = i; haptic(); setHeld(i) } return }
      if (c.held === null) return
      if (g.phase === 'move') {
        if (i === c.held || g.r < 0.25) return
        const next = [...c.days]
        ;[next[c.held], next[i]] = [next[i], next[c.held]]
        c.held = i
        c.days = next
        haptic('tick'); thump(0.7)
        setPick(null); setHeld(i); setDays(next)
        return
      }
      c.held = null
      setHeld(null)
      if (g.phase === 'tap') setPick(pick === i ? null : i)
    },
  })
  return <>
    {pick !== null ? (
      <div className="sx-choose" key={pick}>
        <span>{FULL_DAY[pick]}</span>
        <div className="lf-pick">
          {[...plan.map((p) => p.id), 'rest'].map((id) => (
            <button key={id} type="button" aria-pressed={days[pick] === id} onClick={() => { haptic(); thump(1.2); setDays(days.map((d, i) => (i === pick ? id : d))); setPick(null) }}>{short(id)}</button>
          ))}
        </div>
      </div>
    ) : !dirty && <p className="sx-note">Drag a day round to move it. Tap it to change its workout. Rest days also set your rest-day calorie targets.</p>}
    {missing.length > 0 && <p className="sx-note said">Not in the week: {missing.map((m) => m.short).join(', ')}</p>}
    {plan.some((p) => days.filter((d) => d === p.id).length > 1) && <p className="sx-note said">Some workouts are on two days.</p>}
    <SwitchLine label="Also change the rest of this week" on={thisWeek} onChange={setThisWeek} />
    {days.join() !== DEFAULT_WEEK.join() && <button type="button" className="fa-line" onClick={() => { haptic(); thump(1.2); setPick(null); setDays(DEFAULT_WEEK) }}><span>Back to the default week</span></button>}

    <h2 className="sx-h">Workout days</h2>
    {plan.map((p) => {
      const list = dayList(p, byId), on = days.flatMap((d, j) => (d === p.id ? [WEEKDAYS[j]] : []))
      return (
        <button key={p.id} type="button" className="fa-line sx-go" {...onListTap(() => go({ id: 'training', day: p.id }))}>
          <span><b>{p.name}</b><small>{on.length ? on.join(' · ') : 'Not in your week'} · {list.length} exercises · {list.reduce((t, e) => t + e.sets, 0)} sets</small></span><Chev />
        </button>
      )
    })}
    <Go show={dirty && pick === null} onGo={() => { haptic('set'); thump(2.4, true); void undoable('Normal week changed', () => saveTrainingWeek(days, thisWeek, today)) }}>Save week</Go>
  </>
}

/* ---------- the rest clock, on the back ---------- */

function RestSide({ settings }: { settings: SettingsT }) {
  const tracking = settings.setTracking ?? true // on unless switched off (Train logs set by set by default)
  const saved = settings.restSec ?? DEFAULT_REST, notify = !!settings.restNotify
  const [pushMsg, setPushMsg] = useState<string | null>(null)
  // Off for RepFuel in iPhone Settings: the switch shows off too. Read again when you come back from there.
  const [blocked, setBlocked] = useState(false)
  useEffect(() => {
    const read = () => { void alertsBlocked().then((no) => { setBlocked(no); if (!no) setPushMsg(null) }).catch(() => {}) }
    read()
    document.addEventListener('visibilitychange', read)
    return () => document.removeEventListener('visibilitychange', read)
  }, [])
  const alerts = notify && !blocked
  const [turned, setTurned] = useState<number | null>(null)
  // Saved: the number you turned to is the real one now. (Held down, − and + run ahead of the saving.)
  useEffect(() => setTurned((t) => (t === saved ? null : t)), [saved])
  const value = turned ?? saved
  const save = (n: number) => { if (n === saved) setTurned(null); else { setTurned(n); void undoable(`Rest ${fmtClock(saved)} → ${fmtClock(n)}`, () => saveSettings({ ...settings, restSec: n })) } }
  const dial = { value, per: 300, step: 15, every: 30, min: 15, max: 1800 }
  const grab = useDial(dial, setTurned, save)
  usePlate(tracking
    ? { key: 'rest', big: fmtClock(value), caption: 'REST', marks: true, dial: { ...dial, clock: true, mark: saved } }
    : { key: 'rest', big: 'OFF', caption: 'NO TIMER' }, tracking ? { grab, label: 'rest', step: (by) => save(Math.max(15, value + by * 15)) } : {})
  const toggleNotify = async (on: boolean) => {
    setPushMsg(null)
    if (!on) {
      syncRestPush(null) // a rest running now won't notify either
      void undoable('Rest notifications off', () => saveSettings({ ...settings, restNotify: false }))
      return
    }
    const problem = await enableRestPush() // asks iPhone for permission: must start straight from this tap
    if (problem) { setPushMsg(problem); return }
    setBlocked(false)
    const running = loadRest()
    if (running) syncRestPush(running) // a rest already running gets its notification too
    void undoable('Rest notifications on', () => saveSettings({ ...settings, restNotify: true }))
  }
  return <>
    <SwitchLine label="Set by set + rest timer" on={tracking} onChange={(on) => { void undoable(`Set by set ${on ? 'on' : 'off'}`, () => saveSettings({ ...settings, setTracking: on })) }} />
    {tracking && canNotify() && <SwitchLine label="Notify me when rest ends" on={alerts} onChange={(on) => void toggleNotify(on)} />}
    {tracking && pushMsg && <p className="sx-note said">{pushMsg}</p>}
    <p className="sx-note line">{!tracking
      ? 'Off: one check per exercise.'
      : alerts
        ? 'One tap on the big Train button logs each set and starts the rest timer. When it ends the button pulses and your phone gets a notification, even when locked. Sound and buzz follow iPhone Settings → Notifications → RepFuel.'
        : 'One tap on the big Train button logs each set and starts the rest timer. When it ends the button pulses (and buzzes where the phone allows), no sound.'}</p>
  </>
}

/* ---------- one workout day ---------- */

/** Past this many lifts the rim has no pieces, so the list has no numbers either. */
const MAX_PIECES = 14
/** The day on the plate: one piece of the rim per lift, with the lift's number in the list. */
const dayFace = (day: PlanDay, short: string, list: DayExercise[], lit: string | null) => ({
  key: `day-${day.id}`, big: short.toUpperCase() || day.short.toUpperCase(), caption: `${list.length} LIFT${list.length === 1 ? '' : 'S'}`,
  pieces: list.length && list.length <= MAX_PIECES ? list.map((e, i) => ({ label: String(i + 1), on: e.id === lit ? 1.9 : 1 })) : undefined,
})

function DayPage({ day, plan, exercises, go }: { day: PlanDay; plan: PlanDay[]; exercises: Exercise[]; go: (n: Nav) => void }) {
  const byId = new Map(exercises.map((e) => [e.id, e]))
  // Right after a drop the new order shows at once, before the database catches up.
  const [order, setOrder] = useState<string[] | null>(null)
  useEffect(() => setOrder(null), [day.exerciseIds])
  const list = dayList({ ...day, exerciseIds: order ?? day.exerciseIds }, byId)
  const [name, setName] = useState(day.name)
  const [short, setShort] = useState(day.short)
  // The saved name changed (rename, or an undo): show it.
  useEffect(() => { setName(day.name); setShort(day.short) }, [day.name, day.short])
  const alsoOn = (id: string) => plan.filter((p) => p.id !== day.id && p.exerciseIds.includes(id)).map((p) => p.short)
  const remove = (e: Exercise) => { haptic('warn'); thump(-1.4); return undoable(`Removed ${e.name} from ${day.short}`, () => removeExerciseFromDay(day.id, e.id)) }
  const openLift = (id: string) => go({ id: 'training', day: day.id, lift: id })

  // Names save when you leave the field (or press Return); empty names snap back.
  const commit = async () => {
    const n = name.trim(), sh = short.trim().slice(0, 6)
    if (!n || !sh) { setName(day.name); setShort(day.short); return }
    if (n === day.name && sh === day.short) return
    await undoable(`${day.name} → ${n}`, () => renamePlanDay(day.id, n, sh))
  }
  const blurOnEnter = (ev: { key: string; currentTarget: HTMLInputElement }) => { if (ev.key === 'Enter') ev.currentTarget.blur() }

  /* Drag to reorder: press the grip and move. The row follows the finger, the others slide out of its way, its piece moves
     round the plate, and the page scrolls when the finger nears its top or bottom edge. */
  const listRef = useRef<HTMLUListElement>(null)
  const [drag, setDrag] = useState<{ from: number; to: number; dy: number } | null>(null)
  const dragRef = useRef<{ from: number; to: number; y0: number; y: number; s0: number; tops: number[]; hs: number[]; scroller: HTMLElement | null; raf: number } | null>(null)
  // iOS starts scrolling the page (and cancels the drag) despite touch-action: none on the grip, so while a grip is
  // held its touchmove is cancelled here. React's touch handlers are passive and can't do this.
  useEffect(() => {
    const ul = listRef.current
    if (!ul) return
    const stop = (e: globalThis.TouchEvent) => { if ((e.target as Element).closest?.('.sx-grip') || dragRef.current) e.preventDefault() }
    ul.addEventListener('touchmove', stop, { passive: false })
    return () => ul.removeEventListener('touchmove', stop)
  }, [list.length > 0]) // eslint-disable-line react-hooks/exhaustive-deps
  const dragMove = () => {
    const c = dragRef.current
    if (!c) return
    const dy = c.y - c.y0 + ((c.scroller?.scrollTop ?? 0) - c.s0)
    const last = c.tops.length - 1
    const cdy = Math.max(c.tops[0] - c.tops[c.from], Math.min(c.tops[last] + c.hs[last] - c.hs[c.from] - c.tops[c.from], dy))
    const centre = c.tops[c.from] + c.hs[c.from] / 2 + cdy
    let to = 0
    c.tops.forEach((t, j) => { if (j !== c.from && t + c.hs[j] / 2 < centre) to++ })
    if (to !== c.to) { c.to = to; haptic('tick') }
    setDrag({ from: c.from, to, dy: cdy })
  }
  const dragEnd = () => {
    const c = dragRef.current
    if (!c) return
    cancelAnimationFrame(c.raf)
    dragRef.current = null
    setDrag(null)
    if (c.to === c.from) return
    const ids = list.map((e) => e.id)
    const [moved] = ids.splice(c.from, 1)
    ids.splice(c.to, 0, moved)
    setOrder(ids)
    void undoable(`Moved ${byId.get(moved)?.name ?? 'exercise'}`, () => reorderDay(day.id, ids))
  }
  const grip = (i: number) => ({
    onPointerDown: (ev: PointerEvent<HTMLButtonElement>) => {
      setSwiped(null)
      const rows = [...(listRef.current?.children ?? [])] as HTMLElement[]
      const scroller = listRef.current?.closest<HTMLElement>('.scroller') ?? null
      ev.currentTarget.setPointerCapture(ev.pointerId)
      const c = { from: i, to: i, y0: ev.clientY, y: ev.clientY, s0: scroller?.scrollTop ?? 0, tops: rows.map((r) => r.offsetTop), hs: rows.map((r) => r.offsetHeight), scroller, raf: 0 }
      dragRef.current = c
      setDrag({ from: i, to: i, dy: 0 })
      haptic()
      const tick = () => {
        const d = dragRef.current
        if (!d) return
        if (d.scroller) {
          const r = d.scroller.getBoundingClientRect(), edge = 110
          const v = d.y < r.top + edge ? -(r.top + edge - d.y) / 5 : d.y > r.bottom - edge ? (d.y - (r.bottom - edge)) / 5 : 0
          if (v) d.scroller.scrollTop += v
        }
        dragMove()
        d.raf = requestAnimationFrame(tick)
      }
      c.raf = requestAnimationFrame(tick)
    },
    onPointerMove: (ev: PointerEvent<HTMLButtonElement>) => { if (dragRef.current) dragRef.current.y = ev.clientY },
    onPointerUp: dragEnd, onPointerCancel: dragEnd,
  })
  const shift = (j: number) => {
    if (!drag) return undefined
    const h = dragRef.current?.hs[drag.from] ?? 0
    if (j === drag.from) return `translateY(${drag.dy}px)`
    if (drag.from < drag.to && j > drag.from && j <= drag.to) return `translateY(${-h}px)`
    if (drag.to < drag.from && j >= drag.to && j < drag.from) return `translateY(${h}px)`
    return undefined
  }

  /** The row's number: its place if you let go now, same as on the plate. */
  const place = (j: number) => {
    if (!drag) return j + 1
    if (j === drag.from) return drag.to + 1
    if (j > drag.from && j <= drag.to) return j
    if (j >= drag.to && j < drag.from) return j + 2
    return j + 1
  }

  /* Swipe a row left to show Remove; a long swipe removes straight away. Vertical moves stay a normal scroll. */
  const OPEN = 96
  const [swiped, setSwiped] = useState<string | null>(null)
  const [swipe, setSwipe] = useState<{ id: string; dx: number } | null>(null)
  const sw = useRef<{ id: string; x0: number; y0: number; base: number; mode: 'h' | 'v' | null; dx: number } | null>(null)
  const swipedAt = useRef(0)
  const swipeRow = (e: Exercise) => ({
    onPointerDown: (ev: PointerEvent<HTMLDivElement>) => {
      if (drag || ev.button > 0) return
      if (swiped && swiped !== e.id) setSwiped(null)
      sw.current = { id: e.id, x0: ev.clientX, y0: ev.clientY, base: swiped === e.id ? -OPEN : 0, mode: null, dx: 0 }
    },
    onPointerMove: (ev: PointerEvent<HTMLDivElement>) => {
      const s = sw.current
      if (!s || s.id !== e.id) return
      const dx = ev.clientX - s.x0, dy = ev.clientY - s.y0
      if (!s.mode) {
        if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy)) { s.mode = 'h'; ev.currentTarget.setPointerCapture(ev.pointerId) }
        else if (Math.abs(dy) > 8) s.mode = 'v'
      }
      if (s.mode !== 'h') return
      s.dx = Math.min(0, s.base + dx)
      setSwipe({ id: e.id, dx: s.dx })
    },
    onPointerUp: () => {
      const s = sw.current
      sw.current = null
      if (!s || s.mode !== 'h') return
      swipedAt.current = Date.now()
      setSwipe(null)
      if (s.dx < -200) { setSwiped(null); void remove(e); return }
      setSwiped(s.dx < -OPEN / 2 ? e.id : null)
    },
    onPointerCancel: () => { sw.current = null; setSwipe(null) },
  })
  // A tap right after a swipe, or on a row that's swiped open, only closes it.
  const open = (id: string) => onListTap(() => {
    if (Date.now() - swipedAt.current < 350) return
    if (swiped) { setSwiped(null); return }
    openLift(id)
  })

  // On the plate the lifts stand in the order they would have if you let go now.
  const ring = [...list]
  if (drag) ring.splice(drag.to, 0, ...ring.splice(drag.from, 1))
  usePlate(dayFace(day, short, ring, drag ? list[drag.from].id : swipe?.id ?? swiped), {
    grab: (g) => { if (g.phase === 'tap' && g.r > 0.45 && ring.length) openLift(ring[Math.floor(g.a * ring.length) % ring.length].id) },
  })
  return (
    <div className="sx-page">
      <label className="fa-line sx-first"><span>Name</span><input {...WORD} className="sx-text right" value={name} onChange={(e) => setName(e.target.value)} onBlur={commit} onKeyDown={blurOnEnter} aria-label="Workout day name" /></label>
      <label className="fa-line"><span>Short name</span><input {...WORD} className="sx-text right" value={short} maxLength={6} onChange={(e) => setShort(e.target.value)} onBlur={commit} onKeyDown={blurOnEnter} aria-label="Short name, up to 6 letters" /></label>
      <h2 className="sx-h">Exercises <span>{list.reduce((t, e) => t + e.sets, 0)} sets</span></h2>
      {list.length ? (
        <ul ref={listRef} className={`sx-list${drag ? ' dragging' : ''}`}>
          {list.map((e, i) => {
            const shared = alsoOn(e.id), mate = partnerOf(day, e.id), dx = swipe?.id === e.id ? swipe.dx : swiped === e.id ? -OPEN : 0
            return (
              <li key={e.id} className={drag?.from === i ? 'lifted' : ''} style={{ transform: shift(i) }}>
                {dx < 0 && <button type="button" className={`sx-off${swipe?.id === e.id ? ' moving' : ''}`} style={{ width: -dx - 8 }} onClick={() => { setSwiped(null); void remove(e) }}>Remove</button>}
                <div className={`sx-lift${swipe?.id === e.id ? ' moving' : ''}`} style={{ transform: dx ? `translateX(${dx}px)` : undefined }} {...swipeRow(e)}>
                  {list.length > 1 && <button type="button" className="sx-grip" {...grip(i)} aria-label={`Drag to move ${e.name}`}>{list.length <= MAX_PIECES && <span className="sx-place" aria-hidden="true">{place(i)}</span>}<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M5 9h14M5 15h14" /></svg></button>}
                  <button type="button" className="lf-main" {...open(e.id)} aria-label={`Edit ${e.name}`}>
                    <strong>{e.name}</strong>
                    <span>{e.sets} × {e.reps || 'failure'}{mate && `\u00a0· with ${byId.get(mate.other)?.name}`}{shared.length > 0 && `\u00a0· also ${shared.join(', ')}`}</span>
                  </button>
                  <button type="button" className="sx-kg lf-kg" {...open(e.id)} aria-label={`${e.name} weight, tap to change`}>{e.noWeight ? <small>Set weight</small> : <>{fmtWeight(e.weight)}<small>{e.unit}</small></>}</button>
                </div>
              </li>
            )
          })}
        </ul>
      ) : <p className="sx-note line">No exercises yet. Add the first one below.</p>}
      <p className="sx-note">Drag the lines to move, swipe left to remove.</p>
      <Go onGo={() => openLift('new')}>Add exercise</Go>
    </div>
  )
}

/* ---------- one lift: turn the plate to its weight ---------- */

/** What the lift's page holds until you save. */
interface Draft { name: string; sets: number; reps: number; weight: string; rest: number; mate: string | null }

function LiftPages({ day, lift, plan, exercises, settings, go, back }: { day: PlanDay; lift: string; plan: PlanDay[]; exercises: Exercise[]; settings: SettingsT; go: (n: Nav) => void; back: () => void }) {
  const byId = new Map(exercises.map((e) => [e.id, e])), list = dayList(day, byId)
  const e = list.find((x) => x.id === lift)
  const [added, setAdded] = useState<string | null>(null)
  // Removed while its page was open (an undo of Add): nothing to show here.
  const gone = lift !== 'new' && lift !== 'from' && !e
  const leave = useRef(back)
  useEffect(() => { leave.current = back })
  useEffect(() => { if (gone) leave.current() }, [gone])
  if (gone) return null
  if (lift === 'from') return <FromPage day={day} plan={plan} byId={byId} list={list} />
  return <LiftPage e={e} day={day} plan={plan} list={list} exercises={exercises} settings={settings} added={added} onAdded={setAdded} onFrom={() => go({ id: 'training', day: day.id, lift: 'from' })} back={back} />
}

function LiftPage({ e, day, plan, list, exercises, settings, added, onAdded, onFrom, back }: { e?: DayExercise; day: PlanDay; plan: PlanDay[]; list: DayExercise[]; exercises: Exercise[]; settings: SettingsT; added: string | null; onAdded: (n: string | null) => void; onFrom: () => void; back: () => void }) {
  const was = (e && partnerOf(day, e.id)?.other) ?? null
  const start = (): Draft => (e
    ? { name: e.name, sets: e.sets, reps: e.reps, weight: e.noWeight ? '' : fmtWeight(e.weight), rest: e.restSec ?? 0, mate: was } // no weight yet stays empty: it's set at the gym
    : { name: '', sets: 3, reps: 10, weight: '', rest: 0, mate: null })
  const [d, setD] = useState<Draft>(start)
  // The saved lift changed (an undo): show it.
  const savedLift = JSON.stringify(start())
  useEffect(() => { setD(JSON.parse(savedLift) as Draft) }, [savedLift])
  const change = (c: Partial<Draft>) => { if (added) onAdded(null); setD((o) => ({ ...o, ...c })) }
  const n = d.name.trim(), empty = d.weight.trim() === '', w = empty ? 0 : Number(d.weight.replace(',', '.'))
  // A name you already have elsewhere reuses that exercise (so it isn't duplicated); one already on this day can't be added twice.
  const same = e ? undefined : exercises.find((x) => x.name.toLowerCase() === n.toLowerCase())
  const onDay = !!same && day.exerciseIds.includes(same.id)
  const unit = e?.unit ?? same?.unit ?? 'kg', lbs = unit === 'lbs', step = lbs ? 5 : 2.5
  const ok = !!n && !onDay && (empty || (Number.isFinite(w) && w >= 0))
  const dirty = !e || JSON.stringify(d) !== savedLift
  const shared = e ? plan.filter((p) => p.id !== day.id && p.exerciseIds.includes(e.id)).map((p) => p.short) : []

  const value = Number.isFinite(w) ? w : 0, usual = settings.restSec ?? DEFAULT_REST
  const dial = { value, per: lbs ? 100 : 50, step, every: step * 2, min: 0, max: 999 }
  const put = (v: number) => change({ weight: fmtWeight(v) })
  const grab = useDial(dial, put)
  usePlate({
    key: `lift-${e?.id ?? 'new'}`, big: empty ? 'SET' : fmtWeight(value), unit: unit.toUpperCase(), caption: `${d.sets} × ${d.reps || 'FAIL'}`, marks: true,
    dial: { ...dial, mark: e && !e.noWeight ? e.weight : undefined },
  }, { grab, label: 'weight', step: (by) => put(Math.max(0, (by > 0 ? Math.floor(value / step + 1e-6) + 1 : Math.ceil(value / step - 1e-6) - 1) * step)) }) // to the next one on the ring

  const save = async () => {
    if (!ok) return
    haptic('set'); thump(3, true)
    if (!e) {
      const ex: Exercise = same
        ? { ...same, sets: d.sets, reps: d.reps, weight: w || same.weight, updatedAt: Date.now() }
        : { id: `custom-${Date.now().toString(36)}`, name: n, sets: d.sets, reps: d.reps, weight: w || 0, unit: 'kg', ...(w > 0 ? null : { noWeight: true }), updatedAt: Date.now() }
      await undoable(`Added ${ex.name} to ${day.short}`, () => addExerciseToDay(day.id, ex))
      setD(start())
      onAdded(ex.name)
      return
    }
    let next: DayExercise = { ...e, name: n, sets: d.sets, reps: d.reps, restSec: d.rest > 0 ? d.rest : undefined }
    if (empty) next = { ...next, weight: 0, noWeight: true }
    else if (w !== e.weight || e.noWeight) next = { ...withWeight(next, w), noWeight: undefined }
    const partner = d.mate ? list.find((x) => x.id === d.mate) : undefined
    const label = d.mate !== was ? (partner ? `Superset · ${next.name} + ${partner.name}` : `${next.name} out of its superset`) : describeChange(e, next)
    await undoable(label, async () => {
      await saveExercise(next)
      // The lift you edit goes first (A); picking None splits the pair.
      if (d.mate !== was) await setSuperset(day.id, e.id, d.mate)
    })
    back()
  }
  return (
    <div className="sx-page" onKeyDown={(ev) => { if (ev.key === 'Enter' && ev.target instanceof HTMLInputElement) ev.target.blur() }}>
      <input {...WORD} className="sx-name" value={d.name} placeholder="New exercise" onChange={(ev) => change({ name: ev.target.value })} aria-label="Exercise name" />
      {(onDay || added) && <p className="sx-note said" role="status">{onDay ? `${same!.name} is already on ${day.short}` : `Added ${added}`}</p>}
      {!e && <button type="button" className="fa-line sx-go" {...onListTap(onFrom)}><span>From another day</span><Chev /></button>}
      <label className="fa-line"><span>Weight</span><span className="sx-in"><input {...NUM} value={d.weight} placeholder="—" onChange={(ev) => change({ weight: ev.target.value.replace(/[^\d.,]/g, '') })} onFocus={(ev) => ev.currentTarget.select()} aria-label={`Weight in ${unit}`} /> {unit}</span></label>
      <Step label="Sets" value={d.sets} min={1} onChange={(sets) => change({ sets })} />
      <Step label="Reps" value={d.reps} min={0} show={(r) => (r ? String(r) : 'fail')} onChange={(reps) => change({ reps })} />
      {e && (settings.setTracking ?? true) && <Step label="Rest between sets" note={d.rest ? undefined : 'Your usual rest'} value={d.rest || usual} min={15} step={15} show={fmtClock} onChange={(rest) => change({ rest: rest === usual ? 0 : rest })} />}
      {e && list.length > 1 && <>
        <h2 className="sx-h">Superset with</h2>
        <div role="radiogroup" aria-label="Superset with">
          {[null, ...list.filter((x) => x.id !== e.id)].map((x) => {
            // A lift already paired with a third one can't be picked here (split that pair first).
            const other = x && partnerOf(day, x.id), busy = !!other && other.other !== e.id, on = d.mate === (x?.id ?? null)
            return (
              <button key={x?.id ?? 'none'} type="button" role="radio" aria-checked={on} disabled={busy} className="fa-line sx-pick" onClick={() => { haptic(); change({ mate: x?.id ?? null }) }}>
                <i aria-hidden="true" /><span>{x ? x.name : 'None'}</span>{x && <em>{busy ? 'in a superset' : `${x.sets} × ${x.reps || 'fail'}`}</em>}
              </button>
            )
          })}
        </div>
      </>}
      {shared.length > 0 && <p className="sx-note line">Also on {shared.join(', ')}: the name and weight change there too; sets and reps are for {day.short} only.</p>}
      {e && <button type="button" className="sx-link" onClick={() => { haptic('warn'); thump(-1.4); void undoable(`Removed ${e.name} from ${day.short}`, () => removeExerciseFromDay(day.id, e.id)) }}>Remove from {day.short}</button>}
      <Go show={dirty && ok} onGo={() => void save()}>{e ? 'Save' : `Add to ${day.short}`}</Go>
    </div>
  )
}

/** Lifts from your other days. The same lift (same weight and progress on every day); it starts with that day's sets x reps. */
function FromPage({ day, plan, byId, list }: { day: PlanDay; plan: PlanDay[]; byId: Map<string, Exercise>; list: DayExercise[] }) {
  const [last, setLast] = useState<string | null>(null)
  usePlate(dayFace(day, day.short, list, last))
  const add = async ({ dayId: _from, ...ex }: DayExercise) => {
    void _from
    haptic('set'); thump(2)
    setLast(ex.id)
    await undoable(`Added ${ex.name} to ${day.short}`, () => addExerciseToDay(day.id, ex))
  }
  return (
    <div className="sx-page">
      {plan.filter((p) => p.id !== day.id).map((p) => (
        <section key={p.id}>
          <h2 className="sx-h">{p.name}</h2>
          {dayList(p, byId).map((e) => {
            const here = day.exerciseIds.includes(e.id)
            return (
              <button key={e.id} type="button" className="fa-line sx-go" disabled={here} {...onListTap(() => { if (!here) void add(e) })}>
                <span>{e.name}<small>{here ? `On ${day.short}` : `${e.sets} × ${e.reps || 'fail'} · ${e.noWeight ? 'no weight yet' : `${fmtWeight(e.weight)} ${e.unit}`}`}</small></span>
                <i className={`sx-plus${here ? ' on' : ''}`} aria-hidden="true"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round"><path d={here ? 'M5 12.5l4.5 4.5L19 7.5' : 'M12 5v14M5 12h14'} /></svg></i>
              </button>
            )
          })}
        </section>
      ))}
    </div>
  )
}
