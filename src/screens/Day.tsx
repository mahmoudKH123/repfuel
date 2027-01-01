import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { getSettings, patchReport, saveDayChange, saveLife, weekState } from '../db/repo'
import { undoable } from '../db/undo'
import { dayType } from '../logic/budget'
import { addDays, formatDay, fromKey, toKey } from '../logic/dates'
import { FULL_DAY, dayIndex, restOn, weekOf } from '../logic/schedule'
import { clock, live, long, planDay, say, START, type Block, type Change, type DayChange, type Kind, type Life, type Plan, type Real } from '../logic/day'
import { leave, rollsIn, thump } from '../ui/dialEngine'
import { Question, SetPlate, useDial, usePlate } from '../ui/SetPlate'
import { Chev, Go } from '../ui/setParts'
import { Check } from '../ui/icons'
import { haptic } from '../ui/haptic'
import { useNow } from '../ui/hooks'
import { scrollPage } from '../ui/scroller'
import { onListTap, onTapUp } from '../ui/tap'
import { useWeekPlan } from '../ui/weekPlan'
import { Word } from './Settings'
import { clashText, LIFE, Result, ringOf, StepBody, stepsFor, useLife } from './DaySetup'

/* My day: your 24 hours on the plate, what comes next, and one button for when the day doesn't go to plan. The plan is
   worked out from your answers (Settings > My day), today's workout and what you've logged; only what you changed about
   today is saved. */

interface Props {
  onTrain: () => void
  /** `at`: food for an earlier meal, logged at that time. */
  onAdd: (at?: number) => void
  onReport: () => void
}
const k = (v: number) => Math.round(v).toLocaleString('en-US')
const Arrow = () => <svg width="9" height="14" viewBox="0 0 8 13" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6.5 1.5l-5 5 5 5" /></svg>
const isMeal = (b: Block) => b.id.startsWith('meal')

export function Day(p: Props) {
  const life = useLife()
  if (life === undefined) return null
  return life ? <MyDay key={JSON.stringify(life)} {...p} life={life} /> : <Setup />
}

/* ---------- the first time ---------- */

function Setup() {
  const [draft, setDraft] = useState(START), [at, setAt] = useState(-1), [dir, setDir] = useState(1), [gone, setGone] = useState(false)
  const steps = stepsFor(draft), step = steps[at], end = at >= steps.length
  const turn = useRef<HTMLDivElement>(null), done = useRef(false)
  useState(rollsIn) // the first plate rolls in too
  useLayoutEffect(() => { document.documentElement.dataset.day = 'training'; scrollPage(0) }, [at])
  /** The plate rolls by itself (ui/dialEngine.ts); the words go the same way: a copy of the old ones slides off meanwhile. */
  const go = (to: number) => {
    haptic()
    const old = turn.current?.querySelector<HTMLElement>('.sx-page:not(.dy-gone)')
    if (old) {
      const copy = old.cloneNode(true) as HTMLElement
      copy.classList.add('dy-gone')
      copy.inert = true
      copy.style.setProperty('--dir', String(to > at ? 1 : -1))
      turn.current!.append(copy)
      window.setTimeout(() => copy.remove(), 260)
    }
    setDir(to > at ? 1 : -1)
    setAt(to)
  }
  const finish = () => {
    if (done.current) return
    done.current = true
    setGone(true)
    haptic()
    leave(() => { rollsIn(); void saveLife(draft) })
  }
  const word = at < 0 ? 'My day' : end ? 'Ready' : LIFE[step].word
  return (
    <section className={`td hm sx in dy dy-first${at < 0 ? '' : ' dy-asking'}${gone ? ' dy-leaving' : ''}`}>
      <header className="hm-head">
        <h1 className="visually-hidden">{word}</h1>
        <small className="hm-kick">{at < 0 ? <span>First time here</span> : <button type="button" className="sx-back" {...onTapUp(() => go(at - 1))}><Arrow />{end ? 'Back' : `Question ${at + 1} of ${steps.length}`}</button>}</small>
        <div className="hm-line"><Word word={word.toUpperCase()} outline={false} /></div>
      </header>
      <div className="sx-stage"><SetPlate open /></div>
      <div className="dy-turn" ref={turn}>
        <Question.Provider value={at + 1}>
          <div key={at} className="sx-page" style={{ '--dir': dir } as CSSProperties}>
            {at < 0 && <Welcome />}
            {step && <><h2 className="dy-q">{LIFE[step].ask}</h2><StepBody step={step} life={draft} set={setDraft} /></>}
            {end && <Result life={draft} />}
          </div>
        </Question.Provider>
      </div>
      <Go onGo={() => { if (end) finish(); else go(at + 1) }}>{at < 0 ? 'Start' : end ? 'Use this plan' : 'Next'}</Go>
    </section>
  )
}
function Welcome() {
  const p = planDay(START, 'office', 'Workout', { kcal: 2400, protein: 150 })
  usePlate({ key: 'life-hello', big: '24', unit: 'H', caption: 'YOUR DAY', dial: { value: 720, per: 1440, step: 5, every: 60, min: 0 }, day: ringOf(p, START, 'GYM') })
  return <><h2 className="dy-q">Get fit around your job</h2><p className="dy-note">Answer a few questions. RepFuel plans when you eat, train and sleep, and fixes the day when work gets in the way.</p></>
}

/* ---------- the day ---------- */

type What = 'late' | 'woke' | 'cant' | 'out' | 'kind'

/** Everything the page needs from the other pages, kept up to date. */
const useDay = (date: string) => useLiveQuery(async () => {
  const week = weekOf(date), i = dayIndex(week, date)
  const [{ plan: wp, trained }, plan, settings, overrides, entries, session, report, change] = await Promise.all([
    weekState(week, date), db.plan.toArray(), getSettings(), db.days.where('date').equals(date).toArray(),
    db.entries.where('date').equals(date).toArray(), db.sessions.get(date), db.reports.get(week), db.changes.get(date),
  ])
  const find = (id?: string) => plan.find((d) => d.id === id), lift = find(trained.get(i) ?? wp.days[i])
  const rest = !lift, target = settings.targets[dayType(date, overrides, settings)]
  // Where the workout goes when it can't be today (the app's own rule for the week).
  const { r } = restOn(wp, i, i, trained), full = r.drop.length > 0
  const to = full || rest ? -1 : r.days.findIndex((d, j) => j > i && d === wp.days[i])
  // A rest day because you couldn't train: where that workout went.
  const gone = rest && change?.moved ? wp.days.findIndex((d, j) => j > i && d === change.moved) : -1
  const zero = fromKey(date).getTime(), at = (ms: number) => (ms - zero) / 60_000
  return {
    date, i, lift, rest, target, targets: settings.targets, change, full, moveTo: to < 0 ? undefined : FULL_DAY[to],
    movedTo: gone < 0 ? undefined : `${find(change?.moved)?.name} is now on ${FULL_DAY[gone]}.`,
    sent: !!report?.exportedAt,
    slept: !!report?.sleep.includes(date),
    ate: entries.map((e) => ({ at: at(e.createdAt), kcal: e.kcal, protein: e.protein })),
    trained: trained.has(i) ? (session?.finishedAt ? at(session.finishedAt) : (true as const)) : undefined,
  }
}, [date])

function MyDay({ life, onTrain, onAdd, onReport }: Props & { life: Life }) {
  const clockNow = useNow()
  // After midnight it's still the same day until shortly before you get up (as on every page: todayKey).
  const mins = clockNow.getHours() * 60 + clockNow.getMinutes(), night = mins < life.wake - 120
  const date = night ? addDays(toKey(clockNow), -1) : toKey(clockNow), now = night ? mins + 1440 : mins
  const data = useDay(date), weekPlan = useWeekPlan(date)
  const [view, setView] = useState<'day' | 'ask' | What>('day')
  const rest = data?.rest
  useLayoutEffect(() => { if (rest !== undefined) document.documentElement.dataset.day = rest ? 'rest' : 'training' }, [rest])
  useLayoutEffect(() => { scrollPage(0) }, [view])
  useEffect(() => {
    const back = () => setView('day') // its tab was tapped again
    window.addEventListener('rf-again', back)
    return () => window.removeEventListener('rf-again', back)
  }, [])

  const shown = useMemo(() => {
    if (!data) return null
    const { change: c, lift, target, ate, trained, i } = data, usual = life.week[i]
    const real: Real = { now, target, ate, trained, trip: life.gymTrip, gymLen: life.gymLen, workout: lift?.name ?? 'Workout', saved: c?.change.saved }
    return { real, usual, kind: c?.change.kind ?? usual, plan: live(planDay(life, usual, lift?.name ?? null, target, c?.change, c && { blocks: c.before, now: c.at }), real) }
  }, [data, life, now])
  if (!data || !shown) return null
  const { plan, kind, usual, real } = shown

  const use = (change: Change, before: Block[], at: number, noGym: boolean, label: string) => {
    const moved = noGym ? data.lift?.id : data.change?.moved
    const row: DayChange = { date, change, at, before, ...(moved ? { moved } : {}) }, save = () => saveDayChange(row)
    setView('day')
    haptic('set'); thump(3, true)
    void (noGym ? weekPlan.rest(date, save, label) : undoable(label, save))
  }
  const ctx: Ctx = { ...data, life, plan, kind, usual, now, real, rest: data.rest, liftShort: (data.lift?.short ?? 'GYM').toUpperCase(), use }
  const word = view === 'day' ? 'My day' : view === 'ask' ? 'Changed' : { late: 'Late', woke: 'Slept in', cant: 'No gym', out: 'Eat out', kind: kind === 'home' ? 'Office' : 'Home' }[view]
  const slept = () => { haptic(); void patchReport(weekOf(date), (r) => ({ sleep: r.sleep.includes(date) ? r.sleep.filter((d) => d !== date) : [...r.sleep, date].sort() })) }
  return (
    <section className={`td hm sx in dy${view === 'day' || view === 'ask' ? '' : ' dy-asking'}`}>
      <header className="hm-head">
        <h1 className="visually-hidden">{word}</h1>
        <small className="hm-kick">{view === 'day'
          ? <span>{kind === 'office' ? 'Office day' : kind === 'home' ? 'Working from home' : 'Day off'}</span>
          : <button type="button" className="sx-back" {...onTapUp(() => setView(view === 'ask' ? 'day' : 'ask'))}><Arrow />{view === 'ask' ? 'My day' : 'What changed'}</button>}</small>
        <div className="hm-line"><Word word={word.toUpperCase()} outline={data.rest && view === 'day'} />{view === 'day' && <span className="hm-day">{formatDay(date, { weekday: 'long' })}</span>}</div>
      </header>
      <div className="sx-stage"><SetPlate open /></div>
      {view === 'day' && <>
        <Today {...ctx} onSlept={slept} onTrain={onTrain} onAdd={(b) => onAdd(b.missed ? fromKey(date).getTime() + b.start * 60_000 : undefined)} />
        <button type="button" className="fa-line dy-report" {...onListTap(onReport)}><span>Weekly report<small>{data.sent ? 'Sent this week' : 'Due Thursday'}</small></span><Chev /></button>
        <Go show={!night && changes(ctx).length > 0} onGo={() => { haptic(); setView('ask') }}>My day changed</Go>
      </>}
      {view === 'ask' && <Ask {...ctx} pick={setView} />}
      {view !== 'day' && view !== 'ask' && <Fix key={view} what={view} {...ctx} />}
      {weekPlan.sheets}
    </section>
  )
}

type Ctx = Omit<NonNullable<ReturnType<typeof useDay>>, 'rest'> & {
  life: Life; plan: Plan; kind: Kind; usual: Kind; now: number; real: Real; rest: boolean; liftShort: string
  use: (change: Change, before: Block[], at: number, noGym: boolean, label: string) => void
}
const gymOf = (p: Plan) => p.blocks.find((b) => b.id === 'gym')
const openMeals = (p: Plan) => p.blocks.filter((b) => isMeal(b) && !b.done && !b.missed)
const upper = (b: Block, short: string) => (b.id === 'gym' ? short : b.id === 'leave' ? 'LEAVE' : b.name.toUpperCase())

function Today({ life, plan, kind, now, liftShort, movedTo, slept, trained, onSlept, onTrain, onAdd }: Ctx & { onSlept: () => void; onTrain: () => void; onAdd: (b: Block) => void }) {
  const [peek, setPeek] = useState<number | null>(null)
  const timer = useRef(0)
  useEffect(() => () => window.clearTimeout(timer.current), [])
  const at = peek ?? now, b = plan.blocks
  const over = (x: Block) => (x.id === 'sleep' ? false : x.id === 'gym' ? !!x.done || (!!trained && x.end <= now) : isMeal(x) ? !!x.done || !!x.missed : x.end <= now)
  // A meal you haven't logged is still next for a while after its time.
  const due = b.find((x) => isMeal(x) && !over(x) && x.start <= now && now - x.start < 45)
  const next = due ?? b.find((x) => x.start > now && !over(x)) ?? b.at(-1)!, asleep = now >= plan.bed
  const on = peek === null ? next : [...b].reverse().find((x) => x.start <= at && (x.end > at || x.id === 'sleep')) ?? null
  const steps = b.filter((x) => x.id !== 'work' && x.id !== 'leave'), share = steps.filter(over).length / steps.length
  const [t, ap] = clock(peek ?? (asleep ? life.wake : next.start))
  const dial = { value: at, per: 1440, step: 5, every: 60, min: life.wake - 60 }
  const grab = useDial({ ...dial, max: plan.bed + 60 }, (v) => { window.clearTimeout(timer.current); setPeek(v) }, () => { timer.current = window.setTimeout(() => setPeek(null), 1500) })
  usePlate({ key: 'day', big: t, unit: ap, caption: peek === null ? (asleep ? 'WAKE UP' : upper(next, liftShort)) : on ? upper(on, liftShort) : 'FREE', dial, day: ringOf(plan, life, liftShort), core: Math.max(0.02, share) }, { grab })
  const doing = b.find((x) => x.id === 'work' && x.start <= now && x.end > now)
  const clash = clashText(plan, kind, life)
  const gymSub = (x: Block) => x.done ? `Done at ${say(x.end)}` : trained ? 'Started, tap to go on' : x.end <= now ? 'Not done yet' : x.start <= now ? `Now, until ${say(x.end)}`
    : clash && plan.side !== 'none' ? `${plan.side === 'after' ? 'After' : 'Before'} work today, leave at ${say(x.start - life.gymTrip)}` : `Leave at ${say(x.start - life.gymTrip)}, about ${long(life.gymLen)}`
  const mealSub = (x: Block) => x.missed ? 'Nothing logged, tap to add' : !x.done && !x.kcal ? 'Today’s calories are used up' : `${k(x.kcal ?? 0)} kcal, ${x.protein ?? 0} g protein`
  const sub = (x: Block) => x.id === 'wake' ? (slept ? 'Slept enough' : `Slept your ${long(life.sleep)}? Tick it`) : x.id === 'gym' ? gymSub(x) : x.id === 'work' ? `Until ${say(x.end)}` : x.id === 'leave' ? `${life.commute} min trip` : x.id === 'sleep' ? `${long(life.sleep)}, up at ${say(life.wake)}` : mealSub(x)
  const early = now - (b.find((x) => x.id === 'wake')?.start ?? life.wake) < 120
  return (
    <div className="dy-day">
      <p className="dy-next"><b>{asleep ? 'Time to sleep' : next.name}</b><span>{asleep ? `up at ${say(life.wake)}` : next.start <= now ? 'now' : `in ${long(next.start - now)}`}</span></p>
      {movedTo && <p className="dy-note">{movedTo} Today is a rest day.</p>}
      {clash && !gymOf(plan) && <p className="dy-note">{clash}</p>}
      {/* The morning shows the whole day; after that, what's left comes first. */}
      {[early ? b : b.filter((x) => !over(x)), early ? [] : b.filter(over)].map((part, i) => part.length > 0 && <div key={i}>
      {i === 1 && <h3 className="sx-h dy-h">Earlier today</h3>}
      <ul className="dy-list">
        {part.map((x) => {
          const quiet = x.id === 'work' || x.id === 'leave', done = !quiet && (x.id === 'wake' ? slept : x.id === 'gym' ? !!x.done : over(x) && !x.missed)
          const open = x.id === 'gym' ? onTrain : isMeal(x) ? () => onAdd(x) : x.id === 'wake' ? onSlept : undefined
          return (
            <li key={x.id} className={`lf-row dy-row${done ? ' done' : ''}${quiet ? ' quiet' : ''}${x === on || x === doing ? ' now' : ''}`}>
              {x.id === 'wake'
                ? <button type="button" className="lf-check" aria-pressed={slept} aria-label="Slept enough" {...onListTap(onSlept)}>{slept && <Check size={16} />}</button>
                : <span className="lf-check" aria-hidden="true">{done && <Check size={16} />}</span>}
              <button type="button" className="lf-main" disabled={!open} {...(open ? onListTap(open) : {})}><strong>{x.name}</strong><span>{sub(x)}</span></button>
              <b className="lf-kg">{clock(x.start)[0]}<small>{clock(x.start)[1]}</small></b>
            </li>
          )
        })}
      </ul>
      </div>)}
    </div>
  )
}

/* ---------- my day changed ---------- */

/** What can still change today. */
function changes({ life, plan, kind, now, trained, change }: Ctx): [What, string, string][] {
  const work = plan.blocks.find((b) => b.id === 'work'), gym = trained ? undefined : gymOf(plan), rows: [What, string, string][] = []
  if (!change?.change.woke && now - life.wake >= 30 && now - life.wake < 360) rows.push(['woke', 'I woke up late', 'The morning moves, bedtime stays'])
  if (work && work.end > now) rows.push(['late', 'Work runs late', gym ? 'Train later, or on another day' : 'Dinner moves with it'])
  if (gym) rows.push(['cant', 'I can’t train today', 'The workout moves to another day'])
  if (openMeals(plan).length > 1) rows.push(['out', 'I’m eating out', 'Save calories for it'])
  if (work && work.start - life.commute > now) rows.push(['kind', kind === 'home' ? 'I’m going to the office' : 'I’m working from home', 'Today only'])
  return rows
}

function Ask({ pick, ...ctx }: Ctx & { pick: (w: What) => void }) {
  const { life, plan, now, liftShort } = ctx, [t, ap] = clock(now), rows = changes(ctx)
  usePlate({ key: 'ask', big: t, unit: ap, caption: 'RIGHT NOW', dial: { value: now, per: 1440, step: 5, every: 60, min: 0 }, day: ringOf(plan, life, liftShort) })
  return (
    <div className="sx-page">
      <h2 className="dy-q">What changed?</h2>
      {rows.map(([id, name, note]) => <button key={id} type="button" className="fa-line dy-go" {...onTapUp(() => { haptic(); pick(id) })}><span>{name}<small>{note}</small></span><Chev /></button>)}
      {!rows.length && <p className="dy-note">Nothing left to move today.</p>}
    </div>
  )
}

function Fix({ what, life, plan, kind, usual, now, lift, liftShort, moveTo, full, rest, trained, target, targets, real, change: was, use }: Ctx & { what: What }) {
  const work = plan.blocks.find((b) => b.id === 'work'), gym = trained ? undefined : gymOf(plan)
  const left = openMeals(plan), room = left.reduce((s, m) => s + m.kcal!, 0)
  // At least what the last meal has already, at most what leaves something for the others.
  const least = Math.max(100, Math.floor((left.at(-1)?.kcal ?? 0) / 50) * 50), top = Math.max(least, Math.floor((room - 150 * (left.length - 1)) / 50) * 50)
  const [v, setV] = useState(what === 'late' ? Math.min(plan.bed - 60, Math.max(work!.end + 120, Math.ceil((now + 15) / 15) * 15)) : what === 'woke' ? Math.floor(now / 15) * 15 : what === 'out' ? Math.min(top, Math.max(1000, least + 200)) : 0)
  const [choice, setChoice] = useState<'later' | 'move' | null>(null)
  const nextKind: Kind = what === 'kind' ? (kind === 'home' ? 'office' : 'home') : kind
  const change: Change = { ...was?.change, ...(nextKind !== kind ? { kind: nextKind } : {}), ...(what === 'late' ? { workEnd: v } : {}), ...(what === 'woke' ? { woke: v } : {}), ...(what === 'out' ? { saved: v } : {}) }
  // Up late: whatever was planned before now didn't happen. A workout that wasn't done can still be planned again.
  const before = what === 'woke' ? [] : plan.blocks.filter((b) => b.id !== 'gym' || trained), at = what === 'woke' ? Math.max(v, now) : now
  const make = (noGym: boolean) => {
    const none = noGym || rest, goal = noGym ? targets.rest : target
    return live(planDay(life, usual, none ? null : lift!.name, goal, change, { blocks: before, now: at }), { ...real, target: goal, saved: change.saved })
  }
  const later = make(false), move = make(true)
  const fits = !!gymOf(later) && later.side !== 'none', asks = !!gym && (what === 'late' || what === 'woke' || what === 'kind')
  const how = what === 'cant' ? 'move' : asks ? (fits ? choice ?? 'later' : 'move') : 'later'
  const next = how === 'move' ? move : later, newGym = gymOf(later)

  const day = { value: v, per: 1440, step: 15, every: 60, min: what === 'late' ? Math.ceil((now + 5) / 15) * 15 : life.wake + 15 }
  const kcal = { value: v, per: 1000, step: 50, every: 100, min: least }
  const turns = what === 'late' || what === 'woke', dial = what === 'out' ? kcal : turns ? day : { ...day, value: now }
  const max = what === 'out' ? top : what === 'late' ? plan.bed - 60 : Math.floor(now / 15) * 15
  const grab = useDial({ ...dial, max }, setV)
  const [t, ap] = clock(v)
  usePlate(what === 'out'
    ? { key: 'fix-out', big: k(v), caption: 'KCAL SAVED', marks: true, dial: kcal }
    : { key: `fix-${what}`, big: turns ? t : (what === 'cant' ? (moveTo ?? 'SKIP').slice(0, 3).toUpperCase() : nextKind.toUpperCase()), unit: turns ? ap : undefined, caption: what === 'late' ? 'WORK ENDS' : what === 'woke' ? 'WOKE UP' : what === 'cant' ? (moveTo ? 'NEW DAY' : 'ONE') : 'TODAY', marks: turns, dial, day: ringOf(next, life, liftShort, what === 'woke' ? v : undefined) },
  turns || what === 'out' ? { grab, label: what === 'out' ? 'calories' : 'time', step: (by) => setV(Math.min(max, Math.max(dial.min, v + by * dial.step))) } : {})

  const ASK: Record<What, string> = { late: 'When will you finish?', woke: 'When did you wake up?', cant: moveTo ? `${lift?.name} moves to ${moveTo}` : 'No free day left this week', out: 'How much do you want to save?', kind: nextKind === 'office' ? 'Going to the office today' : 'Working from home today' }
  const LABEL: Record<What, string> = { late: `Work ends at ${say(v)}`, woke: `Woke up at ${say(v)}`, cant: 'Rest today', out: `${k(v)} kcal saved for ${left.at(-1)?.name.toLowerCase() ?? 'dinner'}`, kind: nextKind === 'office' ? 'Office day' : 'Home day' }
  const ahead = (b: Block) => (b.id === 'gym' ? !!gym : isMeal(b) ? !b.done && !b.missed : what === 'woke' ? b.id !== 'wake' : b.start > now || b.id === 'work')
  const moved = [...plan.blocks.filter(ahead).flatMap((b) => {
    const n = next.blocks.find((x) => x.id === b.id)
    if (!n) return [{ b, was: say(b.start), is: b.id === 'gym' ? moveTo ?? 'Skipped' : 'Dropped' }]
    if (b.id === 'work') return n.end !== b.end ? [{ b: { ...b, name: 'Work ends' }, was: say(b.end), is: say(n.end) }] : n.start !== b.start ? [{ b, was: say(b.start), is: say(n.start) }] : []
    if (Math.abs(n.start - b.start) >= 5) return [{ b, was: say(b.start), is: say(n.start) }]
    return what === 'out' && b.kcal && n.kcal !== b.kcal ? [{ b, was: k(b.kcal), is: `${k(n.kcal!)} kcal` }] : []
  }), ...next.blocks.filter((n) => n.start > now && !plan.blocks.some((b) => b.id === n.id)).map((b) => ({ b, was: '', is: say(b.start) }))]
  const T = target.kcal, R = targets.rest.kcal
  return (
    <div className="sx-page">
      <h2 className="dy-q">{ASK[what]}</h2>
      {what === 'out' && <p className="dy-note">It goes to {left.at(-1)?.name.toLowerCase()}. Your other meals today get lighter, the day’s total stays the same.</p>}
      {what === 'cant' && <p className="dy-note">Today becomes a rest day: {k(R)} kcal, not {k(T)}.{full && ' Next, pick which workout to skip.'}</p>}
      {asks && <div role="radiogroup" aria-label="Your workout">
        <button type="button" role="radio" aria-checked={how === 'later'} disabled={!fits} className="fa-line sx-pick dy-pick" {...onTapUp(() => { if (fits) { haptic(); setChoice('later') } })}><i aria-hidden="true" /><span>{newGym && newGym.start < (gym?.start ?? 0) ? 'Train earlier' : newGym?.start === gym?.start ? 'Train as planned' : 'Train later'}<small>{fits ? `At ${say(newGym!.start)}, asleep by ${say(later.bed)}` : 'Doesn’t fit before bedtime'}</small></span></button>
        <button type="button" role="radio" aria-checked={how === 'move'} className="fa-line sx-pick dy-pick" {...onTapUp(() => { haptic(); setChoice('move') })}><i aria-hidden="true" /><span>{moveTo ? `Move it to ${moveTo}` : 'Rest today, pick one to skip'}<small>Rest day today: {k(R)} kcal, not {k(T)}</small></span></button>
      </div>}
      {moved.length > 0 && <h3 className="sx-h dy-h">{what === 'out' ? 'What changes' : 'What moves'}</h3>}
      {moved.map(({ b, was, is }) => <div key={b.id} className="fa-line dy-line"><span>{b.name}</span>{was && <s>{was}</s>}<b className="lf-kg">{is}</b></div>)}
      <Go onGo={() => use(change, before, at, how === 'move', LABEL[what])}>Use this plan</Go>
    </div>
  )
}
