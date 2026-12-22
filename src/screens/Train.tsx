import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import type { Exercise, PlanDay, WeekPlan, WeightUnit } from '../db/types'
import { addExerciseToDay, ensureWeek, getSettings, removeExerciseFromDay, saveExercise, saveWeek, setSetsDone, setSuperset, toggleExerciseDone } from '../db/repo'
import { dayList, groupsOf, nextStep, supersetSteps, type DayExercise } from '../logic/plan'
import { addDays } from '../logic/dates'
import { applyWeights, cancelAttempt, describeChange, fmtWeight, recordAttempt, restFor, startAttempt, tapSet, volumeKg } from '../logic/train'
import { undoable } from '../db/undo'
import { DEFAULT_WEEK, FULL_DAY, WEEKDAYS, dayIndex, findFrom, missedDays, weekOf, reshuffle, type Reshuffle } from '../logic/schedule'
import { useCountUp, useSwipe } from '../ui/motion'
import { Stepper } from '../ui/Stepper'
import { PlateBar } from '../ui/PlateBar'
import { GymDock } from '../ui/GymDock'
import { WordFill } from '../ui/WordFill'
import { PageTitle, titleSize } from '../ui/PageTitle'
import { LAUNCH_SLOGAN } from '../logic/slogans'
import { loadRest, storeRest, type Rest } from '../ui/rest'
import { syncRestPush } from '../ui/restPush'
import { useSettings } from '../ui/hooks'
import { haptic } from '../ui/haptic'
import { GlyphMinus, GlyphPlus } from '../ui/icons'
import { scrollToTop } from '../ui/scroller'
import { NUM, WHOLE, WORD } from '../ui/keys'

const fmt = (v: number) => Math.round(v).toLocaleString('en-US')

type Overflow = { plan: WeekPlan; r: Reshuffle }

export function Train({ today }: { today: string }) {
  const week = weekOf(today)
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
  // Rest-over notification on: every change to the rest (start, +15, skip, undo) is sent to the server's timer.
  const notify = useRef(false)
  notify.current = tracking && !!settings?.restNotify
  const setRest = useCallback((r: Rest | null) => { storeRest(r); setRestState(r); if (notify.current) syncRestPush(r) }, [])
  // Ran out by itself: the server's timer has already fired, nothing to cancel.
  const endRest = useCallback(() => { storeRest(null); setRestState(null) }, [])
  // Superset: A just done, straight on to B (the dock says so for a moment instead of starting a rest).
  const [flash, setFlash] = useState<string | null>(null)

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
  const list = dayList(day, byId)
  // The day in workout order: single lifts and superset pairs [A, B].
  const groups = groupsOf(day, list)
  const groupOf = (id: string) => groups.find((g) => g.some((e) => e.id === id))
  const groupDone = (g: DayExercise[]) => g.every((e) => done.has(e.id))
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
    if (justFinished) { setRest(null); setFlash(null); setCelebrate(true); return }
    if (n <= was) return
    const g = groupOf(e.id) ?? [e]
    const after = () => {
      const i = groups.indexOf(g)
      return groups.slice(i + 1).concat(groups.slice(0, i)).find((x) => x !== g && !groupDone(x))?.[0]
    }
    let next: string
    if (g.length > 1) {
      // Superset: straight on to the other lift in the same round (no rest); rest once the round is done.
      const nx = nextStep(g, (x) => (x.id === e.id ? n : setsOf(x)))
      if (nx && nx.e.id !== e.id && nx.round === n - 1) {
        setRest(null)
        setFlash(nx.e.name)
        return
      }
      if (!nx) moveOn(g.map((x) => x.id))
      next = nx ? `${'AB'[g.indexOf(nx.e)]}${nx.round + 1} · ${nx.e.name}` : after()?.name ?? 'Last sets'
    } else {
      if (n >= e.sets) moveOn([e.id])
      next = n < e.sets ? `${e.name} · set ${n + 1} of ${e.sets}` : after()?.name ?? 'Last sets'
    }
    setFlash(null)
    const total = restFor(e, settings?.restSec)
    setRest({ endsAt: Date.now() + total * 1000, total, next })
  }
  /** With set tracking on, the big check does all sets at once (or clears them). */
  const checkAll = async (e: Exercise) => {
    const was = done.has(e.id)
    const justFinished = await undoable(`${was ? 'Unticked' : 'Ticked'} ${e.name}`,
      () => setSetsDone(today, dayId, e.id, was ? 0 : e.sets, e.sets, list.map((x) => x.id)), { onUndo: backTo(e.id, rest) })
    if (justFinished) { setRest(null); setCelebrate(true) } else if (!was && groupOf(e.id)?.every((x) => x.id === e.id || done.has(x.id))) moveOn(groupOf(e.id)!.map((x) => x.id))
  }
  const tick = (e: Exercise) => (tracking ? checkAll(e) : toggle(e.id).then(() => { if (!done.has(e.id) && groupOf(e.id)?.every((x) => x.id === e.id || done.has(x.id))) moveOn(groupOf(e.id)!.map((x) => x.id)) }))
  /** The finished exercise leaves the Now card after its check has played; the next open one slides in. */
  const moveOn = (ids: string[]) => window.setTimeout(() => { setDir('next'); setPicked((p) => (p === null || ids.includes(p) ? null : p)) }, 650)
  const pick = (id: string) => {
    setDir('next')
    setPicked(id)
    scrollToTop(true)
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

  // The Now card shows one group: a single lift, or a superset pair.
  const currentGroup = (picked ? groupOf(picked) : undefined) ?? groups.find((g) => !groupDone(g))
  const current = currentGroup?.[0]
  const ringFrom = (d: 1 | -1) => {
    if (!currentGroup) return []
    const i = groups.indexOf(currentGroup), n = groups.length
    return Array.from({ length: n - 1 }, (_, k) => groups[(i + d * (k + 1) + n * 2) % n])
  }
  /** Swipe the exercise (or tap its arrows): the next one still to do that way round, else simply the neighbour. */
  const step = (d: 1 | -1) => {
    const ring = ringFrom(d)
    const to = ring.find((g) => !groupDone(g)) ?? ring[0]
    if (to) { haptic(); setDir(d === 1 ? 'next' : 'prev'); setPicked(to[0].id) }
  }
  const finished = !!session?.finishedAt
  /** Up next, like a to-do list: lifts still to do first, starting with the one after this one (so the top row is
   *  "Next"), then the ones you've crossed off at the bottom, in workout order. */
  const upGroups = (() => {
    if (!currentGroup) return groups
    const ring = ringFrom(1)
    return [...ring.filter((g) => !groupDone(g)), ...groups.filter((g) => g !== currentGroup && groupDone(g))]
  })()
  /** The lift after the one you're on: the next still to do going forward (what the › arrow would pick). */
  const nextEx = ringFrom(1).find((g) => !groupDone(g))?.[0]
  /** Superset on the Now card: the set the dock logs next. */
  const ssNext = currentGroup && currentGroup.length > 1 ? nextStep(currentGroup, setsOf) : null
  /** Hold a lift in Up next and drop it on another: the two become a superset (the one dropped on goes first). */
  const pair = (target: string, dragged: string) => {
    const a = byId.get(target), b = byId.get(dragged)
    if (!day || !a || !b) return
    haptic()
    undoable(`Superset · ${a.name} + ${b.name}`, () => setSuperset(day.id, target, dragged))
  }

  return (
    <section className={`td tr${day && !editing ? ' docked' : ''}`}>
      {/* The masthead, as on every tab: the day's line on the small line, the day's word filling as lifts get done,
          Edit on the right. Rest days: the word outlined. Then the week strip under it. */}
      <div className="td-hero tr-title">
        {day ? (
          <PageTitle
            key={dayId}
            label={`${day.name}: ${list.filter((e) => done.has(e.id)).length} of ${list.length} lifts done`}
            kicker={LAUNCH_SLOGAN}
            wordEl={<WordFill word={day.short.toUpperCase()} ratio={list.length ? list.filter((e) => done.has(e.id)).length / list.length : 0} size={Math.min(titleSize(), Math.floor(250 / Math.max(day.short.length, 3) / 0.66))} id={day.id} full={finished || (list.length > 0 && list.every((e) => done.has(e.id)))} />}
            action={<button className={`pt-pill tr-edit${editing ? ' on' : ''}`} onClick={() => setEditing((v) => !v)}>{editing ? 'Done' : 'Edit'}</button>}
          />
        ) : (
          <PageTitle key="rest" label="Rest day" kicker={LAUNCH_SLOGAN} word="REST" outlined />
        )}
      </div>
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
          {!editing && (
            <Summary list={list} done={done} next={nextEx} onNext={(id) => { haptic(); setDir('next'); setPicked(id) }} />
          )}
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
              {currentGroup && currentGroup.length > 1 ? (
                <SupersetCard
                  key={currentGroup.map((e) => e.id).join('+')} group={currentGroup} pos={groups.indexOf(currentGroup) + 1} total={groups.length}
                  done={groupDone(currentGroup)} dir={dir} setsOf={tracking ? setsOf : null}
                  onDot={(e, k) => tapDot(e, k)}
                  onPrev={groups.length > 1 ? () => step(-1) : undefined} onNext={groups.length > 1 ? () => step(1) : undefined}
                />
              ) : current ? (
                <NowCard
                  key={current.id} e={current} pos={groups.indexOf(currentGroup!) + 1} total={groups.length} done={done.has(current.id)} dir={dir}
                  setsDone={tracking ? setsOf(current) : null}
                  onDot={(k) => tapDot(current, k)}
                  onPrev={groups.length > 1 ? () => step(-1) : undefined} onNext={groups.length > 1 ? () => step(1) : undefined}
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
              <UpNext groups={upGroups} onPair={pair} render={(e, i, ss) => (
                <Row
                  key={e.id} e={e} index={i} done={done.has(e.id)} setsDone={tracking ? setsOf(e) : null} ss={ss}
                  onTick={() => (tracking ? checkAll(e) : toggle(e.id))} onPick={() => pick(e.id)}
                />
              )} />
              <div className="tr-foot">
                {upNext && <span>Next workout · {upNext}</span>}
                {!trainedToday && (
                  <button className="tr-skip" onClick={() => restOn(ti)}>
                    <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" /></svg>
                    Can&apos;t train today
                  </button>
                )}
              </div>
              {current && !celebrate && (() => {
                // A superset logs its sets in order (A1 B1 A2 ...); a single lift just its next set.
                const e = ssNext?.e ?? (currentGroup!.length > 1 && !tracking ? currentGroup!.find((x) => !done.has(x.id)) ?? current : current)
                const tag = currentGroup!.length > 1 ? `${'AB'[currentGroup!.indexOf(e)]} · ` : ''
                return (
                  <GymDock
                    label={tracking ? `Set ${ssNext ? ssNext.round + 1 : Math.min(setsOf(e) + 1, e.sets)} of ${e.sets}` : e.name}
                    sub={`${tag}${e.name} · ${liftLine(e)}`}
                    rest={tracking ? rest : null} flash={tracking ? flash : null}
                    onLog={() => (tracking ? tapDot(e, setsOf(e)) : tick(e))}
                    onRest={setRest} onRestEnd={endRest} onFlashEnd={() => setFlash(null)}
                  />
                )
              })()}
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

/** Under the week strip: lifts done on the left, the lift after this one on the right (tap it to go there). */
function Summary({ list, done, next, onNext }: { list: Exercise[]; done: Set<string>; next?: Exercise; onNext: (id: string) => void }) {
  const total = list.length
  const n = list.filter((e) => done.has(e.id)).length
  return (
    <div className="tr-wf-row">
      <div className="tr-wf-done">
        <b>{n}<small> / {total}</small></b>
        <span>lifts done</span>
      </div>
      {next ? (
        <button className="tr-wf-next" onClick={() => onNext(next.id)}>
          <small>Next</small>
          <strong>{next.name}</strong>
          <span>{liftLine(next)}</span>
        </button>
      ) : n < total ? (
        <div className="tr-wf-next"><small>Next</small><strong>Last lift</strong></div>
      ) : null}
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
  if (e.noWeight) return 'No weight yet'
  const w = e.dropWeight ? `${fmtWeight(e.weight)} → ${fmtWeight(e.dropWeight)}` : fmtWeight(e.weight)
  return `${w} ${e.unit}`
}

/** "25 kg × 12", or "No weight yet × 12" for a new lift. */
function liftLine(e: Exercise) {
  return `${e.noWeight ? 'No weight yet' : `${fmtWeight(e.weight)} ${e.unit}`} × ${e.reps || 'fail'}`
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
      <PlateBar key={e.unit} weight={e.weight} unit={e.unit} label={`${e.name} weight`} onCommit={quickWeight} empty={e.noWeight} />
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
function Row({ e, index, done, setsDone, ss, onTick, onPick }: {
  e: Exercise; index: number; done: boolean; setsDone: number | null
  /** In a superset: 'A' (done first) or 'B'. */
  ss?: 'A' | 'B'
  onTick: () => void; onPick: () => void
}) {
  const part = setsDone !== null && !done && setsDone > 0
  return (
    <li className={`tr-row${done ? ' done' : ''}${ss ? ` ss ss-${ss.toLowerCase()}` : ''}`} data-id={e.id} style={{ animationDelay: `${120 + index * 35}ms` }}>
      <button className={`tr-check${done ? ' on' : ''}`} onClick={() => { haptic(); onTick() }} aria-pressed={done} aria-label={`${e.name} ${done ? 'done' : 'not done'}`}>
        <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
      </button>
      <button className="tr-row-main" onClick={onPick}>
        <strong>{ss && <em className="tr-ss-l">{ss}</em>}{e.name}</strong>
        <span>{part ? `${setsDone} of ${e.sets} sets` : `${e.sets} × ${e.reps || 'fail'}`}</span>
      </button>
      {e.noWeight ? <span className="tr-row-w empty">—</span> : <span className="tr-row-w">{fmtWeight(e.weight)}<small>{e.unit}</small></span>}
    </li>
  )
}

/* ---------- Superset: two lifts on one card ---------- */

/**
 * A superset on the Now card: the two lifts joined by a line (A then B), the lift you're on as a card that flips to
 * the other one after each set (once, only when the lift changes), and the sets as rounds: A1 B1 · A2 B2 · A3 B3.
 */
function SupersetCard({ group, pos, total, done, dir, setsOf, onDot, onPrev, onNext }: {
  group: DayExercise[]; pos: number; total: number; done: boolean; dir: 'next' | 'prev'
  /** Sets ticked per lift (set tracking on), or null when it's off. */
  setsOf: ((e: Exercise) => number) | null
  onDot: (e: Exercise, k: number) => void; onPrev?: () => void; onNext?: () => void
}) {
  const swipe = useSwipe(() => onNext?.(), () => onPrev?.())
  const steps = supersetSteps(group)
  const nx = setsOf ? nextStep(group, setsOf) : null
  const rounds = Math.max(...group.map((e) => e.sets))
  const on = nx?.e ?? group[0]
  const side = done ? 0 : group.indexOf(on)
  const round = nx ? nx.round + 1 : rounds
  const then = (e: Exercise) => {
    if (done) return 'Superset done'
    if (!nx || e.id !== nx.e.id) return null
    const after = steps[nx.index + 1]
    if (!after) return 'Last set of the superset'
    const other = group.find((x) => x.id === after.id)!
    return after.round === nx.round ? <>Then <strong>{other.name}</strong>, no rest</> : <>Then rest, round {after.round + 1} next</>
  }
  const face = (e: DayExercise, k: number) => <SupersetFace key={e.id} e={e} letter={'AB'[k]} back={k === 1} round={round} then={then(e)} />

  return (
    <div className={`tr-ex tr-now tr-ss from-${dir}${done ? ' done' : ''}`} {...swipe}>
      <div className="tr-now-head">
        {onPrev && <button className="tr-step" onClick={onPrev} aria-label="Previous exercise"><svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg></button>}
        <span className="tr-now-tag">{done ? 'Done' : 'Superset'} · <span className="tr-ss-round">{done ? `${pos} of ${total}` : `round ${round} of ${rounds}`}</span></span>
        {onNext && <button className="tr-step" onClick={onNext} aria-label="Next exercise"><svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg></button>}
      </div>
      <div className="tr-ss-pair">
        {group.map((e, k) => (
          <div key={e.id} className={`tr-ss-pl${!done && k === side ? ' on' : ''}`}>
            <span className="tr-ss-lt">{'AB'[k]}</span>
            <span className="tr-ss-nm">{e.name}</span>
            <span className="tr-ss-mt">{e.noWeight ? '—' : `${fmtWeight(e.weight)} ${e.unit}`}</span>
          </div>
        ))}
      </div>
      <div className="tr-ss-stage">
        <div className={`tr-ss-flip${side === 1 ? ' b' : ''}`}>{group.map(face)}</div>
      </div>
      {setsOf && (
        <div className="tr-ss-rounds" role="group" aria-label="Superset sets">
          {Array.from({ length: rounds }, (_, r) => {
            const inR = steps.filter((x) => x.round === r)
            const full = inR.every((x) => setsOf(group.find((e) => e.id === x.id)!) > r)
            return (
              <span key={r} className={`tr-ss-rnd${full ? ' full' : ''}`}>
                {inR.map((x) => {
                  const e = group.find((g) => g.id === x.id)!, k = group.indexOf(e)
                  const isOn = setsOf(e) > r, isNext = nx?.e.id === e.id && nx.round === r
                  return (
                    <button
                      key={x.id} className={`tr-set${isOn ? ' on' : ''}${isNext ? ' next' : ''}`} onClick={() => onDot(e, r)}
                      aria-pressed={isOn} aria-label={`${e.name} set ${r + 1} ${isOn ? 'done' : 'not done'}`}
                    >
                      {isOn ? <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden><path d="M5 12.5l4.5 4.5L19 7.5" /></svg> : `${'AB'[k]}${r + 1}`}
                    </button>
                  )
                })}
              </span>
            )
          })}
        </div>
      )}
    </div>
  )
}

/** One side of the flip card: the lift's name, its loaded bar (set the weight here) and what comes after it. */
function SupersetFace({ e, letter, back, round, then }: { e: DayExercise; letter: string; back: boolean; round: number; then: ReactNode }) {
  const quickWeight = async (w: number) => {
    const next = applyWeights(e, w, undefined)
    await undoable(describeChange(e, next), () => saveExercise(next))
  }
  return (
    <div className={`tr-ss-face${back ? ' back' : ''}`}>
      <div className="tr-ss-fl">{letter} · set {Math.min(round, e.sets)} of {e.sets} · {e.sets} × {e.reps || 'fail'}</div>
      <div className="tr-ss-fn">{e.name}</div>
      <PlateBar key={e.unit} weight={e.weight} unit={e.unit} label={`${e.name} weight`} onCommit={quickWeight} empty={e.noWeight} />
      {e.dropWeight ? <p className="tr-now-drop">then drop to {fmtWeight(e.dropWeight)} {e.unit}</p> : null}
      {then && <p className="tr-ss-then">{then}</p>}
    </div>
  )
}

/* ---------- Up next: rows, superset pairs joined, hold and drop to pair ---------- */

function UpNext({ groups, onPair, render }: {
  groups: DayExercise[][]
  onPair: (target: string, dragged: string) => void
  render: (e: DayExercise, index: number, ss?: 'A' | 'B') => ReactNode
}) {
  const ref = useRef<HTMLUListElement>(null)
  const pairRef = useRef(onPair)
  const single = useRef(new Set<string>())
  // Only lone lifts can be dragged or dropped on (a pair is split in Settings first).
  useEffect(() => {
    pairRef.current = onPair
    single.current = new Set(groups.filter((g) => g.length === 1).map((g) => g[0].id))
  })

  // Hold a single lift ~0.4 s: it lifts. Move it over another single lift and let go: they pair. A move before the
  // lift (or on a pair) is a normal scroll. Plain DOM listeners: React's touch handlers can't stop the page scrolling.
  useEffect(() => {
    const ul = ref.current
    if (!ul) return
    let row: HTMLElement | null = null, target: HTMLElement | null = null, timer = 0, lifted = false, x0 = 0, y0 = 0, endedAt = 0
    const clear = () => {
      window.clearTimeout(timer)
      if (row) { row.classList.remove('lift'); row.style.transform = '' }
      target?.classList.remove('target')
      row = null; target = null; lifted = false
    }
    const start = (ev: TouchEvent) => {
      const r = (ev.target as Element).closest<HTMLElement>('.tr-row')
      if (!r || !single.current.has(r.dataset.id ?? '') || (ev.target as Element).closest('.tr-check')) return
      row = r; x0 = ev.touches[0].clientX; y0 = ev.touches[0].clientY
      timer = window.setTimeout(() => { lifted = true; haptic(); r.classList.add('lift') }, 420)
    }
    const move = (ev: TouchEvent) => {
      if (!row) return
      const t = ev.touches[0]
      if (!lifted) { if (Math.hypot(t.clientX - x0, t.clientY - y0) > 8) clear(); return }
      ev.preventDefault()
      row.style.transform = `translate3d(${(t.clientX - x0) * 0.2}px, ${t.clientY - y0}px, 0) scale(1.03)`
      row.style.pointerEvents = 'none'
      const under = document.elementFromPoint(t.clientX, t.clientY)?.closest<HTMLElement>('.tr-row') ?? null
      row.style.pointerEvents = ''
      const ok = under && under !== row && single.current.has(under.dataset.id ?? '') ? under : null
      if (ok !== target) { target?.classList.remove('target'); ok?.classList.add('target'); if (ok) haptic() }
      target = ok
    }
    const end = () => {
      if (lifted) endedAt = Date.now()
      const a = target?.dataset.id, b = row?.dataset.id
      const go = lifted && a && b
      clear()
      if (go) pairRef.current(a!, b!)
    }
    // The tap that ends a drag must not also open the row.
    const click = (ev: MouseEvent) => { if (Date.now() - endedAt < 450) { ev.stopPropagation(); ev.preventDefault() } }
    const menu = (ev: Event) => { if (row) ev.preventDefault() }
    ul.addEventListener('touchstart', start, { passive: true })
    ul.addEventListener('touchmove', move, { passive: false })
    ul.addEventListener('touchend', end)
    ul.addEventListener('touchcancel', clear)
    ul.addEventListener('click', click, true)
    ul.addEventListener('contextmenu', menu)
    return () => {
      clear()
      ul.removeEventListener('touchstart', start)
      ul.removeEventListener('touchmove', move)
      ul.removeEventListener('touchend', end)
      ul.removeEventListener('touchcancel', clear)
      ul.removeEventListener('click', click, true)
      ul.removeEventListener('contextmenu', menu)
    }
  }, [])

  const starts = groups.map((_, j) => groups.slice(0, j).reduce((n, g) => n + g.length, 0))
  return (
    <ul ref={ref} className="tr-rows">
      {groups.map((g, j) => g.length > 1 ? [
        <li key={`ss-${g[0].id}`} className="tr-ss-chip" aria-hidden="true">Superset · {Math.max(...g.map((e) => e.sets))} rounds</li>,
        ...g.map((e, k) => render(e, starts[j] + k, k ? 'B' : 'A')),
      ] : render(g[0], starts[j]))}
    </ul>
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
    if (!e.reps || e.noWeight) return null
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
  name: e?.name ?? '', sets: String(e?.sets ?? 3), reps: String(e?.reps ?? 10), weight: e && !e.noWeight ? String(e.weight) : '',
  unit: e?.unit ?? 'kg', drop: e?.dropWeight ? String(e.dropWeight) : '',
  nextW: e?.next ? String(e.next.weight) : '', nextR: e?.next ? String(e.next.reps) : '',
})
const num = (s: string) => (s.trim() === '' ? NaN : Number(s))

function fromDraft(d: Draft, base: Pick<DayExercise, 'id' | 'dayId'>): DayExercise | null {
  // An empty weight is allowed: the lift is saved with no weight yet, to set at the gym.
  const empty = d.weight.trim() === ''
  // Sets and reps are whole numbers; the number pad has a dot for weights, so a stray dot rounds here.
  const sets = Math.round(num(d.sets)), reps = Math.round(num(d.reps)), weight = empty ? 0 : num(d.weight), drop = num(d.drop), nw = num(d.nextW), nr = Math.round(num(d.nextR))
  if (!d.name.trim() || !(sets > 0) || !(reps >= 0) || !(weight >= 0)) return null
  return {
    id: base.id, ...(base.dayId ? { dayId: base.dayId } : null), name: d.name.trim(), sets, reps, weight, unit: d.unit,
    ...(empty ? { noWeight: true } : null),
    dropWeight: drop > 0 ? drop : undefined,
    next: nw > 0 ? { weight: nw, reps: nr >= 0 ? nr : 0 } : undefined,
    updatedAt: Date.now(),
  }
}

function ExerciseForm({ e, onDone, onSave }: { e?: Exercise; onDone: () => void; onSave?: (x: Exercise) => Promise<void> }) {
  const [d, setD] = useState(() => toDraft(e))
  const set = (k: keyof Draft) => (ev: { target: { value: string } }) => setD({ ...d, [k]: ev.target.value })
  const [id] = useState(() => e?.id ?? `custom-${Date.now().toString(36)}`)
  const x = fromDraft(d, { id, dayId: (e as DayExercise | undefined)?.dayId })
  const save = async () => {
    if (!x) return
    await (onSave ? onSave(x) : e ? undoable(describeChange(e, x), () => saveExercise(x)) : saveExercise(x))
    onDone()
  }
  return (
    <div className="tr-form">
      <label>Name<input {...WORD} value={d.name} onChange={set('name')} placeholder="e.g. Cable Crossover" /></label>
      <div className="grid4">
        <label>Sets<input {...WHOLE} value={d.sets} onChange={set('sets')} /></label>
        <label>Reps<input {...WHOLE} value={d.reps} onChange={set('reps')} placeholder="0 = fail" /></label>
        <label>Weight<input {...NUM} value={d.weight} onChange={set('weight')} /></label>
        <div className="field">Unit
          <div className="unit-seg" role="radiogroup" aria-label="Unit" style={{ '--n': 2, '--i': d.unit === 'lbs' ? 1 : 0 } as CSSProperties}>
            <span className="unit-thumb" aria-hidden="true" />
            {(['kg', 'lbs'] as const).map((u) => <button type="button" role="radio" key={u} aria-checked={d.unit === u} onClick={() => setD({ ...d, unit: u })}>{u}</button>)}
          </div>
        </div>
      </div>
      <div className="grid4">
        <label>Drop to<input {...NUM} value={d.drop} onChange={set('drop')} placeholder="—" /></label>
        <label>Next wt<input {...NUM} value={d.nextW} onChange={set('nextW')} placeholder="—" /></label>
        <label>Next reps<input {...WHOLE} value={d.nextR} onChange={set('nextR')} placeholder="—" /></label>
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
