import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import type { Exercise, LoggedSet, PlanDay, TrainSession, WeekPlan, WeightUnit } from '../db/types'
import { addExerciseToDay, ensureWeek, keepWeight, pickWeight, removeExerciseFromDay, saveExercise, setSetsDone, setSuperset } from '../db/repo'
import { undoable } from '../db/undo'
import { addDays, formatDay } from '../logic/dates'
import { dayList, groupsOf, nextStep, type DayExercise } from '../logic/plan'
import { DEFAULT_WEEK, FULL_DAY, dayIndex, partsOf, trainedDays, turnTo, weekCount, weekOf } from '../logic/schedule'
import { aimFor, breakAt, breaks, climbed, describeChange, fmtClock, fmtReps, fmtWeight, justBroke, lastReps, lastTime, pickedWeight, platesFor, readyToMove, restFor, restartAt, setsToBreak, startAt, withWeight, type LastTime } from '../logic/train'
import { LiftPlate } from '../ui/LiftPlate'
import { choose, knock, offer, pinch, takeOff, type Lift, type Side } from '../ui/liftEngine'
import { plateWorks } from '../ui/plateGL'
import { haptic } from '../ui/haptic'
import { useSettings } from '../ui/hooks'
import { Check, GlyphMinus, GlyphPlus } from '../ui/icons'
import { NUM, WHOLE, WORD } from '../ui/keys'
import { loadRest, storeRest, type Rest } from '../ui/rest'
import { syncRestPush } from '../ui/restPush'
import { scrollPage, scroller, scrollToTop } from '../ui/scroller'
import { onTapUp, useHold } from '../ui/tap'
import { useWeekPlan } from '../ui/weekPlan'

type Group = DayExercise[]

/** Beats between things, ms: the full rim stays a moment before the small plates come or the next lift rolls in. */
const BEAT = { early: 650, ask: 900, next: 1100, ticked: 500, stay: 450, said: 1900 }

/** Saves an edited lift. The undo pill gets the name, and what changed on its own line ("45 → 40 kg"). */
function saveEdit(from: Exercise, to: Exercise) {
  const text = describeChange(from, to), own = text.startsWith(`${to.name} `)
  return undoable(own ? to.name : text, () => saveExercise(to), { detail: own ? text.slice(to.name.length + 1) : undefined })
}

export function Train({ today }: { today: string }) {
  const week = weekOf(today)
  const plan = useLiveQuery(() => db.plan.orderBy('order').toArray(), [])
  const exercises = useLiveQuery(() => db.exercises.toArray(), [])
  const sessions = useLiveQuery(() => db.sessions.where('date').between(week, addDays(week, 6), true, true).toArray(), [week])
  // The workouts before today, newest first: what each lift got last time.
  const before = useLiveQuery(() => db.sessions.where('date').below(today).reverse().limit(60).toArray(), [today])
  const wp = useLiveQuery(() => db.weeks.get(week), [week])
  useEffect(() => { void ensureWeek(week, today) }, [week, today])
  if (!plan || !exercises || !sessions || !before || !wp) return null
  return <Workout today={today} week={week} plan={plan} exercises={exercises} sessions={sessions} before={before} wp={wp} />
}

function Workout({ today, week, plan, exercises, sessions, before, wp }: {
  today: string; week: string; plan: PlanDay[]; exercises: Exercise[]; sessions: TrainSession[]; before: TrainSession[]; wp: WeekPlan
}) {
  const ti = dayIndex(week, today)
  const settings = useSettings()
  // Set by set (with the rest clock) unless switched off in Settings: then the button does the whole lift.
  const tracking = settings.setTracking ?? true

  /* ---------- the week ---------- */

  const [editing, setEditing] = useState(false)
  // Which days you train: the same actions and sheets as the switch on Home and Week.
  const schedule = useWeekPlan(today, plan)

  const byId = useMemo(() => new Map(exercises.map((e) => [e.id, e])), [exercises])
  const days = useMemo(() => new Map(plan.map((d) => [d.id, d])), [plan])
  const trained = useMemo(() => trainedDays(sessions, week, today), [sessions, week, today])
  const todaySession = sessions.find((s) => s.date === today)
  const trainedToday = trained.has(ti)
  const nameOf = (id: string) => days.get(id)?.name ?? 'Rest'

  const dayId = trainedToday && todaySession ? todaySession.dayId : wp.days[ti]
  const day = days.get(dayId)
  // The page's light follows the day, as on Home: green for training, blue-grey for rest (today.css).
  useLayoutEffect(() => { document.documentElement.dataset.day = day ? 'training' : 'rest' }, [day])
  const ahead = [...wp.days.slice(ti + 1), ...(settings.trainingWeek ?? DEFAULT_WEEK)]
  const nextIn = ahead.findIndex((d) => d !== 'rest')
  const upNext = nextIn >= 0 ? { day: formatDay(addDays(today, nextIn + 1), { weekday: 'long' }), name: nameOf(ahead[nextIn]), id: ahead[nextIn], thisWeek: ti + 1 + nextIn < 7 } : null

  /* ---------- the workout ---------- */

  const session = todaySession && turnTo(todaySession, today, dayId)
  const list = dayList(day, byId)
  const ids = list.map((e) => e.id)
  // In workout order: single lifts and superset pairs [A, B].
  const groups = groupsOf(day, list)
  const groupOf = (id: string) => groups.find((g) => g.some((e) => e.id === id))
  const logOf = (e: Exercise) => session?.log?.[e.id] ?? []
  const count = (e: Exercise) => (session?.done.includes(e.id) ? e.sets : Math.min(session?.sets?.[e.id] ?? 0, e.sets))
  const isDone = (e: Exercise) => count(e) >= e.sets
  const groupDone = (g: Group) => g.every(isDone)

  /** What each lift got the last time it was done. */
  const lastBy = useMemo(() => {
    const m = new Map<string, { date: string; dayId: string; log: LoggedSet[]; stay: boolean }>()
    for (const day of before) for (const s of partsOf(day)) for (const [id, log] of Object.entries(s.log ?? {})) {
      if (!m.has(id)) m.set(id, { date: day.date, dayId: s.dayId, log, stay: !!s.stay?.includes(id) || !!s.up?.[id] })
    }
    return m
  }, [before])
  const last = (e: Exercise) => lastTime(e, lastBy.get(e.id)?.log)
  /** Lifts in a finished group that are ready for more weight. */
  const ready = (e: Exercise, log = logOf(e)) => readyToMove(e, log) && !session?.stay?.includes(e.id)
  /** Ready since last time (the app was closed before you picked): asked before the first set of this one. */
  const owed = (e: Exercise) => { const b = lastBy.get(e.id); return !!b && b.dayId === dayId && !b.stay && readyToMove(e, b.log) }
  /** Picked already, in the middle of the lift: it goes on once the last set is in. */
  const upTo = (e: Exercise, log = logOf(e)) => pickedWeight(e, log, session?.up?.[e.id])
  // Lifts you said Later to, with the set it was after.
  const [putOff, setPutOff] = useState<string[]>([])
  /** The set that just went in was the one that breaks the weight: the plates come during the rest. Only for that set; after
   *  that it waits for the last one. */
  const early = (e: Exercise) => justBroke(e, logOf(e)) && ready(e) && !upTo(e) && !putOff.includes(`${e.id}:${count(e)}`)
  /** Both lifts of a superset have done this round. */
  const level = (g: Group) => { const top = Math.max(...g.map(count)); return g.every((y) => count(y) >= Math.min(top, y.sets)) }
  const asksOf = (g: Group) => (groupDone(g) ? g.filter((e) => ready(e) && !upTo(e)) : g.every((e) => !count(e)) ? g.filter(owed) : level(g) ? g.filter(early) : [])

  // The lift on the plate. `hold`: it just finished and stays a moment. `moved`: it says its new weight.
  const [picked, setPicked] = useState<string | null>(null)
  const [dir, setDir] = useState<1 | -1>(1)
  const [hold, setHold] = useState<'ask' | 'next' | null>(null)
  const [moved, setMoved] = useState<{ id: string; to: number; early?: boolean } | null>(null)
  const [flying, setFlying] = useState(false)
  const held = hold !== null || moved !== null
  const mine = picked ? groupOf(picked) : undefined
  const g = mine && (held || !groupDone(mine) || asksOf(mine).length) ? mine
    : groups.find((x) => groupDone(x) && asksOf(x).length) ?? groups.find((x) => !groupDone(x))
  const at = g ? groups.indexOf(g) : -1
  const allDone = !!day && groups.length > 0 && !g
  const asks = g && !held && !editing ? asksOf(g) : []
  const ask = asks[0] as DayExercise | undefined
  const adding = !!ask || !!moved
  /** Picking while the rest runs: the clock and the button stay, so you can also just carry on. */
  const soon = !!g && !groupDone(g) && g.some((x) => count(x) > 0) && (!!ask || !!moved?.early)
  const turn = g ? nextStep(g, count) : null

  // Changing the weight on the plate, and the reps for the set in hand (the aim until − or + says otherwise).
  const [draft, setDraft] = useState<{ id: string; weight: number; sets: number; reps: number } | null>(null)
  const [turned, setTurned] = useState<{ key: string; reps: number } | null>(null)

  // A superset's plate turns to the lift that comes next, a beat after the set went in.
  const groupKey = `${dayId}:${g?.map((e) => e.id).join() ?? (allDone ? 'done' : 'none')}`
  const [side, setSide] = useState({ key: '', i: 0 })
  const shownSide = side.key === groupKey ? side.i : null
  const wanted = !g ? 0
    : moved ? g.findIndex((e) => e.id === moved.id)
      : ask ? g.indexOf(ask)
        : hold || draft ? shownSide ?? 0
          : turn ? g.indexOf(turn.e) : 0
  const face = Math.max(0, shownSide ?? wanted)
  useEffect(() => {
    if (shownSide === wanted) return
    const t = window.setTimeout(() => setSide({ key: groupKey, i: wanted }), shownSide === null || adding ? 0 : wanted ? 420 : 700)
    return () => window.clearTimeout(t)
  }, [groupKey, wanted, shownSide, adding])

  const e = g?.[Math.min(face, g.length - 1)]
  const edit = e && draft?.id === e.id ? draft : null
  const hand = soon && turn ? turn.e : e
  const setKey = hand ? `${hand.id}:${count(hand)}` : ''
  const reps = hand ? (turned?.key === setKey ? turned.reps : startAt(hand, count(hand), logOf(hand), last(hand))) : 0

  const [rest, setRestState] = useState<Rest | null>(loadRest)
  // Rest-over notification on: every change to the rest (start, +15, skip, undo) sets the phone's alert again (or the server's timer, in a browser).
  const notify = useRef(false)
  const push = useRef(0)
  useEffect(() => { notify.current = tracking && !!settings.restNotify })
  const setRest = useCallback((r: Rest | null, wait = 0) => {
    storeRest(r)
    setRestState(r)
    window.clearTimeout(push.current)
    if (notify.current) push.current = window.setTimeout(() => syncRestPush(r), wait)
  }, [])
  const [go, setGo] = useState(false)
  useEffect(() => {
    if (!go) return
    const t = window.setTimeout(() => setGo(false), 2400)
    return () => window.clearTimeout(t)
  }, [go])
  const letsGo = () => {
    haptic('go')
    if (adding || held || edit) return
    setGo(true)
    knock(3, true)
  }
  // Ran out by itself: the alert has already fired, nothing to cancel.
  const endRest = () => { storeRest(null); setRestState(null); letsGo() }
  const changeRest = (r: Rest | null) => { setRest(r, 500); if (!r) letsGo() }

  // Sets taken off a lift (here or in Settings) can leave it with all its sets done but no tick.
  const unticked = list.find((x) => !session?.done.includes(x.id) && (session?.sets?.[x.id] ?? 0) >= x.sets)
  useEffect(() => {
    if (unticked) void setSetsDone(today, dayId, unticked.id, unticked.sets, unticked.sets, ids)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unticked?.id])

  const later = useRef(0)
  const after = (ms: number, run: () => void) => { window.clearTimeout(later.current); later.current = window.setTimeout(run, ms) }
  useEffect(() => () => window.clearTimeout(later.current), [])
  /** Nothing pending: the plate is free to show what you asked for. */
  const clear = () => { window.clearTimeout(later.current); takeOff(); setHold(null); setMoved(null); setDraft(null) }

  /** The next lift still to do that way round. */
  const nextOpen = (start: Group | undefined, d: 1 | -1, isFull = groupDone): Group | undefined => {
    const i = start ? groups.indexOf(start) : 0, n = groups.length
    return Array.from({ length: n - 1 }, (_, k) => groups[(i + d * (k + 1) + n * 2) % n]).find((x) => !isFull(x))
  }
  const goTo = (to: Group, d: 1 | -1) => { clear(); setDir(d); setPicked(to[0].id) }
  /** The lift on the plate is finished: a beat with its rim full, then more weight for it or the next lift. */
  const leave = (done: Group, asking: boolean, wait: number, isFull: (x: Group) => boolean) => {
    const to = nextOpen(done, 1, isFull)
    setHold(asking ? 'ask' : 'next')
    after(asking ? BEAT.ask : wait, () => {
      setHold(null)
      if (asking) return
      setDir(1)
      setPicked(to ? to[0].id : null)
    })
  }
  /** Undo of a set or a tick brings that lift back on the plate. */
  const backTo = (id: string, prevRest: Rest | null) => () => { clear(); setPicked(id); setRest(prevRest) }

  /** Saves a lift's sets, and says what happens next: the other half of a superset, rest, more weight or the next lift. */
  const save = (x: DayExercise, log: LoggedSet[], detail: string, wait: number, byHand: boolean) => {
    const mates = groupOf(x.id)!
    const left = (y: Exercise) => (y.id === x.id ? log.length : count(y))
    const isFull = (z: Group) => z.every((y) => left(y) >= y.sets)
    const finished = isFull(mates), allFull = list.every((y) => left(y) >= y.sets)
    haptic(allFull ? 'win' : byHand && x.reps && (log.at(-1)?.r ?? 0) >= breakAt(x.reps) ? 'best' : 'set')
    const asking = finished && mates.some((y) => (y.id === x.id ? ready(y, log) && !upTo(y, log) : ready(y) && !upTo(y)))
    if (finished && (mates === g || asking)) {
      if (mates !== g) { setDir(1); setDraft(null) }
      setPicked(x.id)
      leave(mates, asking, wait, isFull)
    } else if (byHand) setPicked(x.id)
    if (allFull) { if (rest) setRest(null) }
    else if (byHand && tracking) {
      const nx = nextStep(mates, left)
      if (nx && nx.e.id !== x.id && nx.round === log.length - 1) { if (rest) setRest(null) } // superset: straight on to the other lift
      else {
        const total = restFor(x, settings.restSec)
        const then = nx ? (mates.length > 1 ? `${'AB'[mates.indexOf(nx.e)]}${nx.round + 1} · ${nx.e.name}` : `${x.name} · set ${log.length + 1} of ${x.sets}`)
          : nextOpen(mates, 1, isFull)?.[0].name ?? 'Last sets'
        setRest({ endsAt: Date.now() + total * 1000, total, next: then })
      }
    }
    const to = log.length >= x.sets ? upTo(x, log) : undefined
    void undoable(x.name, () => setSetsDone(today, dayId, x.id, log.length, x.sets, ids, log), { detail: to ? `Next workout ${fmtWeight(to)} ${x.unit}` : detail, onUndo: backTo(x.id, rest) })
  }
  const sets = (x: DayExercise, n: number, r: (k: number) => number): LoggedSet[] =>
    Array.from({ length: n }, (_, k) => logOf(x)[k] ?? { w: x.noWeight ? 0 : x.weight, r: r(k) })
  const logSet = () => {
    // Nothing to log, or the plate is still turning to the other lift of the superset: this tap was for that one.
    if (!hand || flying || (adding && !soon) || (held && !moved?.early) || turn?.e.id !== hand.id) return
    if (moved) { window.clearTimeout(later.current); setMoved(null) }
    setGo(false)
    const x = hand
    knock(x.reps && reps >= breakAt(x.reps) ? 5 : 3.4, true)
    const n = tracking ? count(x) + 1 : x.sets, r = x.reps ? ` · ${fmtReps(reps)}` : ''
    save(x, sets(x, n, () => reps), tracking ? `Set ${n} of ${x.sets}${r}` : `Done${r}`, BEAT.next, true)
  }
  /** The circle in the list: the whole lift at once (sets you haven't logged count as their aim), or none of it. */
  const tick = (x: DayExercise) => {
    if (!isDone(x)) { save(x, sets(x, x.sets, (k) => aimFor(x, k, last(x))), 'Done', BEAT.ticked, false); return }
    haptic()
    if (!g) setPicked(x.id)
    void undoable(x.name, () => setSetsDone(today, dayId, x.id, 0, x.sets, ids), { detail: 'Not done', onUndo: backTo(x.id, rest) })
  }

  /* ---------- moving up ---------- */

  const adds = useRef<HTMLDivElement>(null)
  const askId = ask?.id, askUnit = ask?.unit
  useLayoutEffect(() => {
    const spots = adds.current?.querySelectorAll('button')
    if (!askId || !askUnit || !spots) return
    const come = () => offer([...spots], platesFor(askUnit).map((p) => `+${fmtWeight(p)}`), askUnit.toUpperCase())
    const t = soon ? window.setTimeout(come, BEAT.early) : (come(), 0)
    // The top of the page, or on a small screen just far enough down for both plates and their weights to clear the tabs.
    const tabs = document.querySelector(soon ? '.lf-dock' : '.tabs')?.getBoundingClientRect().top ?? window.innerHeight
    scrollPage(Math.max(0, (scroller()?.scrollTop ?? 0) + spots[0].getBoundingClientRect().bottom + 44 - tabs), true)
    return () => window.clearTimeout(t)
  }, [askId, askUnit, soon])
  /** You tapped one of the two: it lands on the big plate, then the next lift rolls in. */
  const take = (i: number) => {
    if (!ask || !g || flying) return
    const x = ask, home = g, more = asks.length > 1, finished = groupDone(g), to = x.weight + platesFor(x.unit)[i], n = nextOpen(g, 1), mid = soon
    setFlying(true)
    haptic()
    choose(i, () => {
      setFlying(false)
      haptic('thud')
      scrollToTop(true)
      setMoved({ id: x.id, to, early: mid })
      if (mid) {
        void undoable(x.name, () => pickWeight(today, x.id, to, dayId), { detail: `Next workout ${fmtWeight(to)} ${x.unit}`, onUndo: () => { clear(); setPicked(x.id) } })
        after(BEAT.said, () => setMoved(null))
        return
      }
      void undoable(x.name, () => saveExercise(withWeight(x, to)), { detail: `${fmtWeight(x.weight)} → ${fmtWeight(to)} ${x.unit}`, onUndo: () => { clear(); setPicked(x.id) } })
      after(BEAT.said, () => {
        setMoved(null)
        setDir(1)
        setPicked(!more && finished ? n?.[0].id ?? null : home[0].id)
      })
    })
  }
  const notNow = () => {
    if (!ask || !g || flying) return
    const finished = groupDone(g), x = ask
    haptic()
    if (soon) { setPutOff([...putOff, `${x.id}:${count(x)}`]); scrollToTop(true); return }
    scrollToTop(true)
    void undoable(x.name, () => keepWeight(finished ? today : lastBy.get(x.id)!.date, x.id, dayId), { detail: `Stays at ${fmtWeight(x.weight)} ${x.unit}`, onUndo: () => { clear(); setPicked(x.id) } })
    setPicked(x.id)
    if (finished && asks.length === 1) leave(g, false, BEAT.stay, groupDone)
  }

  /* ---------- the weight, on the plate itself ---------- */

  const unit = e?.unit ?? 'kg', by = unit === 'lbs' ? 5 : 2.5
  const tapPlate = () => {
    if (!e || edit || adding || held) return
    haptic()
    setDraft({ id: e.id, weight: e.weight, sets: e.sets, reps: e.reps })
  }
  const holdSets = useHold((d) => { haptic('tick'); setDraft((s) => s && { ...s, sets: Math.min(12, Math.max(1, s.sets + d)) }) })
  const holdGoal = useHold((d) => { haptic('tick'); setDraft((s) => s && { ...s, reps: Math.min(50, Math.max(0, s.reps + d)) }) })
  const holdReps = useHold((d) => { haptic('tick'); knock(d > 0 ? 1 : -0.8); setTurned({ key: setKey, reps: Math.min(50, Math.max(1, reps + d)) }) })
  const saveDraft = () => {
    if (!e || !edit) return
    haptic('set')
    const next = { ...withWeight(e, edit.weight), sets: edit.sets, reps: edit.reps }
    void saveEdit(e, next)
    setDraft(null)
    knock(2.4, true)
  }

  /* ---------- what the plate says ---------- */

  const faceOf = (x: DayExercise, left: number | null): Side => {
    const d = edit && x === e ? { ...x, ...edit, noWeight: x.noWeight && !edit.weight } : x, log = logOf(x), n = Math.min(count(x), d.sets)
    // Sets still to do say which one they are; done ones say what you got.
    const labels = Array.from({ length: d.sets }, (_, k) => {
      const r = k < n ? log[k]?.r : 0
      return r ? (d.sets > 5 ? String(r) : fmtReps(r).toUpperCase()) : d.sets > 6 ? String(k + 1) : `SET ${k + 1}`
    })
    // Each piece climbs from the restart to the break; the set in hand shows the reps on the button.
    const climb = (r: number) => (d.reps ? Math.max(0.08, climbed(d, r)) : 1)
    const fill = labels.map((_, k) => (k < n ? (log[k]?.r ? climb(log[k].r) : 1) : k === n && x === hand && !d.noWeight && d.reps && !edit && !held ? climb(reps) : 0))
    const base = { labels, done: n, fill }, u = d.unit.toUpperCase()
    const weight = d.noWeight ? { big: 'ADD' } : { big: fmtWeight(d.weight), unit: u }
    if (moved?.id === x.id) return { ...(moved.early ? { labels, done: n, fill: fill.map((v, k) => (k < n ? v : 0)) } : { labels: labels.map((_, k) => `SET ${k + 1}`), done: 0 }), big: fmtWeight(moved.to), unit: u, caption: fmtReps(restartAt(x.reps)).toUpperCase(), quiet: true }
    if (left !== null) return { ...base, big: fmtClock(left), caption: turn && !turn.e.noWeight ? `THEN ${fmtWeight(turn.e.weight)} ${turn.e.unit.toUpperCase()}` : 'REST', marks: ['−15', '+15'] }
    if (edit && x === e) return { ...base, ...weight, caption: `${d.sets} × ${d.reps || 'FAIL'}` }
    if (d.noWeight) return { ...base, ...weight, caption: 'WEIGHT' }
    const r = x === hand && n < x.sets ? reps : log[n - 1]?.r || aimFor(x, Math.min(n, x.sets - 1), last(x))
    return { ...base, ...weight, caption: d.reps ? fmtReps(r).toUpperCase() : 'TO FAIL', quiet: adding }
  }
  const plain = { labels: [], done: 0, quiet: true }
  const repsDone = list.reduce((t, x) => t + logOf(x).reduce((a, s) => a + s.r, 0), 0)
  const make = (left: number | null): Lift => {
    const one = (key: string, s: Omit<Side, keyof typeof plain>, core = 0): Lift => ({ key, on: 0, core, lit: false, adding: false, sides: [{ ...plain, ...s }] })
    if (!day) return one('rest', { big: 'REST', caption: 'RECOVER', top: 'NO LIFTS TODAY', bottom: upNext ? `BACK ${upNext.day.toUpperCase()}` : '' })
    if (allDone) {
      const setsDone = list.reduce((t, x) => t + x.sets, 0)
      return one('done', {
        big: 'DONE', caption: `${list.length} OF ${list.length} LIFTS`, top: `${setsDone} SETS${repsDone ? `  ${repsDone.toLocaleString('en-US')} REPS` : ''}`,
        bottom: session?.finishedAt ? `FINISHED ${new Date(session.finishedAt).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).toUpperCase()}` : '',
      }, 1)
    }
    if (!g) return one('empty', { big: day.short.toUpperCase(), caption: 'NO LIFTS' })
    return { key: groupKey, on: Math.min(face, g.length - 1), core: left !== null && rest ? left / rest.total : 0, lit: !!edit, adding, sides: g.map((x) => faceOf(x, left)) }
  }
  const setNo = e ? Math.min(count(e) + 1, e.sets) : 0
  const label = !day ? `Rest day.${upNext ? ` Back ${upNext.day}` : ''}`
    : allDone ? `${day.name} done. ${list.length} lifts`
      : e ? `${e.name}, ${e.noWeight ? 'no weight yet' : `${fmtWeight(e.weight)} ${e.unit}`}, set ${setNo} of ${e.sets}. Tap to change the weight, swipe for another lift` : `${day.name}, no lifts yet`

  /* ---------- the list under it ---------- */

  // Like a to-do list: lifts still to do first, starting with the one after this one, then the ones crossed off.
  const ring = [...groups.keys()].map((k) => groups[(Math.max(at, 0) + k + (g ? 1 : 0)) % groups.length]).filter((x) => x !== g)
  const rows = g ? [...ring.filter((x) => !groupDone(x)), ...ring.filter(groupDone)] : groups
  const liftsDone = list.filter(isDone).length
  /** Hold a lift in the list and drop it on another: the two become a superset (the one dropped on goes first). */
  const pair = (target: string, dragged: string) => {
    const a = byId.get(target), b = byId.get(dragged)
    if (!day || !a || !b) return
    haptic()
    void undoable('Superset', () => setSuperset(day.id, target, dragged), { detail: `${a.name} + ${b.name}` })
  }
  const docked = !!e && !editing
  /** The lift the button logs. */
  const d = (hand ?? e)!
  /** While the plate asks about one lift of a superset, the button says which one its set is for. */
  const pairOf = soon && g && g.length > 1 ? `${'AB'[g.findIndex((x) => x.id === d.id)]}, ` : ''
  const inWeek = weekCount(wp, sessions)

  return (
    <section className={`td hm lf${docked ? ' docked' : ''}${ask || hold === 'ask' ? ' asking' : ''}${adding ? ' picking' : ''}${soon ? ' soon' : ''}`}>
      <header className="hm-head">
        <h1 className="visually-hidden">{day ? `${day.name}: ${liftsDone} of ${list.length} lifts done` : 'Rest day'}</h1>
        <small className="hm-kick">
          <span>{!day ? formatDay(today, { day: 'numeric', month: 'long' }) : editing ? `${list.length} lifts` : allDone ? 'Workout done' : g ? `Lift ${at + 1} of ${groups.length}` : day.name}</span>
          {day && <button className="td-back" {...onTapUp(() => { clear(); setEditing(!editing) })}>{editing ? 'Done' : 'Edit'}</button>}
        </small>
        <div className="hm-line">
          <Word key={dayId} word={(day?.short ?? 'Rest').toUpperCase()} rest={!day} />
          <button className="hm-day lf-day" {...onTapUp(() => schedule.openWeek(week))} aria-label={`${FULL_DAY[ti]}. Open this week`}>
            {FULL_DAY[ti]}
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 9l7 7 7-7" /></svg>
          </button>
        </div>
      </header>

      {editing && day ? <EditList day={day} list={list} /> : (
        <>
          <LiftPlate
            make={make} rest={tracking ? rest : null} clock={!edit && (!adding || (soon && !moved && !flying)) && hold !== 'ask'} onRest={changeRest} onRestEnd={endRest}
            onNudge={edit ? (d) => setDraft((s) => s && { ...s, weight: Math.max(0, Math.round((s.weight + d) * 100) / 100) }) : undefined} step={by} unit={unit}
            dir={dir} canStep={!!g && !edit && !adding && !held && !!nextOpen(g, 1)} onTap={tapPlate} label={label}
            onStep={(d) => { const to = nextOpen(g, d); if (to) { haptic(); goTo(to, d) } }}
          />

          {g && e && (
            <div className={`lf-now${flying ? ' hush' : ''}`}>
              <div key={e.id} className="lf-name">
                <h2 className={e.name.length > 24 ? 'long' : ''}>{e.name}</h2>
                {!edit && <p>{e.sets} × {e.reps || 'fail'}</p>}
              </div>
              {edit ? (
                <div className="lf-edit">
                  <span>
                    <button aria-label="Fewer sets" {...holdSets(-1)}><GlyphMinus size={18} /></button>
                    <b>{edit.sets}<small>sets</small></b>
                    <button aria-label="More sets" {...holdSets(1)}><GlyphPlus size={18} /></button>
                  </span>
                  <span>
                    <button aria-label="Fewer reps" {...holdGoal(-1)}><GlyphMinus size={18} /></button>
                    <b>{edit.reps || 'fail'}<small>{edit.reps ? 'reps' : ''}</small></b>
                    <button aria-label="More reps" {...holdGoal(1)}><GlyphPlus size={18} /></button>
                  </span>
                </div>
              ) : moved ? (
                <p key="to" className="lf-say" role="status"><span>{groupDone(g) || moved.early ? 'Next workout' : 'Now'} <b>{fmtWeight(moved.to)} {e.unit} × {restartAt(e.reps)}</b></span></p>
              ) : ask ? (
                <>
                  <p key={ask.id} className="lf-say">
                    <span>{groupDone(g) || soon ? 'You hit ' : ''}{breakAt(ask.reps)}{setsToBreak(ask.sets) > 1 ? ' twice' : ''}{groupDone(g) || soon ? '' : ' last time'}. Add a plate.</span>
                    <button className="lf-txt" {...onTapUp(notNow)}>{soon ? 'Later' : 'Not now'}</button>
                  </p>
                  <div ref={adds} key={`${ask.id}+`} className={`lf-adds${plateWorks() ? '' : ' flat'}`}>
                    {platesFor(ask.unit).map((p, i) => (
                      <button
                        key={p} aria-label={`Add ${fmtWeight(p)} ${ask.unit}, ${fmtWeight(ask.weight + p)} ${ask.unit} next`}
                        onPointerDown={() => pinch(i, true)} onPointerUp={() => { pinch(i, false); take(i) }} onPointerLeave={() => pinch(i, false)} onPointerCancel={() => pinch(i, false)}
                        onClick={(ev) => { if (ev.detail === 0) take(i) }}
                      >
                        <i aria-hidden="true">+{fmtWeight(p)}</i>
                        <span>{fmtWeight(ask.weight + p)} {ask.unit}</span>
                      </button>
                    ))}
                  </div>
                </>
              ) : (
                <>
                  {g.length > 1 && <p className="lf-ss">{face === 0 ? <>Superset, then <b>{g[1].name}</b> with no rest</> : <>Superset with <b>{g[0].name}</b>, then rest</>}</p>}
                  {e.dropWeight ? <p className="lf-ss">Then drop to <b>{fmtWeight(e.dropWeight)} {e.unit}</b></p> : null}
                  {!e.noWeight && e.reps > 0 && <Goal e={e} hit={breaks(e, logOf(e))} heavier={last(e).heavier && !count(e)} up={upTo(e)} />}
                </>
              )}
            </div>
          )}

          {allDone && (
            <div className="lf-climb lf-week" role="img" aria-label={`${inWeek.done} of ${inWeek.total} workouts this week`}>
              <span>This week</span>
              <div className="lf-ticks">{Array.from({ length: Math.max(inWeek.total, 1) }, (_, i) => <i key={i} className={i < inWeek.done ? 'on' : ''} />)}</div>
              <span>{inWeek.done}/{inWeek.total}</span>
            </div>
          )}

          <div className="lf-up">
            {day ? (
              <>
                {list.length > 0 && <div className="hm-eaten"><h2>{rows.some((x) => !groupDone(x)) ? 'Up next' : g ? 'Done' : 'Workout'}</h2><p>{liftsDone} <small>of {list.length} done</small></p></div>}
                {rows.length > 0 && <LiftList groups={rows} onPair={pair} render={(x, ss) => (
                  <LiftRow
                    key={x.id} e={x} ss={ss} done={isDone(x)} count={count(x)} log={logOf(x)} last={last(x)} owed={!count(x) && owed(x)}
                    onTick={() => tick(x)} onPick={() => { const to = groupOf(x.id)!; if (groupDone(to)) return; haptic(); goTo(to, 1); scrollToTop(true) }}
                  />
                )} />}
                {!list.length && <p className="hm-none">No exercises yet. Tap Edit to add the first one.</p>}
                {!trainedToday && <button className="hm-copy" onClick={() => void schedule.rest(today)}>Can&apos;t train today</button>}
                {upNext && <p className="td-weektext hm-week">Next workout <b>{upNext.day} · {upNext.name}</b></p>}
              </>
            ) : upNext && (
              <>
                <div className="hm-eaten"><h2>Next workout</h2></div>
                <ul className="hm-list"><li className="hm-row lf-row"><span className="lf-main"><strong>{upNext.name}</strong><span>{upNext.day}</span></span></li></ul>
                {upNext.thisWeek && <button className="hm-copy" onClick={() => void schedule.put(today, upNext.id)}>Train today instead</button>}
              </>
            )}
          </div>

          {docked && createPortal(
            <div className={`lf-dock${go ? ' go' : ''}${adding && !soon ? ' off' : ''}`}>
              {edit ? (
                <>
                  <button className="lf-log" {...onTapUp(saveDraft)}><b>Save {fmtWeight(edit.weight)} {e.unit}</b><small>{edit.sets} × {edit.reps || 'fail'}</small></button>
                  <button className="lf-side" aria-label="Cancel" {...onTapUp(() => { haptic(); setDraft(null) })}>
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
                  </button>
                </>
              ) : (
                <>
                  {d.reps > 0 && <button className="lf-side" aria-label="One rep less" {...holdReps(-1)}><GlyphMinus size={21} /></button>}
                  <button className="lf-log" {...onTapUp(logSet)}>
                    <b><Check size={19} /><span key={reps}>{d.reps ? fmtReps(reps) : tracking ? 'Set done' : 'Done'}</span></b>
                    <small>
                      {go ? 'Go, ' : ''}{tracking ? `${pairOf}${go || pairOf ? 's' : 'S'}et ${Math.min(count(d) + 1, d.sets)}${d.reps ? '' : ` of ${d.sets}`}` : `All ${d.sets} sets`}
                      {d.reps > 0 && reps >= breakAt(d.reps) && !upTo(d) && breaks(d, logOf(d)) < setsToBreak(d.sets) ? ` · ${breaks(d, logOf(d)) + 1 >= setsToBreak(d.sets) ? 'moves you up' : `counts as ${breaks(d, logOf(d)) + 1} of ${setsToBreak(d.sets)}`}` : d.reps > 0 && ` · ${lastReps(count(d), last(d)) !== undefined ? `last time ${lastReps(count(d), last(d))}` : last(d).heavier ? 'new weight' : 'first time'}`}
                    </small>
                  </button>
                  {d.reps > 0 && <button className="lf-side" aria-label="One rep more" {...holdReps(1)}><GlyphPlus size={21} /></button>}
                </>
              )}
            </div>,
            document.body,
          )}
        </>
      )}

      {schedule.sheets}
    </section>
  )
}

/* ---------- small parts ---------- */

/** The day's word, as on Home: its letters drop in, an outline on a rest day. */
const Word = ({ word, rest }: { word: string; rest: boolean }) => (
  <span className="hm-word" style={{ '--hm-fit': Math.min(1, 6 / word.length) } as CSSProperties} aria-hidden="true">
    <b><span className={`in cold${rest ? ' rest' : ''}`}>{[...word].map((c, i) => <u key={i} style={{ '--i': i } as CSSProperties}>{c}</u>)}</span></b>
  </span>
)

/** What it takes to move up, and how far you are. The plate's rim shows the climb itself. */
function Goal({ e, hit, heavier, up }: { e: Exercise; hit: number; heavier: boolean; up?: number }) {
  const top = breakAt(e.reps), n = setsToBreak(e.sets)
  if (up) return <p key="up" className="lf-goal up"><span>Next workout <b>{fmtWeight(up)} {e.unit} × {restartAt(e.reps)}</b></span></p>
  return (
    <p className="lf-goal">
      <span>{hit >= n ? 'Pick your plate after the last set' : heavier ? <>New weight. Climb from <b>{restartAt(e.reps)}</b> to <b>{top}</b></> : <>{n > 1 ? 'Two sets' : 'One set'} of <b>{top}</b> moves you up</>}</span>
      <span key={hit}>{Math.min(hit, n)} of {n}</span>
    </p>
  )
}

/** One line per other lift: tick it, or tap it to put it on the plate. */
function LiftRow({ e, ss, done, count, log, last, owed, onTick, onPick }: {
  e: Exercise
  /** In a superset: 0 (done first) or 1. */
  ss?: 0 | 1
  done: boolean; count: number; log: LoggedSet[]; last: LastTime; owed: boolean
  onTick: () => void; onPick: () => void
}) {
  const got = log.map((s) => s.r).filter(Boolean)
  const was = log[log.length - 1]?.w ?? 0, up = done && was > 0 && e.weight > was ? ` · up ${fmtWeight(e.weight - was)} ${e.unit}` : ''
  const plan = `${e.sets} × ${e.reps || 'fail'}${done || !e.reps ? '' : owed ? ' · ready to move up' : last.heavier ? ` · start at ${restartAt(e.reps)}` : ''}`
  const best = [...(log.length ? log.filter((s) => s.w === e.weight).map((s) => s.r) : last.reps ?? [])].sort((x, y) => y - x)
  return (
    <li className={`hm-row lf-row${done ? ' done' : ''}${ss !== undefined ? ` ss${ss}` : ''}`} data-id={e.id}>
      <button className="lf-check" aria-pressed={done} aria-label={`${e.name} ${done ? 'done' : 'not done'}`} {...onTapUp(onTick)}><Check /></button>
      <button className="lf-main" {...onTapUp(onPick)}>
        <strong>{e.name}</strong>
        <span>{done ? `${got.length ? `${got.join(', ')} reps` : plan}${up}` : `${ss !== undefined ? `Superset ${'AB'[ss]} · ` : ''}${count > 0 ? `${count} of ${e.sets} sets` : plan}`}</span>
      </button>
      <span className="lf-kg climb">{e.noWeight ? '–' : <span>{fmtWeight(e.weight)}<small>{e.unit}</small></span>}
        {!e.noWeight && e.reps > 0 && !done && <span className="lf-near" role="img" aria-label={`Best sets ${best.slice(0, 2).join(' and ') || 'none yet'}, moves up at ${breakAt(e.reps)}`}>{Array.from({ length: setsToBreak(e.sets) }, (_, k) => <i key={k} style={{ '--v': climbed(e, best[k] ?? 0) } as CSSProperties} />)}</span>}
      </span>
    </li>
  )
}

/* ---------- the list: superset pairs joined, hold and drop to pair ---------- */

function LiftList({ groups, onPair, render }: { groups: Group[]; onPair: (target: string, dragged: string) => void; render: (e: DayExercise, ss?: 0 | 1) => ReactNode }) {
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
    let row: HTMLElement | null = null, target: HTMLElement | null = null, timer = 0, lifted = false, x0 = 0, y0 = 0
    const clear = () => {
      window.clearTimeout(timer)
      if (row) { row.classList.remove('lift'); row.style.transform = '' }
      target?.classList.remove('target')
      row = null; target = null; lifted = false
    }
    const start = (ev: TouchEvent) => {
      clear()
      const r = (ev.target as Element).closest<HTMLElement>('.lf-row')
      if (!r || !single.current.has(r.dataset.id ?? '') || (ev.target as Element).closest('.lf-check')) return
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
      const under = document.elementFromPoint(t.clientX, t.clientY)?.closest<HTMLElement>('.lf-row') ?? null
      row.style.pointerEvents = ''
      const ok = under && under !== row && single.current.has(under.dataset.id ?? '') ? under : null
      if (ok !== target) { target?.classList.remove('target'); ok?.classList.add('target'); if (ok) haptic('tick') }
      target = ok
    }
    const end = () => {
      const a = target?.dataset.id, b = row?.dataset.id
      const go = lifted && a && b
      clear()
      if (go) pairRef.current(a!, b!)
    }
    // Letting go of a lifted row must not also open it (the tap comes before touchend).
    const up = (ev: Event) => { if (lifted) ev.stopPropagation() }
    const menu = (ev: Event) => { if (row) ev.preventDefault() }
    ul.addEventListener('touchstart', start, { passive: true })
    ul.addEventListener('touchmove', move, { passive: false })
    ul.addEventListener('touchend', end)
    ul.addEventListener('touchcancel', clear)
    ul.addEventListener('pointerup', up, true)
    ul.addEventListener('contextmenu', menu)
    return () => {
      clear()
      ul.removeEventListener('touchstart', start)
      ul.removeEventListener('touchmove', move)
      ul.removeEventListener('touchend', end)
      ul.removeEventListener('touchcancel', clear)
      ul.removeEventListener('pointerup', up, true)
      ul.removeEventListener('contextmenu', menu)
    }
  }, [])

  return <ul ref={ref} className="hm-list">{groups.map((g) => (g.length > 1 ? g.map((e, k) => render(e, k as 0 | 1)) : render(g[0])))}</ul>
}

/* ---------- Edit: the day's lifts ---------- */

function EditList({ day, list }: { day: PlanDay; list: DayExercise[] }) {
  const [open, setOpen] = useState<string | null>(null)
  const weight = (e: Exercise) => (e.noWeight ? 'no weight yet' : `${e.dropWeight ? `${fmtWeight(e.weight)} → ${fmtWeight(e.dropWeight)}` : fmtWeight(e.weight)} ${e.unit}`)
  return (
    <ul className="hm-list lf-plan">
      {list.map((e) => (
        <li key={e.id} className="hm-row">
          <div className="lf-row">
            <button className="lf-minus" onClick={() => { haptic('warn'); void undoable(`Removed ${e.name} from ${day.short}`, () => removeExerciseFromDay(day.id, e.id)) }} aria-label={`Remove ${e.name} from this day`}><GlyphMinus size={15} weight={3} /></button>
            <button className="lf-main" aria-expanded={open === e.id} onClick={() => setOpen(open === e.id ? null : e.id)}>
              <strong>{e.name}</strong>
              <span>{e.sets} × {e.reps || 'fail'} · {weight(e)}</span>
            </button>
            <svg className={`lf-chev${open === e.id ? ' open' : ''}`} width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
          </div>
          {open === e.id && <ExerciseForm e={e} onDone={() => setOpen(null)} onSave={(x) => saveEdit(e, x)} />}
        </li>
      ))}
      <li className="hm-row">
        {open === 'new'
          ? <ExerciseForm onDone={() => setOpen(null)} onSave={(x) => undoable(`Added ${x.name} to ${day.short}`, () => addExerciseToDay(day.id, x))} />
          : <button className="hm-copy" onClick={() => setOpen('new')}>Add exercise</button>}
      </li>
    </ul>
  )
}

type Draft = { name: string; sets: string; reps: string; weight: string; unit: WeightUnit; drop: string }
const toDraft = (e?: Exercise): Draft => ({
  name: e?.name ?? '', sets: String(e?.sets ?? 3), reps: String(e?.reps ?? 10), weight: e && !e.noWeight ? String(e.weight) : '',
  unit: e?.unit ?? 'kg', drop: e?.dropWeight ? String(e.dropWeight) : '',
})
const num = (s: string) => (s.trim() === '' ? NaN : Number(s))

/** The form's lift: what it doesn't show (the lift's own rest time) stays as it was. */
function fromDraft(d: Draft, id: string, was?: DayExercise): DayExercise | null {
  // An empty weight is allowed: the lift is saved with no weight yet, to set at the gym.
  const empty = d.weight.trim() === ''
  // Sets and reps are whole numbers; the number pad has a dot for weights, so a stray dot rounds here.
  const sets = Math.round(num(d.sets)), reps = Math.round(num(d.reps)), weight = empty ? 0 : num(d.weight), drop = num(d.drop)
  if (!d.name.trim() || !(sets > 0) || !(reps >= 0) || !(weight >= 0)) return null
  return {
    ...was, id, name: d.name.trim(), sets, reps, weight, unit: d.unit,
    noWeight: empty ? true : undefined, dropWeight: drop > 0 ? drop : undefined, updatedAt: Date.now(),
  }
}

function ExerciseForm({ e, onDone, onSave }: { e?: DayExercise; onDone: () => void; onSave: (x: DayExercise) => Promise<void> }) {
  const [d, setD] = useState(() => toDraft(e))
  const set = (k: keyof Draft) => (ev: { target: { value: string } }) => setD({ ...d, [k]: ev.target.value })
  const [id] = useState(() => e?.id ?? `custom-${Date.now().toString(36)}`)
  const x = fromDraft(d, id, e)
  const save = async () => {
    if (!x) return
    await onSave(x)
    onDone()
  }
  return (
    <div className="lf-form">
      <label>Name<input {...WORD} value={d.name} onChange={set('name')} placeholder="e.g. Cable Crossover" /></label>
      <div className="lf-form-two">
        <label>Sets<input {...WHOLE} value={d.sets} onChange={set('sets')} /></label>
        <label>Reps<input {...WHOLE} value={d.reps} onChange={set('reps')} placeholder="0 = fail" /></label>
        <label>Weight<input {...NUM} value={d.weight} onChange={set('weight')} /></label>
        <label>Drop to<input {...NUM} value={d.drop} onChange={set('drop')} placeholder="—" /></label>
      </div>
      <div className="lf-form-end">
        <div className="unit-seg" role="radiogroup" aria-label="Unit" style={{ '--n': 2, '--i': d.unit === 'lbs' ? 1 : 0 } as CSSProperties}>
          <span className="unit-thumb" aria-hidden="true" />
          {(['kg', 'lbs'] as const).map((u) => <button type="button" role="radio" key={u} aria-checked={d.unit === u} onClick={() => setD({ ...d, unit: u })}>{u}</button>)}
        </div>
        <button type="button" onClick={onDone}>Cancel</button>
        <button type="button" className="lf-save" disabled={!x} onClick={save}>Save</button>
      </div>
      <p className="td-note">Reps 0 = to failure. A lift on two days keeps one weight; sets and reps are for this day.</p>
    </div>
  )
}
