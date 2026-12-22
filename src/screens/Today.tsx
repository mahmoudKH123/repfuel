import { useEffect, useRef, useState, type CSSProperties, type TouchEvent } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { backupAgo, backupDue } from '../logic/backupDue'
import { shareBackup, snoozeBackupReminder, useBackupStamp } from '../ui/backupStamp'
import { db } from '../db/db'
import type { Entry } from '../db/types'
import { copyDay, deleteEntry, patchReport, setDayType, updateEntryAmount, updateEntryTime } from '../db/repo'
import { undoable } from '../db/undo'
import { addDays, formatDay, weekStart } from '../logic/dates'
import { reportDue } from '../logic/report'
import { defaultDayType, type WeekSummary } from '../logic/budget'
import { dayIndex, weekOf } from '../logic/schedule'
import { useNow, useSettings, useWeek } from '../ui/hooks'
import { fmtAmount } from '../ui/format'
import { useSwipe } from '../ui/motion'
import { Budget } from '../ui/Budget'
import { FuelBar, type Lift } from '../ui/FuelBar'
import { Water } from '../ui/Water'
import { PageTitle } from '../ui/PageTitle'
import { greetingFor, skyAt } from '../logic/sun'
import { waterGoalMl } from '../logic/water'
import { NUM } from '../ui/keys'

interface Props {
  date: string
  today: string
  onDateChange: (d: string) => void
  onAdd: () => void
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

export function Today({ date, today, onDateChange, onAdd, onOpenReport }: Props) {
  const settings = useSettings()
  const now = useNow()
  const name = settings.name || 'Mahmoud'
  const week = useWeek(date, today)
  const entries = useLiveQuery(() => db.entries.where('date').equals(date).sortBy('createdAt'), [date]) ?? []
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
  const remove = (e: Entry) => undoable(`Removed ${e.name}`, () => deleteEntry(e.id!))
  const [shown, setShown] = useState({ date, dir: '' })
  if (shown.date !== date) setShown({ date, dir: date > shown.date ? 'next' : 'prev' })
  const swipe = useSwipe(() => onDateChange(addDays(date, 1)), () => onDateChange(addDays(date, -1)))

  // The giant word: the workout planned (or done) on this day, or REST.
  const planWeek = weekOf(date)
  const plan = useLiveQuery(() => db.weeks.get(planWeek), [planWeek])
  const planDays = useLiveQuery(() => db.plan.toArray(), [])
  const session = useLiveQuery(() => db.sessions.where('date').equals(date).first(), [date])
  const exercises = useLiveQuery(() => db.exercises.toArray(), [])

  const day = week?.days.find((d) => d.date === date)
  if (!week || !day) return null

  const yesterday = addDays(date, -1)
  const copyYesterday = async () => {
    const count = await undoable(
      (c) => (c ? `Copied ${c} item${c === 1 ? '' : 's'} from ${formatDay(yesterday)}` : null),
      () => copyDay(yesterday, date),
    )
    if (!count) setNotice(`Nothing logged on ${formatDay(yesterday)}`)
  }

  const training = day.type === 'training'
  const doneId = session && session.done.length > 0 ? session.dayId : undefined
  const workout = planDays?.find((d) => d.id === (doneId ?? plan?.days[dayIndex(planWeek, date)]))
  const word = (training ? workout?.short || 'Train' : 'Rest').toUpperCase()
  // The Fuel Bar's plates: one per exercise, lit once it's done.
  const lifts: Lift[] = (workout?.exerciseIds ?? []).flatMap((id) => (exercises?.some((e) => e.id === id) ? [{ id, done: !!session?.done.includes(id) }] : []))
  const toggleType = () => undoable(
    `${formatDay(date)}: ${training ? 'Training → Rest' : 'Rest → Training'}`,
    () => setDayType(date, training ? 'rest' : 'training', defaultDayType(date, settings)),
  )
  const groups = TIMES.map((t, i) => ({
    ...t,
    items: entries.filter((e) => { const h = new Date(e.createdAt).getHours(); return h < t.until && (i === 0 || h >= TIMES[i - 1].until) }),
  })).filter((g) => g.items.length)

  return (
    <section className="td">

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

      {backupRemind && (
        <div className="td-report">
          <button className="wk-report" onClick={() => void shareBackup()} aria-label="Back up your data now">
            <span className="td-report-ic" aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M7 18a4.5 4.5 0 0 1-.5-9A6 6 0 0 1 18 8.5a4 4 0 0 1-.5 9.5M12 12v8M9 17l3 3 3-3" /></svg>
            </span>
            <span className="wk-report-mid">
              <strong>Back up your data</strong>
              <small>{backup.last ? `Last backup ${backupAgo(today, backup.last).toLowerCase()}` : 'No backup yet'} · save it to Files</small>
            </span>
          </button>
          <button className="td-report-x" onClick={snoozeBackupReminder} aria-label="Hide backup reminder for 7 days">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </div>
      )}

      {/* The top, as on Train: the masthead, then the week under it (the day picker stays put while the day
          changes, so its date bubble can glide to the new day). */}
      <div className="dayview td-top" {...swipe}>
        {/* The masthead: the hello on the small line, the day's word, and the Training / Rest switch on the right. */}
        <PageTitle
          key={word}
          label={`${date === today ? `${greetingFor(now.getHours())}, ${name}` : formatDay(date, { weekday: 'long', day: 'numeric', month: 'long' })}. ${training ? `Training day${workout ? `, ${workout.name}` : ''}` : 'Rest day'}`}
          kicker={date === today
            ? <><span className="pt-hello" data-phase={skyAt(now).phase}>{greetingFor(now.getHours())}</span>, {name}</>
            : `${formatDay(date, { weekday: 'long' })} · ${formatDay(date, { day: 'numeric', month: 'long' })}`}
          kickerExtra={date !== today && <button className="td-back" onClick={() => onDateChange(today)}>Today</button>}
          word={word}
          outlined={!training}
          action={
            <button className={`pt-pill${training ? '' : ' rest'}`} onClick={toggleType} aria-label={`Switch to ${training ? 'rest' : 'training'} day`}>
              {training ? (session?.finishedAt ? 'Done' : 'Training') : 'Rest'}
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7 4L3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7" /></svg>
            </button>
          }
        />
        <WeekLine week={week} date={date} today={today} onPick={onDateChange} />
      </div>
      <div key={`b-${date}`} className={`dayview ${shown.dir}`} {...swipe}>
        {/* The hero: the Fuel Bar (calories in the cell, lifts as plates), then the macros. */}
        <div className="td-hero">
          <FuelBar day={date} eaten={day.eaten.kcal} target={day.target.kcal} lifts={lifts} rest={!training} />
          <Budget compact eaten={day.eaten} target={day.target} />
        </div>
        <Water date={date} ml={water?.ml ?? 0} sips={water?.sips.length ?? 0} goal={waterGoalMl(settings, latestKg)} />
      </div>
      <div key={`l-${date}`} className={`dayview ${shown.dir}`} {...swipe}>
        <div className="td-loghead">
          <h2>Logged</h2>
          {entries.length > 0 && <button className="td-link" onClick={copyYesterday}>Same as yesterday</button>}
        </div>

        {groups.map((g) => (
          <div key={g.key} className="td-group">
            <h3>{g.label}<span>{k(g.items.reduce((t, e) => t + e.kcal, 0))} kcal</span></h3>
            <ul className="td-list">
              {g.items.map((e, i) => <EntryRow key={e.id} entry={e} index={i} onUsed={hideHint} onDelete={remove} />)}
            </ul>
          </div>
        ))}

        <div className="td-group">
          {entries.length === 0 && <h3>Nothing yet</h3>}
          <div className="td-list td-actions">
            <button className="td-addrow" onClick={onAdd}>
              <span className="td-plus" aria-hidden="true"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round"><path d="M12 4v16M4 12h16" /></svg></span>Add food
            </button>
            {entries.length === 0 && (
              <button className="td-addrow quiet" onClick={copyYesterday}>
                <span aria-hidden="true">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M17 2.5l3 3-3 3" /><path d="M4 11.5v-1a5 5 0 0 1 5-5h11" /><path d="M7 21.5l-3-3 3-3" /><path d="M20 12.5v1a5 5 0 0 1-5 5H4" /></svg>
                </span>Copy {formatDay(yesterday, { weekday: 'long' })}
              </button>
            )}
          </div>
        </div>
        {showHint && entries.length > 0 && <p className="td-note">Tap a food to change it, swipe left to delete.</p>}
        {notice && <p key={notice} className="td-note flash" role="status">{notice}</p>}
      </div>
    </section>
  )
}

/** A day "fits" when it lands within 10% of its own calorie target. */
const FIT = 0.1

/** Seven days as dots (also the day picker) and one sentence about the week. The picked day wears a bubble with its date
 *  (green on today, ink on any other day) that glides between days; today keeps its green ring when another day is picked. */
function WeekLine({ week, date, today, onPick }: { week: WeekSummary; date: string; today: string; onPick: (d: string) => void }) {
  const sel = Math.max(0, week.days.findIndex((d) => d.date === date))
  const done = week.days.filter((d) => d.date < today)
  const banked = done.reduce((t, d) => t + d.target.kcal - d.eaten.kcal, 0)
  const weekOver = week.daysLeft === 0 ? week.left.kcal < 0 : banked < 0
  const amount = week.daysLeft === 0 ? Math.abs(week.left.kcal) : Math.abs(banked)
  const per = week.perDayLeft

  return (
    <div className="td-week">
      <div className="td-dots" role="list" aria-label="This week" style={{ '--sel': sel } as CSSProperties}>
        <span className={`td-bubble${date === today ? ' now' : ''}`} aria-hidden="true">
          <i key={date}><b>{Number(date.slice(8))}</b></i>
        </span>
        {week.days.map((d) => {
          const ratio = d.target.kcal ? d.eaten.kcal / d.target.kcal : 0
          const state = d.date > today ? 'future' : d.date === today ? 'now'
            : d.eaten.kcal === 0 ? 'empty' : ratio > 1 + FIT ? 'over' : ratio < 1 - FIT ? 'under' : 'fit'
          return (
            <button
              key={d.date} role="listitem" className={`td-dot ${state}${d.date === date ? ' sel' : ''}`}
              onClick={() => onPick(d.date)}
              aria-label={`${formatDay(d.date, { weekday: 'long' })}: ${k(d.eaten.kcal)} of ${k(d.target.kcal)} kcal`}
              aria-current={d.date === date ? 'date' : undefined}
            >
              <span>{formatDay(d.date, { weekday: 'narrow' })}</span>
              <i aria-hidden="true" />
            </button>
          )
        })}
      </div>
      <p className="td-weektext">
        {week.daysLeft === 0 ? (
          <><b className={weekOver ? 'over' : ''}>{k(amount)} kcal {weekOver ? 'over' : 'under'}</b> for the week</>
        ) : done.length === 0 ? (
          <><b>{k(per?.kcal ?? 0)} kcal a day</b> keeps the week on budget</>
        ) : weekOver ? (
          <><b className="over">{k(amount)} kcal over</b> so far{per && per.kcal > 0 ? ` · aim for ${k(per.kcal)} a day` : ''}</>
        ) : (
          <><b>On track</b> · {k(amount)} kcal banked{per && per.kcal > 0 ? ` · up to ${k(per.kcal)} a day` : ''}</>
        )}
      </p>
    </div>
  )
}

/** How far a swipe opens. The row doesn't slide off the left: it stays put and makes room on the right (the name
 *  shortens with an ellipsis), and a rounded Delete button grows into that room. */
const OPEN = -92

function EntryRow({ entry: e, index, onUsed, onDelete }: { entry: Entry; index: number; onUsed: () => void; onDelete: (e: Entry) => void }) {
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
  const kp = e.protein * 4, kc = e.carbs * 4, kf = e.fat * 9
  const tot = kp + kc + kf || 1
  // Small P/C/F pill on the left: where this food's calories come from.
  const mark = { background: `linear-gradient(180deg, var(--protein) 0 ${(kp / tot) * 100}%, var(--carbs) 0 ${((kp + kc) / tot) * 100}%, var(--fat) 0)` } as CSSProperties

  const save = async () => {
    const v = Number(amount)
    if (v > 0 && v !== e.amount) {
      await undoable(`${e.name} ${fmtAmount(e.amount, e.unit)} → ${fmtAmount(v, e.unit)}`, () => updateEntryAmount(e.id!, v))
    }
    setEditing(false)
  }

  return (
    <li className="td-row" style={{ animationDelay: `${0.05 + index * 0.05}s` }}>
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
          <span className="td-mark" style={mark} aria-hidden="true" />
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
  const hour = new Date(e.createdAt).getHours()
  const at = TIMES.findIndex((t) => hour < t.until)
  const move = (i: number) => {
    if (i === at) return
    const d = new Date(e.createdAt)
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
