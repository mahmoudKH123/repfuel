import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import type { Exercise, PlanDay, WeekPlan, WeightUnit } from '../db/types'
import { addExerciseToDay, ensureWeek, getSettings, removeExerciseFromDay, saveExercise, saveWeek, setSetsDone, toggleExerciseDone } from '../db/repo'
import { addDays } from '../logic/dates'
import { applyWeights, cancelAttempt, describeChange, fmtWeight, recordAttempt, restFor, startAttempt, tapSet, volumeKg } from '../logic/train'
import { undoable } from '../db/undo'
import { DEFAULT_WEEK, WEEKDAYS, dayIndex, findFrom, missedDays, mondayOf, reshuffle, type Reshuffle } from '../logic/schedule'
import { useCountUp, useSwipe } from '../ui/motion'
import { Stepper } from '../ui/Stepper'
import { PlateBar } from '../ui/PlateBar'
import { GymDock } from '../ui/GymDock'
import { loadRest, storeRest, type Rest } from '../ui/rest'
import { useSettings } from '../ui/hooks'
import { haptic } from '../ui/haptic'
import { GlyphMinus, GlyphPlus } from '../ui/icons'

const fmt = (v: number) => Math.round(v).toLocaleString('en-US')
const FULL_DAY = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

type Overflow = { plan: WeekPlan; r: Reshuffle }

export function Train({ today }: { today: string }) {
  const week = mondayOf(today)
  const ti = dayIndex(week, today)
  const plan = useLiveQuery(() => db.plan.orderBy('order').toArray(), [])
  const exercises = useLiveQuery(() => db.exercises.toArray(), [])
  const sessions = useLiveQuery(() => db.sessions.where('date').between(week, addDays(week, 6), true, true).toArray(), [week])
  const wp = useLiveQuery(() => db.weeks.get(week), [week])
  const [editing, setEditing] = useState(false)
  const [celebrate, setCelebrate] = useState(false)
  const [sheet, setSheet] = useState<number | null>(null)
  const [overflow, setOverflow] = useState<Overflow | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const [shuffleKey, setShuffleKey] = useState(0)
  const settings = useSettings()
  // Set by set (with the auto rest timer) unless switched off in Settings.
  const tracking = settings?.setTracking ?? true
  const [picked, setPicked] = useState<string | null>(null)
  // Which way the exercise slides in: from the right going forward (or moving on by itself), from the left going back.
  const [dir, setDir] = useState<'next' | 'prev'>('next')
  const [rest, setRestState] = useState<Rest | null>(loadRest)
  const setRest = useCallback((r: Rest | null) => { storeRest(r); setRestState(r) }, [])
  const endRest = useCallback(() => setRest(null), [setRest])

  useEffect(() => { ensureWeek(week, today) }, [week, today])
  useEffect(() => {
    if (!toast) return
    const t = window.setTimeout(() => setToast(null), 3800)
    return () => window.clearTimeout(t)
  }, [toast])

  const byId = useMemo(() => new Map((exercises ?? []).map((e) => [e.id, e])), [exercises])
  const days = useMemo(() => new Map((plan ?? []).map((d) => [d.id, d])), [plan])
  // Days this week where something was ticked, and what was trained there.
  const trained = useMemo(() => {
    const m = new Map<number, string>()
    for (const s of sessions ?? []) if (s.done.length > 0 && s.date <= today) m.set(dayIndex(week, s.date), s.dayId)
    return m
  }, [sessions, week, today])

  const todaySession = sessions?.find((s) => s.date === today)
  const trainedToday = trained.has(ti)
  const from = trainedToday ? ti + 1 : ti
  const nameOf = (id: string) => days.get(id)?.name ?? 'Rest'

  const describe = (r: Reshuffle) => r.moved.length
    ? r.moved.slice(0, 2).map((m) => `${days.get(m.id)?.short ?? m.id} → ${WEEKDAYS[m.to]}`).join(', ')
    : 'Week updated'

  /** Saves a reshuffled week. `quiet`: a change you made (the undo pill says it), so no toast. */
  const apply = async (next: WeekPlan, r: Reshuffle, msg?: string, quiet = false) => {
    if (r.drop.length) { setOverflow({ plan: next, r }); return }
    await saveWeek({ ...next, days: r.days }, today)
    setShuffleKey((k) => k + 1)
    if (!quiet) setToast(msg ? `${msg} · ${describe(r)}` : describe(r))
  }

  // Auto-skip: a training day that passed with nothing ticked gets fitted into the rest of the week.
  useEffect(() => {
    if (!wp || !sessions || overflow || wp.declined) return
    const missed = missedDays(wp, ti, trained)
    if (!missed.length) return
    const next = { ...wp, missed: [...wp.missed, ...missed] }
    const names = missed.map((i) => days.get(wp.days[i])?.short ?? wp.days[i]).join(', ')
    apply(next, reshuffle(next, from, trained), `Missed ${names}`)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wp, sessions, ti])

  if (!plan || !exercises || !sessions || !wp) return null

  const dayId = trainedToday && todaySession ? todaySession.dayId : wp.days[ti]
  const day = days.get(dayId)
  const session = todaySession?.dayId === dayId ? todaySession : undefined
  const done = new Set(session?.done ?? [])
  const list = (day?.exerciseIds ?? []).map((id) => byId.get(id)).filter((e): e is Exercise => !!e)
  const nextIdx = wp.days.findIndex((d, i) => i > ti && d !== 'rest')
  const upNext = nextIdx >= 0 ? `${WEEKDAYS[nextIdx]} · ${nameOf(wp.days[nextIdx])}` : undefined

  /** Undo of a tick brings that exercise back to the Now card and drops a finish screen it opened. */
  const backTo = (id: string, prevRest: Rest | null) => () => { setPicked(id); setCelebrate(false); setRest(prevRest) }
  const toggle = async (id: string) => {
    const e = byId.get(id)
    const justFinished = await undoable(`${done.has(id) ? 'Unticked' : 'Ticked'} ${e?.name ?? 'exercise'}`,
      () => toggleExerciseDone(today, dayId, id, list.map((x) => x.id)), { onUndo: backTo(id, rest) })
    if (justFinished) { setRest(null); setCelebrate(true) }
  }
  const setsOf = (e: Exercise) => (done.has(e.id) ? e.sets : Math.min(session?.sets?.[e.id] ?? 0, e.sets))
  /** Set tracking: tap a set dot. A new set ticked starts the rest timer (unless the workout just ended). */
  const tapDot = async (e: Exercise, k: number) => {
    const was = setsOf(e)
    const n = tapSet(was, k, e.sets)
    haptic()
    const label = n > was ? `${e.name} set ${n} of ${e.sets} done` : `${e.name} back to ${n} of ${e.sets} sets`
    const justFinished = await undoable(label, () => setSetsDone(today, dayId, e.id, n, e.sets, list.map((x) => x.id)),
      { onUndo: backTo(e.id, rest) })
    if (justFinished) { setRest(null); setCelebrate(true); return }
    if (n <= was) return
    if (n >= e.sets) moveOn(e.id)
    const i = list.indexOf(e)
    const after = list.slice(i + 1).concat(list.slice(0, i)).find((x) => !done.has(x.id) && x.id !== e.id)
    const next = n < e.sets ? `${e.name} · set ${n + 1} of ${e.sets}` : after ? after.name : 'Last sets'
    const total = restFor(e, settings?.restSec)
    setRest({ endsAt: Date.now() + total * 1000, total, next })
  }
  /** With set tracking on, the big check does all sets at once (or clears them). */
  const checkAll = async (e: Exercise) => {
    const was = done.has(e.id)
    const justFinished = await undoable(`${was ? 'Unticked' : 'Ticked'} ${e.name}`,
      () => setSetsDone(today, dayId, e.id, was ? 0 : e.sets, e.sets, list.map((x) => x.id)), { onUndo: backTo(e.id, rest) })
    if (justFinished) { setRest(null); setCelebrate(true) } else if (!was) moveOn(e.id)
  }
  const tick = (e: Exercise) => (tracking ? checkAll(e) : toggle(e.id).then(() => { if (!done.has(e.id)) moveOn(e.id) }))
  /** The finished exercise leaves the Now card after its check has played; the next open one slides in. */
  const moveOn = (id: string) => window.setTimeout(() => { setDir('next'); setPicked((p) => (p === id || p === null ? null : p)) }, 650)
  const pick = (id: string) => {
    setDir('next')
    setPicked(id)
    window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  }

  /** Rest on a day = can't train: everything still owed is re-fitted into the open days. */
  const restOn = (i: number) => {
    const next = { ...wp, blocked: [...new Set([...wp.blocked, i])], declined: false }
    const r = reshuffle(next, from, trained)
    undoable(`${i === ti ? 'Rest today' : `Rest ${WEEKDAYS[i]}`} · ${describe(r)}`, () => apply(next, r, undefined, true))
  }
  /** Put a workout on a day; if it's already on another day the two swap. */
  const setDay = async (i: number, id: string) => {
    const d = [...wp.days]
    const j = findFrom(d, id, from)
    if (j >= 0 && j !== i) d[j] = d[i]
    d[i] = id
    await undoable(`${WEEKDAYS[i]} → ${nameOf(id)}`, () => saveWeek({
      ...wp, days: d, blocked: wp.blocked.filter((b) => b !== i),
      owed: wp.owed.includes(id) ? wp.owed : [...wp.owed, id], dropped: wp.dropped.filter((x) => x !== id),
    }, today))
    setShuffleKey((k) => k + 1)
  }
  /** Straight back to the normal week (Settings, else the default), no questions: days already trained stay,
   *  past days that weren't trained are just left as missed (not re-fitted), today onwards is the normal plan. */
  const resetWeek = async () => {
    const normal = (await getSettings()).trainingWeek ?? DEFAULT_WEEK
    const d = normal.map((x, i) => (i < from ? (trained.get(i) ?? x) : x))
    const missed = d.flatMap((x, i) => (i < ti && x !== 'rest' && !trained.has(i) ? [i] : []))
    const owed = d.filter((x, i) => x !== 'rest' && i >= from)
    await undoable('Back to your normal week', () => saveWeek({ ...wp, days: d, owed, blocked: [], dropped: [], missed, declined: false }, today))
    setShuffleKey((k) => k + 1)
  }

  const current = (picked ? list.find((e) => e.id === picked) : undefined) ?? list.find((e) => !done.has(e.id))
  /** Swipe the exercise (or tap its arrows): the next one still to do that way round, else simply the neighbour. */
  const step = (d: 1 | -1) => {
    if (!current) return
    const i = list.indexOf(current), n = list.length
    const ring = Array.from({ length: n - 1 }, (_, k) => list[(i + d * (k + 1) + n * 2) % n])
    const to = ring.find((e) => !done.has(e.id)) ?? ring[0]
    if (to) { haptic(); setDir(d === 1 ? 'next' : 'prev'); setPicked(to.id) }
  }
  const finished = !!session?.finishedAt
  /** Up next, like a to-do list: lifts still to do first, starting with the one after this one (so the top row is
   *  "Next"), then the ones you've crossed off at the bottom, in workout order. */
  const upOrder = (() => {
    if (!current) return list
    const i = list.indexOf(current), n = list.length
    const ring = Array.from({ length: n - 1 }, (_, k) => list[(i + k + 1) % n])
    return [...ring.filter((e) => !done.has(e.id)), ...list.filter((e) => e.id !== current.id && done.has(e.id))]
  })()
  /** The lift after the one you're on: the next still to do going forward (what the › arrow would pick). */
  const nextEx = (() => {
    if (!current) return undefined
    const i = list.indexOf(current), n = list.length
    return Array.from({ length: n - 1 }, (_, k) => list[(i + k + 1) % n]).find((e) => !done.has(e.id))
  })()

  return (
    <section className={`td tr${day && !editing ? ' docked' : ''}`}>
      {/* The week on top, as before: tap a day to change it. */}
      <WeekStrip
        wp={wp} ti={ti} trained={trained} todayId={dayId} shuffleKey={shuffleKey} days={days}
        onOpen={(i) => setSheet(i)}
      />
      {wp.dropped.length > 0 && <p className="tr-dropped">Skipped this week: {wp.dropped.map(nameOf).join(', ')}</p>}

      {!day ? (
        <RestCard
          nextName={upNext}
          onTrain={nextIdx >= 0 ? () => setDay(ti, wp.days[nextIdx]) : undefined}
        />
      ) : (
        <div key={dayId} className="tr-body">
          <Hero
            day={day} list={list} done={done} finished={finished} editing={editing}
            next={editing ? undefined : nextEx} onNext={(id) => { haptic(); setDir('next'); setPicked(id) }}
            onEdit={() => setEditing((v) => !v)}
          />
          {editing ? (
            <>
              <ul className="tr-list">
                {list.map((e, i) => (
                  <ExerciseCard key={e.id} e={e} index={i} onRemove={() => undoable(`Removed ${e.name} from ${day.short}`, () => removeExerciseFromDay(day.id, e.id))} />
                ))}
              </ul>
              <AddExercise day={day} />
            </>
          ) : (
            <>
              {current ? (
                <NowCard
                  key={current.id} e={current} pos={list.indexOf(current) + 1} total={list.length} done={done.has(current.id)} dir={dir}
                  setsDone={tracking ? setsOf(current) : null}
                  onDot={(k) => tapDot(current, k)}
                  onPrev={list.length > 1 ? () => step(-1) : undefined} onNext={list.length > 1 ? () => step(1) : undefined}
                />
              ) : (
                <DoneCard
                  today={today} dayName={day.name} list={list} finishedAt={session?.finishedAt}
                  weekDone={trained.size} weekTotal={wp.days.filter((d) => d !== 'rest').length} next={upNext}
                />
              )}
              {list.length > 1 && (
                <div className="td-loghead tr-head2"><h2>{current ? 'Up next' : 'Workout'}</h2></div>
              )}
              <ul className="tr-rows">
                {upOrder.map((e, i) => (
                  <Row
                    key={e.id} e={e} index={i} done={done.has(e.id)} setsDone={tracking ? setsOf(e) : null}
                    onTick={() => (tracking ? checkAll(e) : toggle(e.id))} onPick={() => pick(e.id)}
                  />
                ))}
              </ul>
              <div className="tr-foot">
                {upNext && <span>Next workout · {upNext}</span>}
                {!trainedToday && (
                  <button className="tr-skip" onClick={() => restOn(ti)}>
                    <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" /></svg>
                    Can&apos;t train today
                  </button>
                )}
              </div>
              {current && !celebrate && (
                <GymDock
                  label={tracking ? `Set ${Math.min(setsOf(current) + 1, current.sets)} of ${current.sets}` : current.name}
                  sub={`${current.name} · ${fmtWeight(current.weight)} ${current.unit} × ${current.reps || 'fail'}`}
                  rest={tracking ? rest : null}
                  onLog={() => (tracking ? tapDot(current, setsOf(current)) : tick(current))}
                  onRest={setRest} onRestEnd={endRest}
                />
              )}
            </>
          )}
        </div>
      )}

      {sheet !== null && (
        <DaySheet
          i={sheet} wp={wp} plan={plan} isToday={sheet === ti} locked={sheet < from} from={from}
          onPick={(id) => { setSheet(null); setDay(sheet, id) }}
          onRest={() => { setSheet(null); restOn(sheet) }}
          onReset={() => { setSheet(null); resetWeek() }}
          onClose={() => setSheet(null)}
        />
      )}
      {overflow && (
        <OverflowSheet
          names={overflow.r.drop.map(nameOf)}
          onSkip={async () => {
            const { plan: p, r } = overflow
            setOverflow(null)
            await undoable(`Skipped ${r.drop.map(nameOf).join(', ')} this week`, () => saveWeek({ ...p, days: r.days, dropped: [...p.dropped, ...r.drop] }, today))
            setShuffleKey((k) => k + 1)
          }}
          onSelf={async () => {
            const p = overflow.plan
            setOverflow(null)
            const d = p.days.map((x, i) => (p.blocked.includes(i) || p.missed.includes(i) ? 'rest' : x))
            await undoable('Missed days set to rest', () => saveWeek({ ...p, days: d, declined: true }, today))
            setShuffleKey((k) => k + 1)
            setToast('Tap any day above to set its workout')
          }}
        />
      )}
      {toast && createPortal(<div className={`tr-toast${day && !editing ? ' up' : ''}`} role="status">{toast}</div>, document.body)}
      {celebrate && day && <Celebration name={day.name} list={list} onClose={() => setCelebrate(false)} />}
    </section>
  )
}

/* ---------- Week strip: Mon–Sun, tap a day to change it ---------- */

function WeekStrip({ wp, ti, trained, todayId, shuffleKey, days, onOpen }: {
  wp: WeekPlan; ti: number; trained: Map<number, string>; todayId: string; shuffleKey: number
  days: Map<string, PlanDay>; onOpen: (i: number) => void
}) {
  return (
    <div className="tr-cycle" role="list" aria-label="This week">
      {wp.days.map((planned, i) => {
        const id = i === ti ? todayId : (trained.get(i) ?? planned)
        const rest = id === 'rest'
        const past = i < ti
        const missed = past && !trained.has(i) && wp.missed.includes(i) && !rest
        const label = rest ? (wp.blocked.includes(i) ? 'Off' : 'Rest') : (days.get(id)?.short ?? id)
        return (
          <button
            key={`${i}-${id}-${shuffleKey}`} role="listitem"
            className={`tr-slot${rest ? ' rest' : ''}${i === ti ? ' sel' : ''}${trained.has(i) ? ' ticked' : ''}${past ? ' past' : ''}${missed ? ' missed' : ''}`}
            style={{ animationDelay: `${i * 45}ms` }}
            onClick={() => onOpen(i)}
            aria-label={`${FULL_DAY[i]}: ${rest ? 'rest' : days.get(id)?.name ?? id}${trained.has(i) ? ', done' : ''}`}
          >
            <small>{WEEKDAYS[i][0]}</small>
            <span>{label}</span>
            <i aria-hidden />
          </button>
        )
      })}
    </div>
  )
}

function DaySheet({ i, wp, plan, isToday, locked, from, onPick, onRest, onReset, onClose }: {
  i: number; wp: WeekPlan; plan: PlanDay[]; isToday: boolean; locked: boolean; from: number
  onPick: (id: string) => void; onRest: () => void; onReset: () => void; onClose: () => void
}) {
  const current = wp.days[i]
  return createPortal(
    <div className="wd-backdrop" onClick={onClose}>
      <div className="wd-sheet ds-sheet" role="dialog" aria-label={`${FULL_DAY[i]} workout`} onClick={(e) => e.stopPropagation()}>
        <span className="wd-grab" aria-hidden />
        <h2 className="wd-title">{isToday ? 'Today' : FULL_DAY[i]}</h2>
        {locked ? (
          <p className="ds-note">This day has passed. Past days stay as you trained them.</p>
        ) : (
          <>
            <p className="ds-note">Pick a workout. If it&apos;s on another day, the two swap.</p>
            <div className="ds-grid">
              {plan.map((d, k) => {
                const on = findFrom(wp.days, d.id, from)
                return (
                  <button key={d.id} className={`ds-opt${current === d.id ? ' on' : ''}`} style={{ animationDelay: `${k * 30}ms` }} onClick={() => onPick(d.id)}>
                    <strong>{d.name}</strong>
                    <small>{current === d.id ? 'This day' : on >= 0 ? `Now on ${WEEKDAYS[on]}` : wp.dropped.includes(d.id) ? 'Skipped' : 'Not planned'}</small>
                  </button>
                )
              })}
            </div>
            <button className="ds-rest" onClick={onRest}>
              <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" /></svg>
              {current === 'rest' ? 'Keep as rest day' : "Can't train · reshuffle the week"}
            </button>
          </>
        )}
        <div className="wd-actions">
          <button onClick={onReset}>Reset week</button>
          <button className="primary" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>,
    document.body,
  )
}

function OverflowSheet({ names, onSkip, onSelf }: { names: string[]; onSkip: () => void; onSelf: () => void }) {
  return createPortal(
    <div className="wd-backdrop">
      <div className="wd-sheet ds-sheet" role="alertdialog" aria-label="Week is full">
        <span className="wd-grab" aria-hidden />
        <h2 className="wd-title">Not enough days left</h2>
        <p className="ds-note">
          Everything can&apos;t fit before Sunday without moving into next week.
          Skip <strong>{names.join(' and ')}</strong> this week?
        </p>
        <div className="wd-actions">
          <button onClick={onSelf}>I&apos;ll edit it</button>
          <button className="primary" onClick={onSkip}>Skip {names.join(' + ')}</button>
        </div>
      </div>
    </div>,
    document.body,
  )
}

/* ---------- Summary: straight on the page, like Today ---------- */

function Hero({ day, list, done, finished, editing, next, onNext, onEdit }: {
  day: PlanDay; list: Exercise[]; done: Set<string>; finished: boolean; editing: boolean
  next?: Exercise; onNext: (id: string) => void; onEdit: () => void
}) {
  const total = list.length
  const n = list.filter((e) => done.has(e.id)).length
  const sets = list.reduce((t, e) => t + e.sets, 0)
  const word = day.short.toUpperCase()
  return (
    <div className={`td-hero tr-hero${finished ? ' finished' : ''}`}>
      {/* As on Today and Week: the kicker, the big word (today's workout) with Edit beside it, then the dumbbell. */}
      <div className="td-tag wk-head">
        <h1 className="visually-hidden">{day.name}</h1>
        <small className="wk-kick"><span>{finished ? 'Done' : day.name} · {n} of {total} · {sets} sets</span></small>
        <b aria-hidden="true">{[...word].map((ch, i) => <span key={i} style={{ '--i': i } as CSSProperties}>{ch === ' ' ? '\u00a0' : ch}</span>)}</b>
        <div className="wk-nav">
          <button className={`td-back tr-edit${editing ? ' on' : ''}`} onClick={onEdit}>{editing ? 'Done' : 'Edit'}</button>
        </div>
      </div>
      {/* One slim row: lifts left on the left, the lift after this one on the right (tap it to go there). */}
      {!editing && (
        <div className="tr-sum">
          <div className="tr-sum-left">
            <b>{total - n === 0 ? total : total - n}</b>
            <span>{total - n === 0 ? 'lifts done' : `lift${total - n === 1 ? '' : 's'} left`}</span>
          </div>
          {next ? (
            <button className="tr-sum-next" onClick={() => onNext(next.id)}>
              <small>Next</small>
              <strong>{next.name}</strong>
              <span>{fmtWeight(next.weight)} {next.unit} × {next.reps || 'fail'}</span>
            </button>
          ) : total - n > 0 ? (
            <div className="tr-sum-next last"><small>Next</small><strong>Last lift</strong></div>
          ) : null}
        </div>
      )}
    </div>
  )
}

/** Every exercise done: a game-style "workout complete" moment that says what you did, in real numbers:
 *  the banner, Strength going up a notch (this week's workouts, today's one filling in), today's totals,
 *  then time to rest and what's next. The show plays the first time each day; after that it just sits there. */
function DoneCard({ today, dayName, list, finishedAt, weekDone, weekTotal, next }: {
  today: string; dayName: string; list: Exercise[]; finishedAt?: number; weekDone: number; weekTotal: number; next?: string
}) {
  const [seen] = useState(() => {
    const key = 'repfuel-done-shown'
    const was = localStorage.getItem(key) === today
    if (!was) localStorage.setItem(key, today)
    return was
  })
  const sets = list.reduce((t, e) => t + e.sets, 0)
  const reps = list.reduce((t, e) => t + e.sets * e.reps, 0)
  const total = Math.max(weekTotal, weekDone, 1)
  const at = finishedAt ? new Date(finishedAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : null
  const word = 'COMPLETE'
  return (
    <div className={`tr-now-done tr-gc${seen ? ' seen' : ''}`} role="status" aria-label={`Workout complete. ${list.length} exercises, ${sets} sets. Strength up, ${weekDone} of ${total} workouts this week.`}>
      <div className="tr-gc-band" aria-hidden="true">
        <small>{dayName}{at && ` · ${at}`}</small>
        <b>{[...word].map((ch, i) => <span key={i} style={{ '--i': i } as CSSProperties}>{ch}</span>)}</b>
      </div>

      <div className="tr-gc-stat" aria-hidden="true">
        <div className="tr-gc-stat-top"><span>Strength</span><i>▲ +1</i></div>
        <div className="tr-gc-bar">
          {Array.from({ length: total }, (_, i) => (
            <span key={i} className={i < weekDone - 1 ? 'on' : i === weekDone - 1 ? 'new' : ''} />
          ))}
        </div>
        <small>{weekDone} of {total} workouts this week</small>
      </div>

      <div className="tr-gc-nums" aria-hidden="true">
        <span><b>{list.length}</b>exercises</span>
        <span><b>{sets}</b>sets</span>
        {reps > 0 && <span><b>{fmt(reps)}</b>reps</span>}
      </div>

      <p className="tr-gc-rest">
        <strong>Time to rest.</strong> {next ? <>Next: {next}</> : 'That was the last one this week.'}
      </p>
    </div>
  )
}

/* ---------- Rest day ---------- */

function RestCard({ nextName, onTrain }: { nextName?: string; onTrain?: () => void }) {
  return (
    <div className="td-hero tr-hero tr-restday">
      <div className="td-tag rest">
        <small>
          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinejoin="round" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" /></svg>
          Rest day
        </small>
        <b aria-hidden="true">{[...'REST'].map((ch, i) => <span key={i} style={{ '--i': i } as CSSProperties}>{ch}</span>)}</b>
        <h1 className="visually-hidden">Rest day</h1>
      </div>
      <p className="tr-rest-sub">Recover today. Muscles grow on the days off.</p>
      {nextName && <p className="tr-upnext">Next workout · {nextName}</p>}
      {onTrain && (
        <div className="td-list td-actions tr-rest-actions">
          <button className="td-addrow" onClick={onTrain}>
            <span className="td-plus" aria-hidden="true"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round"><path d="M12 4v16M4 12h16" /></svg></span>
            Train today instead
          </button>
        </div>
      )}
    </div>
  )
}

/* ---------- One exercise ---------- */

function weightText(e: Exercise) {
  const w = e.dropWeight ? `${fmtWeight(e.weight)} → ${fmtWeight(e.dropWeight)}` : fmtWeight(e.weight)
  return `${w} ${e.unit}`
}

/** Edit mode: remove from the day, or open the full form. */
function ExerciseCard({ e, index, onRemove }: { e: Exercise; index: number; onRemove: () => void }) {
  const [form, setForm] = useState(false)
  return (
    <li className="tr-ex" style={{ animationDelay: `${80 + index * 45}ms` }}>
      <div className="tr-ex-main">
        <button className="tr-remove" onClick={onRemove} aria-label={`Remove ${e.name} from this day`}><GlyphMinus size={16} weight={3} /></button>
        <button className="tr-ex-text" onClick={() => setForm((v) => !v)}>
          <strong>{e.name}</strong>
          <span className="tr-meta"><b>{e.sets} × {e.reps || 'failure'}</b><span>{weightText(e)}</span></span>
        </button>
        <span className="tr-chev" aria-hidden>{form ? '⌃' : '›'}</span>
      </div>
      {form && <ExerciseForm e={e} onDone={() => setForm(false)} />}
    </li>
  )
}

/** The exercise you're on, straight on the page: its name with arrows (or swipe it) to move between exercises, the
 *  loaded bar for the weight, sets x reps, the set dots and the heavier goal. Logging is the dock under your thumb. */
function NowCard({ e, pos, total, done, dir, setsDone, onDot, onPrev, onNext }: {
  e: Exercise; pos: number; total: number; done: boolean; dir: 'next' | 'prev'
  /** Sets ticked (set tracking on), or null when it's off. */
  setsDone: number | null
  onDot: (k: number) => void; onPrev?: () => void; onNext?: () => void
}) {
  const swipe = useSwipe(() => onNext?.(), () => onPrev?.())
  // Weight before a level change, while the card animation shows.
  const [lvl, setLvl] = useState<{ dir: 'up' | 'down'; from: number } | null>(null)
  useEffect(() => {
    if (lvl === null) return
    const t = window.setTimeout(() => setLvl(null), 2600)
    return () => window.clearTimeout(t)
  }, [lvl])

  /** Every change on the card is one undo step, worded by what changed. */
  const change = (next: Exercise) => undoable(describeChange(e, next), () => saveExercise(next))
  const quickWeight = async (w: number) => {
    const from = e.weight
    await change(applyWeights(e, w, undefined))
    if (w !== from) setLvl({ dir: w > from ? 'up' : 'down', from })
  }
  const quick = (patch: Partial<Exercise>) => change({ ...e, ...patch, updatedAt: Date.now() })

  return (
    <div className={`tr-ex tr-now from-${dir}${done ? ' done' : ''}${lvl ? ` lvl ${lvl.dir}` : ''}`} {...swipe}>
      <div className="tr-now-head">
        {onPrev && <button className="tr-step" onClick={onPrev} aria-label="Previous exercise"><svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg></button>}
        <span className="tr-now-tag">{done ? 'Done' : 'Now'} · {pos} of {total}</span>
        {onNext && <button className="tr-step" onClick={onNext} aria-label="Next exercise"><svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg></button>}
      </div>
      <h2 className="tr-now-name">{e.name}</h2>
      <PlateBar key={e.unit} weight={e.weight} unit={e.unit} label={`${e.name} weight`} onCommit={quickWeight} />
      {e.dropWeight ? <p className="tr-now-drop">then drop to {fmtWeight(e.dropWeight)} {e.unit}</p> : null}
      <div className="tr-now-sr">
        <Stepper value={e.sets} step={1} min={1} max={12} label={`${e.name} sets`} unit="sets" onCommit={(n) => quick({ sets: n })} />
        <span className="tr-now-x" aria-hidden>×</span>
        <Stepper value={e.reps} step={1} min={0} max={50} label={`${e.name} reps`} show={(n) => (n ? String(n) : 'fail')}
          unit="reps" onCommit={(n) => quick({ reps: n })} />
      </div>
      {lvl && <div className={`tr-lvl-badge ${lvl.dir}`}>Level {lvl.dir} · {fmtWeight(lvl.from)} → {fmtWeight(e.weight)} {e.unit}</div>}
      {setsDone !== null ? (
        <div className="tr-sets" role="group" aria-label={`${e.name} sets`}>
          {Array.from({ length: e.sets }, (_, k) => (
            <button
              key={k} className={`tr-set${k < setsDone ? ' on' : ''}${k === setsDone ? ' next' : ''}`}
              onClick={() => onDot(k)} aria-pressed={k < setsDone} aria-label={`Set ${k + 1} ${k < setsDone ? 'done' : 'not done'}`}
            >
              {k < setsDone
                ? <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
                : k + 1}
            </button>
          ))}
        </div>
      ) : null}
      <Overload e={e} onLevelUp={(from) => setLvl({ dir: 'up', from })} />
    </div>
  )
}

/** One line per other exercise: tick it, or tap it to make it the Now card. */
function Row({ e, index, done, setsDone, onTick, onPick }: {
  e: Exercise; index: number; done: boolean; setsDone: number | null; onTick: () => void; onPick: () => void
}) {
  const part = setsDone !== null && !done && setsDone > 0
  return (
    <li className={`tr-row${done ? ' done' : ''}`} style={{ animationDelay: `${120 + index * 35}ms` }}>
      <button className={`tr-check${done ? ' on' : ''}`} onClick={() => { haptic(); onTick() }} aria-pressed={done} aria-label={`${e.name} ${done ? 'done' : 'not done'}`}>
        <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
      </button>
      <button className="tr-row-main" onClick={onPick}>
        <strong>{e.name}</strong>
        <span>{part ? `${setsDone} of ${e.sets} sets` : `${e.sets} × ${e.reps || 'fail'}`}</span>
      </button>
      <span className="tr-row-w">{fmtWeight(e.weight)}<small>{e.unit}</small></span>
    </li>
  )
}

/* ---------- Progressive overload: the heavier weight you're working towards ---------- */

function Overload({ e, onLevelUp }: { e: Exercise; onLevelUp: (from: number) => void }) {
  // Changing the heavier goal: a draft right here (− / +), saved only on the tick.
  const [goal, setGoal] = useState<number | null>(null)
  // Cancel is one tap: the app-wide undo brings the goal (and its reps) back.
  const [leaving, setLeaving] = useState(false)
  const change = (next: Exercise, label = describeChange(e, next)) => undoable(label, () => saveExercise(next))

  if (!e.next) {
    if (!e.reps) return null
    return <button className="tr-try" onClick={() => change(startAttempt(e))}>+ Try heavier</button>
  }
  const cancel = () => {
    if (leaving) return
    setLeaving(true)
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    // Let the drain + fold play out, then drop the goal.
    window.setTimeout(async () => { await change(cancelAttempt(e)); setLeaving(false) }, reduced ? 0 : 560)
  }
  const target = e.reps || 1
  const n = Math.min(e.next.reps, target)
  // Reps at the heavier weight save straight away; reaching the target levels up.
  const setReps = async (reps: number) => {
    const r = recordAttempt(e, reps)
    await change(r.exercise, r.leveledUp ? `Level up · ${e.name} ${fmtWeight(r.from)} → ${fmtWeight(r.exercise.weight)} ${e.unit}` : undefined)
    if (r.leveledUp) onLevelUp(r.from)
  }

  const step = e.unit === 'kg' ? 2.5 : 5
  if (goal !== null) {
    const min = e.weight + step
    const nudge = (by: number) => { haptic(); setGoal((g) => Math.max(min, Math.round(((g ?? min) + by) * 100) / 100)) }
    const keep = async () => {
      haptic()
      if (goal !== e.next?.weight) await change(applyWeights(e, e.weight, goal))
      setGoal(null)
    }
    return (
      <div className="tr-ol tr-ol-edit">
        <span className="tr-ol-lbl">Goal</span>
        <button className="tr-ol-step" onClick={() => nudge(-step)} disabled={goal <= min} aria-label={`${fmtWeight(step)} ${e.unit} less`}><GlyphMinus size={16} /></button>
        <b key={goal} className="tr-ol-val">{fmtWeight(goal)}<small>{e.unit}</small></b>
        <button className="tr-ol-step" onClick={() => nudge(step)} aria-label={`${fmtWeight(step)} ${e.unit} more`}><GlyphPlus size={16} /></button>
        <button className="tr-ol-ok" onClick={keep} aria-label={`Save goal ${fmtWeight(goal)} ${e.unit}`}>
          <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
        </button>
        <button className="tr-ol-x" onClick={() => setGoal(null)} aria-label="Cancel">
          <svg width="10" height="10" viewBox="0 0 24 24" aria-hidden><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
      </div>
    )
  }

  return (
    <div className={`tr-ol${leaving ? ' leaving' : ''}`} style={{ '--n': target } as CSSProperties}>
      <button className="tr-ol-goal" onClick={() => { haptic(); setGoal(e.next!.weight) }} aria-label={`Heavier goal ${fmtWeight(e.next.weight)} ${e.unit}, change`}>
        <svg width="12" height="12" viewBox="0 0 24 24" aria-hidden><path d="M12 19V5M5.5 11.5L12 5l6.5 6.5" /></svg>
        {fmtWeight(e.next.weight)}<small>{e.unit}</small>
      </button>
      <span className="tr-ol-bar" style={{ '--n': target } as CSSProperties} aria-hidden>
        {Array.from({ length: target }, (_, i) => (
          <i key={i} className={i < n ? 'on' : ''} style={{ animationDelay: leaving ? `${(target - 1 - i) * 22}ms` : `${i * 25}ms` }} />
        ))}
      </span>
      <Stepper
        className="tr-ol-reps" size="small" value={n} step={1} min={0} max={target}
        label={`${e.name} reps at the heavier weight`} unit={`/${target}`} onCommit={setReps}
      />
      <button className="tr-ol-x" onClick={cancel} aria-label="Cancel the heavier goal">
        <svg width="10" height="10" viewBox="0 0 24 24" aria-hidden><path d="M6 6l12 12M18 6L6 18" /></svg>
      </button>
    </div>
  )
}

/* ---------- Edit / add ---------- */

type Draft = { name: string; sets: string; reps: string; weight: string; unit: WeightUnit; drop: string; nextW: string; nextR: string }
const toDraft = (e?: Exercise): Draft => ({
  name: e?.name ?? '', sets: String(e?.sets ?? 3), reps: String(e?.reps ?? 10), weight: e ? String(e.weight) : '',
  unit: e?.unit ?? 'kg', drop: e?.dropWeight ? String(e.dropWeight) : '',
  nextW: e?.next ? String(e.next.weight) : '', nextR: e?.next ? String(e.next.reps) : '',
})
const num = (s: string) => (s.trim() === '' ? NaN : Number(s))

function fromDraft(d: Draft, base: Pick<Exercise, 'id'>): Exercise | null {
  const sets = num(d.sets), reps = num(d.reps), weight = num(d.weight), drop = num(d.drop), nw = num(d.nextW), nr = num(d.nextR)
  if (!d.name.trim() || !(sets > 0) || !(reps >= 0) || !(weight >= 0)) return null
  return {
    id: base.id, name: d.name.trim(), sets, reps, weight, unit: d.unit,
    dropWeight: drop > 0 ? drop : undefined,
    next: nw > 0 ? { weight: nw, reps: nr >= 0 ? nr : 0 } : undefined,
    updatedAt: Date.now(),
  }
}

function ExerciseForm({ e, onDone, onSave }: { e?: Exercise; onDone: () => void; onSave?: (x: Exercise) => Promise<void> }) {
  const [d, setD] = useState(() => toDraft(e))
  const set = (k: keyof Draft) => (ev: { target: { value: string } }) => setD({ ...d, [k]: ev.target.value })
  const [id] = useState(() => e?.id ?? `custom-${Date.now().toString(36)}`)
  const x = fromDraft(d, { id })
  const save = async () => {
    if (!x) return
    await (onSave ? onSave(x) : e ? undoable(describeChange(e, x), () => saveExercise(x)) : saveExercise(x))
    onDone()
  }
  return (
    <div className="tr-form">
      <label>Name<input value={d.name} onChange={set('name')} placeholder="e.g. Cable Crossover" /></label>
      <div className="grid4">
        <label>Sets<input inputMode="numeric" value={d.sets} onChange={set('sets')} /></label>
        <label>Reps<input inputMode="numeric" value={d.reps} onChange={set('reps')} placeholder="0 = fail" /></label>
        <label>Weight<input inputMode="decimal" value={d.weight} onChange={set('weight')} /></label>
        <label>Unit
          <select value={d.unit} onChange={set('unit')}><option value="kg">kg</option><option value="lbs">lbs</option></select>
        </label>
      </div>
      <div className="grid4">
        <label>Drop to<input inputMode="decimal" value={d.drop} onChange={set('drop')} placeholder="—" /></label>
        <label>Next wt<input inputMode="decimal" value={d.nextW} onChange={set('nextW')} placeholder="—" /></label>
        <label>Next reps<input inputMode="numeric" value={d.nextR} onChange={set('nextR')} placeholder="—" /></label>
      </div>
      <p className="tr-form-note">Reps 0 = to failure. Shared lifts update on every day.</p>
      <div className="row">
        <button className="small" onClick={onDone}>Cancel</button>
        <button className="primary small" disabled={!x} onClick={save}>Save</button>
      </div>
    </div>
  )
}

function AddExercise({ day }: { day: PlanDay }) {
  const [open, setOpen] = useState(false)
  if (!open) return <button className="tr-add" onClick={() => setOpen(true)}>+ Add exercise to {day.short}</button>
  return (
    <div className="card tr-add-card">
      <ExerciseForm onDone={() => setOpen(false)} onSave={(x) => undoable(`Added ${x.name} to ${day.short}`, () => addExerciseToDay(day.id, x))} />
    </div>
  )
}

/* ---------- Day complete ---------- */

function Celebration({ name, list, onClose }: { name: string; list: Exercise[]; onClose: () => void }) {
  const vol = useCountUp(volumeKg(list), 1100, 900)
  const sets = list.reduce((t, e) => t + e.sets, 0)
  useEffect(() => {
    const t = window.setTimeout(onClose, 7000)
    return () => window.clearTimeout(t)
  }, [onClose])
  // Portal to <body>: the page's fade-in transform would otherwise trap this fixed overlay inside the page.
  return createPortal(
    <div className="tr-done" role="dialog" aria-label={`${name} complete`} onClick={onClose}>
      <div className="tr-burst">
        {Array.from({ length: 12 }, (_, i) => (
          <i key={i} style={{ '--r': `${i * 30}deg`, animationDelay: `${520 + (i % 2) * 60}ms`, background: ['var(--kcal)', 'var(--protein)', 'var(--carbs)', 'var(--fat)'][i % 4] } as CSSProperties} />
        ))}
        <svg width="132" height="132" viewBox="0 0 132 132">
          <circle cx="66" cy="66" r="58" className="tr-done-track" />
          <circle cx="66" cy="66" r="58" className="tr-done-ring" />
          <path d="M42 68l16 16 32-34" className="tr-done-check" />
        </svg>
      </div>
      <h2>{name} done</h2>
      <div className="tr-done-stats">
        <span><b>{list.length}</b>exercises</span>
        <span><b>{sets}</b>sets</span>
        <span><b>{fmt(vol)}</b>kg lifted</span>
      </div>
      <button className="primary" onClick={onClose}>Nice</button>
    </div>,
    document.body,
  )
}
