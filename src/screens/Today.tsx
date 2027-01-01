import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type TouchEvent } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { backupAgo, backupDue } from '../logic/backupDue'
import { shareBackup, snoozeBackupReminder, useBackupStamp } from '../ui/backupStamp'
import { db } from '../db/db'
import type { Entry, Food } from '../db/types'
import { copyDay, deleteEntry, patchReport, updateEntryAmount, updateEntryTime } from '../db/repo'
import { undoable } from '../db/undo'
import { addDays, formatDay, isNight, toKey, weekStart } from '../logic/dates'
import { reportDue } from '../logic/report'
import type { WeekSummary } from '../logic/budget'
import { DEFAULT_WEEK, dayIndex, weekOf } from '../logic/schedule'
import { fmtWeight } from '../logic/train'
import { useNow, useSettings, useWeek } from '../ui/hooks'
import { fmtAmount } from '../ui/format'
import { useCountUp, useSwipe } from '../ui/motion'
import { Budget } from '../ui/Budget'
import { FuelBar, type Lift } from '../ui/FuelBar'
import { DayWord } from '../ui/DayWord'
import { FoodPic } from '../ui/FoodPic'
import { Plate } from '../ui/Plate'
import type { PlateData } from '../ui/plateEngine'
import { plateWorks } from '../ui/plateGL'
import { Water } from '../ui/Water'
import { useWeekPlan } from '../ui/weekPlan'
import { greetingFor, skyAt } from '../logic/sun'
import { waterGoalMl } from '../logic/water'
import { haptic } from '../ui/haptic'
import { NUM } from '../ui/keys'

interface Props {
  date: string
  today: string
  onDateChange: (d: string) => void
  onOpenReport: () => void
}

const r1 = (v: number) => Math.round(v * 10) / 10
const k = (v: number) => Math.round(v).toLocaleString('en-US')
const HINT_KEY = 'rf-entry-hint-seen'
const time = (ms: number) => new Date(ms).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })

const TIMES = [
  { key: 'morning', label: 'Morning', until: 12 },
  { key: 'afternoon', label: 'Afternoon', until: 17 },
  { key: 'evening', label: 'Evening', until: 24 },
] as const

export function Today({ date, today, onDateChange, onOpenReport }: Props) {
  const settings = useSettings()
  const schedule = useWeekPlan(today)
  const now = useNow()
  const name = settings.name || 'Mahmoud'
  const week = useWeek(date, today)
  // Each food shows its own picture: the saved food's (your photo, or the one you picked), otherwise from its name.
  const loaded = useLiveQuery(async () => {
    const entries = await db.entries.where('date').equals(date).sortBy('createdAt')
    const saved = await db.foods.bulkGet([...new Set(entries.flatMap((e) => (e.foodId ? [e.foodId] : [])))])
    return { entries, foods: new Map(saved.flatMap((f) => (f ? [[f.id!, f] as const] : []))) }
  }, [date])
  const entries = loaded?.entries ?? []
  useSeen(date, loaded?.entries)
  const water = useLiveQuery(() => db.water.get(date), [date])
  const latestKg = useLiveQuery(() => db.weights.orderBy('date').last(), [])?.kg
  // Report day (Thursday): a reminder on Today until the report is exported or the reminder is closed.
  const reportWeek = weekStart(today)
  const reportDay = reportDue(today) === today
  const report = useLiveQuery(() => (reportDay ? db.reports.get(reportWeek) : undefined), [reportDay, reportWeek])
  const remind = reportDay && date === today && !report?.exportedAt && !report?.reminderOff
  // Backup: a reminder on Today when nothing was exported in the last 7 days (closing it waits another 7 days).
  const backup = useBackupStamp()
  const entryCount = useLiveQuery(() => db.entries.count(), []) ?? 0
  const backupRemind = date === today && backupDue(today, backup.last, backup.snoozed, entryCount > 0)
  const [notice, setNotice] = useState('')
  // Said where the backup card was, which is gone by then.
  const [backedUp, setBackedUp] = useState('')
  useEffect(() => {
    if (!backedUp) return
    const t = window.setTimeout(() => setBackedUp(''), 3600)
    return () => window.clearTimeout(t)
  }, [backedUp])
  const [showHint, setShowHint] = useState(() => { try { return !localStorage.getItem(HINT_KEY) } catch { return true } })
  const hideHint = () => {
    if (!showHint) return
    setShowHint(false)
    try { localStorage.setItem(HINT_KEY, '1') } catch { /* private mode: hint just comes back next time */ }
  }
  // Short notes ("Copied 3 items") fade after a few seconds.
  useEffect(() => {
    if (!notice) return
    const t = window.setTimeout(() => setNotice(''), 3600)
    return () => window.clearTimeout(t)
  }, [notice])
  // Deleting can be taken back with the app-wide undo.
  const remove = (e: Entry) => { haptic('warn'); return undoable(`Removed ${e.name}`, () => deleteEntry(e.id!)) }
  const [shown, setShown] = useState({ date, dir: '' })
  if (shown.date !== date) setShown({ date, dir: date > shown.date ? 'next' : 'prev' })
  const swipe = useSwipe(() => onDateChange(addDays(date, 1)), () => onDateChange(addDays(date, -1)))

  // The giant word: the workout planned (or done) on this day, or REST.
  const planWeek = weekOf(date)
  const train = useLiveQuery(async () => {
    const [plan, planDays, session, exercises, following] = await Promise.all([
      db.weeks.get(planWeek), db.plan.toArray(), db.sessions.where('date').equals(date).first(), db.exercises.toArray(), db.weeks.get(addDays(planWeek, 7)),
    ])
    return { plan, planDays, session, exercises, following }
  }, [date, planWeek])

  const day = week?.days.find((d) => d.date === date)
  const training = day?.type === 'training'
  const total = useCountUp(day?.eaten.kcal ?? 0, 850, 0, 'today-eaten')
  // The page's light follows the day: green for training, blue-grey for rest (today.css).
  useLayoutEffect(() => { if (day) document.documentElement.dataset.day = training ? 'training' : 'rest' }, [day, training])
  // The page comes up once, with everything on it: the plate's lettering is costly to paint twice.
  if (!week || !day || !loaded || !train) return null
  const { plan, planDays, session, exercises, following } = train

  const yesterday = addDays(date, -1)
  const copyYesterday = async () => {
    const count = await undoable(
      (c) => (c ? `Copied ${c} item${c === 1 ? '' : 's'} from ${formatDay(yesterday)}` : null),
      () => copyDay(yesterday, date),
    )
    if (!count) setNotice(`Nothing logged on ${formatDay(yesterday)}`)
  }

  const doneId = session && session.done.length > 0 ? session.dayId : undefined
  const workout = planDays?.find((d) => d.id === (doneId ?? plan?.days[dayIndex(planWeek, date)]))
  const word = (training ? workout?.short || 'Train' : 'Rest').toUpperCase()
  const lifts: Lift[] = (workout?.exerciseIds ?? []).flatMap((id) => (exercises?.some((e) => e.id === id) ? [{ id, done: !!session?.done.includes(id) }] : []))
  // The back of the plate: the workout, what's done and what's next.
  const done = lifts.filter((l) => l.done).length
  const open = lifts.find((l) => !l.done)
  const lift = exercises?.find((e) => e.id === open?.id)
  const aim = lift && { ...lift, ...workout?.targets?.[lift.id] }
  const ahead = [...(plan?.days ?? []).slice(dayIndex(planWeek, date) + 1), ...(following?.days ?? settings.trainingWeek ?? DEFAULT_WEEK)]
  const backIn = ahead.findIndex((d) => d !== 'rest')
  const back: PlateData['back'] = !training
    ? { word: 'REST', caption: 'RECOVER', top: 'NO LIFTS TODAY', bottom: date >= today && backIn >= 0 ? `BACK ${formatDay(addDays(date, backIn + 1), { weekday: 'long' }).toUpperCase()}` : '', done: 0 }
    : !lifts.length
      ? { word, caption: 'NO PLAN', top: '', bottom: '', done: 0 }
      : {
          word,
          caption: `${done} OF ${lifts.length} LIFTS`,
          top: !aim ? 'ALL LIFTS DONE' : date === today ? `NEXT  ${aim.name.toUpperCase()}` : date > today ? `FIRST  ${aim.name.toUpperCase()}` : '',
          bottom: aim
            ? (date >= today ? `${aim.noWeight ? '' : `${fmtWeight(aim.weight)} ${aim.unit.toUpperCase()}  `}${aim.sets} × ${aim.reps || 'FAIL'}` : '')
            : session?.finishedAt ? `FINISHED ${time(session.finishedAt).toUpperCase()}` : '',
          done: done / lifts.length,
        }
  const left = day.target.kcal - day.eaten.kcal
  const grams = (['protein', 'carbs', 'fat'] as const).map((m) => {
    const g = Math.round(day.target[m] - day.eaten[m])
    return `${m} ${Math.abs(g)} g ${g < 0 ? 'over' : 'left'}`
  })
  const weekday = formatDay(date, { weekday: 'long' })

  return (
    <section className="td hm">

      {remind && (
        <div className="td-report">
          <button className="wk-report" onClick={onOpenReport} aria-label="Report day: fill in and send your weekly report. Open">
            <span className="td-report-ic" aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5M9 13h6M9 17h4" /></svg>
            </span>
            <span className="wk-report-mid">
              <strong>Report day</strong>
              <small>Fill in your weekly report and send it this morning</small>
            </span>
          </button>
          <button className="td-report-x" onClick={() => void patchReport(reportWeek, () => ({ reminderOff: true }))} aria-label="Hide report reminder">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </div>
      )}

      {backedUp && <p className="td-note flash" role="status">{backedUp}</p>}
      {backupRemind && (
        <div className="td-report">
          <button className="wk-report" onClick={() => { shareBackup().then((said) => setBackedUp(said ?? '')).catch((err: Error) => window.alert(err.message)) }} aria-label="Back up your data now">
            <span className="td-report-ic" aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M7 18a4.5 4.5 0 0 1-.5-9A6 6 0 0 1 18 8.5a4 4 0 0 1-.5 9.5M12 12v8M9 17l3 3 3-3" /></svg>
            </span>
            <span className="wk-report-mid">
              <strong>Back up your data</strong>
              <small>{backup.last ? `Last backup ${backupAgo(today, backup.last).toLowerCase()}` : 'No backup yet'} · tap to save one</small>
            </span>
          </button>
          <button className="td-report-x" onClick={snoozeBackupReminder} aria-label="Hide backup reminder for 7 days">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </div>
      )}

      {/* The masthead: the hello on the small line, then the day's word (tap it to switch training and rest). */}
      <header className="hm-head" {...swipe}>
        <h1 className="visually-hidden">{`${date === today ? `${greetingFor(now.getHours())}, ${name}` : formatDay(date, { weekday: 'long', day: 'numeric', month: 'long' })}. ${training ? `Training day${workout ? `, ${workout.name}` : ''}` : 'Rest day'}`}</h1>
        <small className="hm-kick">
          {date === today
            ? <span><span className="pt-hello" data-phase={skyAt(now).phase}>{greetingFor(now.getHours())}</span>, {name}</span>
            : <span>{formatDay(date, { day: 'numeric', month: 'long' })}</span>}
          {date !== today && <button className="td-back" onClick={() => onDateChange(today)}>Today</button>}
        </small>
        <div className="hm-line">
          <DayWord word={word} rest={!training} onToggle={() => void schedule.switchDay(date, training ? 'rest' : 'training')} />
          <span key={date} className={`hm-day ${shown.dir}`} aria-hidden="true">{weekday}</span>
        </div>
      </header>

      {plateWorks() ? (
        <Plate
          date={date}
          data={{ rest: !training, eaten: day.eaten, target: day.target, back }}
          onDay={(dir) => onDateChange(addDays(date, dir))}
          label={`${k(Math.abs(left))} kcal ${Math.round(left) < 0 ? 'over' : 'left'} of ${k(day.target.kcal)}. ${grams.join(', ')}.${training && lifts.length ? ` ${done} of ${lifts.length} lifts done.` : ''} Tap to turn it over, swipe for another day`}
        />
      ) : (
        <div className="td-hero" {...swipe}>
          <FuelBar day={date} eaten={day.eaten.kcal} target={day.target.kcal} lifts={lifts} rest={!training} />
          <Budget compact eaten={day.eaten} target={day.target} />
        </div>
      )}
      <Water date={date} ml={water?.ml ?? 0} goal={waterGoalMl(settings, latestKg)} />

      <div key={`l-${date}`} className={`dayview ${shown.dir}`} {...swipe}>
        <div className="hm-eaten">
          <h2>{date === today ? 'Eaten today' : 'Eaten'}</h2>
          <p>{k(total)} <small>kcal</small></p>
        </div>
        {entries.length > 0
          ? <ul className="hm-list">{[...entries].reverse().map((e) => <EntryRow key={e.id} entry={e} food={e.foodId ? loaded.foods.get(e.foodId) ?? null : null} onUsed={hideHint} onDelete={remove} />)}</ul>
          : <p className="hm-none">Nothing yet. Tap + to add {date === today ? 'your first meal' : 'a meal'}.</p>}
        <button className="hm-copy" onClick={copyYesterday}>{entries.length ? 'Same as yesterday' : `Copy ${formatDay(yesterday, { weekday: 'long' })}`}</button>
        {showHint && entries.length > 0 && <p className="td-note">Tap a food to change it, swipe left to delete.</p>}
        {notice && <p key={notice} className="td-note flash" role="status">{notice}</p>}
      </div>

      <WeekLine week={week} />
      {schedule.sheets}
    </section>
  )
}

/** One sentence about the week. Any day opens by rolling the plate. */
function WeekLine({ week }: { week: WeekSummary }) {
  // Only days with food logged say anything: an empty day is one you didn't log, not one you didn't eat.
  const banked = week.banked ?? 0, weekOver = banked < 0, amount = Math.abs(banked)
  const per = week.perDayLeft
  if (week.daysLeft === 0 && week.banked === null) return null

  return (
    <p className="td-weektext hm-week">
      {week.daysLeft === 0 ? (
        <><b className={weekOver ? 'over' : ''}>{k(amount)} kcal {weekOver ? 'over' : 'under'}</b> for the week</>
      ) : week.banked === null ? (
        <><b>{k(per?.kcal ?? 0)} kcal a day</b> keeps the week on budget</>
      ) : weekOver ? (
        <><b className="over">{k(amount)} kcal over</b> so far{per && per.kcal > 0 ? ` · aim for ${k(per.kcal)} a day` : ''}</>
      ) : (
        <><b>On track</b> · {k(amount)} kcal banked{per && per.kcal > 0 ? ` · up to ${k(per.kcal)} a day` : ''}</>
      )}
    </p>
  )
}

/** The foods each day's list has already shown, so one you just added slides in and the rest are simply there. */
const seen = new Map<string, Set<number>>()
const isNew = (e: Entry) => seen.has(e.date) && !seen.get(e.date)!.has(e.id!)
function useSeen(date: string, entries: Entry[] | undefined) {
  const ids = entries?.map((e) => e.id).join()
  useEffect(() => {
    if (!entries) return
    // A moment later: on a change of day the list still holds the old day for a beat.
    const t = window.setTimeout(() => seen.set(date, new Set(entries.map((e) => e.id!))), 900)
    return () => window.clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date, ids])
}

/** How far a swipe opens. The row doesn't slide off the left: it stays put and makes room on the right (the name
 *  shortens with an ellipsis), and a rounded Delete button grows into that room. */
const OPEN = -92

/** `food`: the saved food it came from; null = none, undefined = still loading. */
function EntryRow({ entry: e, food, onUsed, onDelete }: { entry: Entry; food?: Food | null; onUsed: () => void; onDelete: (e: Entry) => void }) {
  const [born, setBorn] = useState(() => isNew(e))
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState(false)
  const [amount, setAmount] = useState(String(e.amount))
  const [drag, setDrag] = useState<number | null>(null)
  const t0 = useRef<{ x: number; y: number; base: number; axis?: 'h' | 'v' } | null>(null)
  // Only one row open at a time, as on iOS: opening this one closes any other.
  useEffect(() => {
    const onOther = (ev: Event) => { if ((ev as CustomEvent).detail !== e.id) setOpen(false) }
    window.addEventListener('entry-open', onOther)
    return () => window.removeEventListener('entry-open', onOther)
  }, [e.id])

  const onStart = (ev: TouchEvent) => {
    ev.stopPropagation()
    const t = ev.touches[0]
    t0.current = { x: t.clientX, y: t.clientY, base: open ? OPEN : 0 }
  }
  const onMove = (ev: TouchEvent) => {
    const s = t0.current
    if (!s) return
    const t = ev.touches[0]
    const mx = t.clientX - s.x
    const my = t.clientY - s.y
    if (!s.axis) {
      if (Math.abs(mx) < 8 && Math.abs(my) < 8) return
      s.axis = Math.abs(mx) > Math.abs(my) ? 'h' : 'v'
    }
    if (s.axis === 'h') setDrag(Math.max(OPEN - 24, Math.min(0, s.base + mx)))
  }
  const lastTouchTap = useRef(0)
  const tap = () => { onUsed(); if (open) setOpen(false); else setEditing((v) => !v) }
  // Taps from touch are handled in onEnd; this is for mouse and keyboard only.
  const onClick = () => { if (Date.now() - lastTouchTap.current > 700) tap() }
  const onEnd = (ev: TouchEvent) => {
    ev.stopPropagation()
    const s = t0.current
    t0.current = null
    if (s && !s.axis) {
      // A plain tap: handle it here and skip the delayed click iOS would send.
      ev.preventDefault()
      lastTouchTap.current = Date.now()
      tap()
      return
    }
    if (drag !== null) {
      const opening = drag < OPEN / 2
      setOpen(opening)
      if (opening) window.dispatchEvent(new CustomEvent('entry-open', { detail: e.id }))
      onUsed()
    }
    setDrag(null)
  }

  const x = drag ?? (open ? OPEN : 0)
  const save = async () => {
    const v = Number(amount)
    if (v > 0 && v !== e.amount) {
      await undoable(`${e.name} ${fmtAmount(e.amount, e.unit)} → ${fmtAmount(v, e.unit)}`, () => updateEntryAmount(e.id!, v))
    }
    setEditing(false)
  }

  return (
    <li className={`hm-row${born ? ' born' : ''}`} onAnimationEnd={(ev) => { if (ev.animationName === 'hmRow') setBorn(false) }}>
      <div className="entry-swipe">
        <button
          className={`entry-del${drag !== null ? ' dragging' : ''}`}
          style={{ visibility: x < 0 ? 'visible' : 'hidden', '--p': Math.min(1, x / OPEN) } as CSSProperties}
          onClick={() => onDelete(e)} aria-label={`Delete ${e.name}`} tabIndex={open ? 0 : -1}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" /></svg>
          Delete
        </button>
        <div
          className={`td-face${drag !== null ? ' dragging' : ''}`}
          style={{ '--sw': `${-x}px` } as CSSProperties}
          onTouchStart={onStart} onTouchMove={onMove} onTouchEnd={onEnd}
          onClick={onClick}
          role="button" tabIndex={0} aria-expanded={editing} aria-label={`${e.name}, ${k(e.kcal)} kcal. Tap to edit`}
          onKeyDown={(ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); setEditing((v) => !v) } }}
        >
          <span className="hm-pic" aria-hidden="true">{food !== undefined && <FoodPic food={{ ...e, ...(food && { name: food.name, pic: food.pic, photo: food.photo, category: food.category, unit: food.unit, servingLabel: food.servingLabel }) }} />}</span>
          <div className="td-text">
            <strong>{e.name}{e.estimate && <span className="tag">est.</span>}</strong>
            <span>{fmtAmount(e.amount, e.unit)} · {time(e.createdAt)}</span>
          </div>
          <span className="td-kcal">{k(e.kcal)}</span>
        </div>
      </div>
      {editing && (
        <div className="td-detail">
          <div className="td-detail-macros">
            <span><i style={{ background: 'var(--protein)' }} />{r1(e.protein)}g protein</span>
            <span><i style={{ background: 'var(--carbs)' }} />{r1(e.carbs)}g carbs</span>
            <span><i style={{ background: 'var(--fat)' }} />{r1(e.fat)}g fat</span>
          </div>
          <form className="entry-edit" onSubmit={(ev) => { ev.preventDefault(); save() }}>
            <input type="number" {...NUM} step="any" min="0" value={amount} onChange={(ev) => setAmount(ev.target.value)} aria-label="Amount" />
            <button type="submit" className="primary">Save</button>
            <button type="button" className="danger" onClick={() => onDelete(e)}>Delete</button>
          </form>
          <WhenSwitch entry={e} />
        </div>
      )}
    </li>
  )
}

/** Morning / Afternoon / Evening for one logged item. Moving it keeps the minutes, only the hour changes. */
function WhenSwitch({ entry: e }: { entry: Entry }) {
  const eaten = new Date(e.createdAt)
  // After midnight it's the end of this day, not the next morning.
  const late = isNight(eaten) && toKey(eaten) > e.date
  const at = late ? TIMES.length - 1 : TIMES.findIndex((t) => eaten.getHours() < t.until)
  const move = (i: number) => {
    if (i === at) return
    const d = new Date(e.createdAt)
    if (late) d.setDate(d.getDate() - 1)
    d.setHours([9, 14, 19][i])
    undoable(`${e.name} → ${TIMES[i].label}`, () => updateEntryTime(e.id!, d.getTime()))
  }
  return (
    <div className="unit-seg td-when" role="radiogroup" aria-label="Part of the day" style={{ '--n': 3, '--i': at } as CSSProperties}>
      <span className="unit-thumb" aria-hidden />
      {TIMES.map((t, i) => (
        <button key={t.key} type="button" role="radio" aria-checked={i === at} onClick={() => move(i)}>{t.label}</button>
      ))}
    </div>
  )
}
