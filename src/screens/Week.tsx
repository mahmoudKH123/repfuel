import type { CSSProperties, KeyboardEvent } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { setDayType } from '../db/repo'
import { undoable } from '../db/undo'
import { addDays, formatDay } from '../logic/dates'
import { reportDue } from '../logic/report'
import { defaultDayType, type DaySummary } from '../logic/budget'
import { useSettings, useWeek } from '../ui/hooks'
import { Budget } from '../ui/Budget'
import { useFill, useSwipe } from '../ui/motion'
import { FuelBar, type Lift } from '../ui/FuelBar'

interface Props {
  date: string
  today: string
  onDateChange: (d: string) => void
  onOpenDay: (d: string) => void
  onOpenReport: () => void
}

const k = (v: number) => Math.round(v).toLocaleString('en-US')

export function Week({ date, today, onDateChange, onOpenDay, onOpenReport }: Props) {
  const settings = useSettings()
  const week = useWeek(date, today)
  const first = week?.days[0].date ?? date
  const last = week?.days[6].date ?? date
  const sessions = useLiveQuery(() => db.sessions.where('date').between(first, last, true, true).toArray(), [first, last])
  const report = useLiveQuery(() => db.reports.get(first), [first])
  const weighed = useLiveQuery(() => db.weights.where('date').between(first, last, true, true).count(), [first, last]) ?? 0
  const swipe = useSwipe(() => onDateChange(addDays(first, 7)), () => onDateChange(addDays(first, -7)))
  if (!week) return null
  const has = (d: string) => week.days.some((x) => x.date === d)
  const isThisWeek = has(today)
  const word = (isThisWeek ? 'This week' : has(addDays(today, -7)) ? 'Last week' : has(addDays(today, 7)) ? 'Next week' : 'Week').toUpperCase()
  const per = week.perDayLeft
  const training = week.days.filter((d) => d.type === 'training')
  // The Fuel Bar's plates: one per training day, lit once that day's workout has been done.
  const lifts: Lift[] = training.map((d) => ({ id: d.date, done: !!sessions?.some((s) => s.date === d.date && s.done.length > 0) }))

  return (
    <section className="td wk">
      <div key={first} className="wk-body" {...swipe}>
        {/* The hero, as on Today: the week's word, the Fuel Bar (the week's calories, training days as plates), the macros. */}
        <div className="td-hero">
          {/* Kicker (dates, and a way back when on another week), then the big word with the week arrows beside it. */}
          <div className="td-tag wk-head">
            <h1 className="visually-hidden">{word.toLowerCase().replace(/^./, (c) => c.toUpperCase())}</h1>
            <small className="wk-kick">
              <span>{formatDay(first, { day: 'numeric', month: 'short' })} – {formatDay(last, { day: 'numeric', month: 'short' })} · {training.length} training, {7 - training.length} rest</span>
              {!isThisWeek && <button className="td-back" onClick={() => onDateChange(today)}>This week</button>}
            </small>
            <b aria-hidden="true">{[...word].map((ch, i) => <span key={i} style={{ '--i': i } as CSSProperties}>{ch === ' ' ? '\u00a0' : ch}</span>)}</b>
            <div className="wk-nav">
              <button onClick={() => onDateChange(addDays(first, -7))} aria-label="Previous week">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
              </button>
              <button onClick={() => onDateChange(addDays(first, 7))} aria-label="Next week">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
              </button>
            </div>
          </div>
          <FuelBar scope="week" unit="training days" day={`week-${first}`} eaten={week.eaten.kcal} target={week.pool.kcal} lifts={lifts} rest={training.length === 0} />
          <Budget compact scope="week" eaten={week.eaten} target={week.pool} />
        </div>
        {per && per.kcal > 0 && week.daysLeft > 0 && (
          <p className="td-weektext wk-per">
            <b>{k(per.kcal)} kcal a day</b> {week.daysLeft === 1 ? 'for the last day' : `for the ${week.daysLeft} days left`}
          </p>
        )}

        {isThisWeek && <ReportCard ready={[
          !!(report?.photos.front && report.photos.side && report.photos.back),
          !!report?.oldDiet.trim(),
          !!(report?.sleep.length || report?.cardio.length),
          weighed > 0,
          !!report?.questions.some((q) => q.trim()),
        ].filter(Boolean).length} due={reportDue(first)} onOpen={onOpenReport} />}

        <div className="td-loghead"><h2>Days</h2></div>
        <ul className="wk-list">
          {week.days.map((d, i) => (
            <DayRow
              key={d.date} day={d} index={i} today={today}
              onOpen={() => onOpenDay(d.date)}
              onToggle={() => undoable(
                `${formatDay(d.date)}: ${d.type === 'training' ? 'Training → Rest' : 'Rest → Training'}`,
                () => setDayType(d.date, d.type === 'training' ? 'rest' : 'training', defaultDayType(d.date, settings)),
              )}
            />
          ))}
        </ul>
        <p className="td-note">Tap a day to open it. Tap Training or Rest to switch.</p>
      </div>
    </section>
  )
}

function DayRow({ day: d, index, today, onOpen, onToggle }: { day: DaySummary; index: number; today: string; onOpen: () => void; onToggle: () => void }) {
  const ratio = d.target.kcal ? d.eaten.kcal / d.target.kcal : 0
  const over = ratio > 1.1
  const future = d.date > today
  const isToday = d.date === today
  const fill = useFill(Math.min(1, ratio))
  const training = d.type === 'training'
  // Bar colour = where that day's calories came from (P / C / F).
  const kp = d.eaten.protein * 4, kc = d.eaten.carbs * 4, kf = d.eaten.fat * 9
  const tot = kp + kc + kf
  const bar: CSSProperties = {
    width: `${fill * 100}%`,
    transitionDelay: `${0.1 + index * 0.05}s`,
    ...(tot ? { background: `linear-gradient(90deg, var(--protein) 0 ${(kp / tot) * 100}%, var(--carbs) 0 ${((kp + kc) / tot) * 100}%, var(--fat) 0)` } : {}),
  }
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen() } }

  return (
    <li
      className={`wk-row${isToday ? ' now' : ''}${future ? ' future' : ''}`}
      style={{ animationDelay: `${0.04 + index * 0.04}s` }}
      onClick={onOpen} onKeyDown={onKey} role="button" tabIndex={0}
      aria-label={`${formatDay(d.date, { weekday: 'long', day: 'numeric', month: 'long' })}: ${k(d.eaten.kcal)} of ${k(d.target.kcal)} kcal. Open day`}
    >
      <span className="wk-date" aria-hidden="true">
        <b>{formatDay(d.date, { day: 'numeric' })}</b>
        <small>{formatDay(d.date, { weekday: 'short' })}</small>
      </span>
      <span className="wk-mid">
        <span className="wk-top">
          <strong>{isToday ? 'Today' : formatDay(d.date, { weekday: 'long' })}</strong>
          <button
            className={`wk-type${training ? '' : ' rest'}`}
            onClick={(e) => { e.stopPropagation(); onToggle() }}
            aria-label={`${training ? 'Training' : 'Rest'} day, tap to switch`}
          >
            <i aria-hidden="true" />{training ? 'Training' : 'Rest'}
          </button>
        </span>
        <span className="wk-bar" aria-hidden="true"><span style={bar} /></span>
        {d.eaten.kcal > 0 && (
          <span className="wk-macros" aria-hidden="true">
            <span><i style={{ background: 'var(--protein)' }} />{k(d.eaten.protein)}g</span>
            <span><i style={{ background: 'var(--carbs)' }} />{k(d.eaten.carbs)}g</span>
            <span><i style={{ background: 'var(--fat)' }} />{k(d.eaten.fat)}g</span>
          </span>
        )}
      </span>
      <span className={`wk-kcal${over ? ' over' : ''}`}>
        {k(d.eaten.kcal)}
        <small>of {k(d.target.kcal)}</small>
      </span>
    </li>
  )
}

/** Opens this week's report: how many of its 5 parts have something in, and when it's due. */
function ReportCard({ ready, due, onOpen }: { ready: number; due: string; onOpen: () => void }) {
  const C = 2 * Math.PI * 15
  const fill = useFill(ready / 5)
  return (
    <button className="wk-report" onClick={onOpen} aria-label={`Weekly report: ${ready} of 5 parts filled. Due ${formatDay(due, { weekday: 'long' })}. Open`}>
      <span className="wk-report-ring" aria-hidden="true">
        <svg viewBox="0 0 36 36"><circle cx="18" cy="18" r="15" /><circle cx="18" cy="18" r="15" style={{ strokeDasharray: C, strokeDashoffset: C * (1 - fill) }} /></svg>
        <b>{ready}</b>
      </span>
      <span className="wk-report-mid">
        <strong>Weekly report</strong>
        <small>{ready === 5 ? 'Ready to export' : `${ready} of 5 parts filled`} · due {formatDay(due, { weekday: 'short', day: 'numeric', month: 'short' })}</small>
      </span>
      <svg className="wk-report-go" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
    </button>
  )
}
