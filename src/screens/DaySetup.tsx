import { useState, type ReactNode } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { getSettings, saveLife } from '../db/repo'
import { undoable } from '../db/undo'
import { WEEKDAYS } from '../logic/schedule'
import { clock, long, planDay, say, START, type Kind, type Life, type Plan } from '../logic/day'
import { thump, type Look } from '../ui/dialEngine'
import { useDial, usePlate } from '../ui/SetPlate'
import { Chev, Go, Sides } from '../ui/setParts'
import { haptic } from '../ui/haptic'
import { onTapUp } from '../ui/tap'

/* Your answers: asked once, the first time, and changed later in Settings > My day. The plate is the tool for each one. */

/** Undefined while it loads, null before the questions are answered. */
export const useLife = () => useLiveQuery(async () => (await getSettings()).life ?? null, [])

export type LifeStep = 'week' | 'work' | 'sleep' | 'gym' | 'meals'
export const LIFE: Record<LifeStep, { word: string; ask: string; title: string }> = {
  week: { word: 'Week', title: 'Work days', ask: 'Which days do you work?' },
  work: { word: 'Work', title: 'Work hours', ask: 'When do you work?' },
  sleep: { word: 'Sleep', title: 'Sleep', ask: 'When do you wake up?' },
  gym: { word: 'Gym', title: 'Gym', ask: 'When do you like to train?' },
  meals: { word: 'Meals', title: 'Meals', ask: 'How many times a day do you eat?' },
}
export const stepsFor = (l: Life): LifeStep[] => (l.week.every((k) => k === 'off') ? ['week', 'sleep', 'gym', 'meals'] : ['week', 'work', 'sleep', 'gym', 'meals'])
export const KIND: Record<Kind, string> = { office: 'Office', home: 'Home', off: 'Off' }
const GYM = { before: 'Before work', after: 'After work', either: 'Either' } as const
const MEALS: Record<number, string[]> = { 2: ['BREAKFAST', 'DINNER'], 3: ['BREAKFAST', 'LUNCH', 'DINNER'], 4: ['BREAKFAST', 'LUNCH', 'SNACK', 'DINNER'], 5: ['BREAKFAST', 'SNACK', 'LUNCH', 'SNACK', 'DINNER'] }

type Edit = { life: Life; set: (l: Life) => void }

/* ---------- which days: the week round the ring ---------- */
const SETS: [string, Kind[]][] = [
  ['Sun to Thu', ['off', 'office', 'office', 'office', 'office', 'office', 'off']],
  ['Mon to Fri', ['off', 'off', 'office', 'office', 'office', 'office', 'office']],
  ['All from home', ['off', 'home', 'home', 'home', 'home', 'home', 'off']],
  ['I don’t work', ['off', 'off', 'off', 'off', 'off', 'off', 'off']],
]
function WeekStep({ life: l, set }: Edit) {
  const next: Record<Kind, Kind> = { off: 'office', office: 'home', home: 'off' }
  const turn = (i: number) => { haptic(); thump(0.8); set({ ...l, week: l.week.map((k, j) => (j === i ? next[k] : k)) }) }
  const n = l.week.filter((k) => k !== 'off').length
  usePlate({
    key: 'life-week', big: String(n), caption: n === 1 ? 'WORK DAY' : 'WORK DAYS',
    pieces: WEEKDAYS.map((d, i) => ({ label: d.toUpperCase(), sub: l.week[i] === 'off' ? '' : KIND[l.week[i]].toUpperCase(), on: l.week[i] === 'office' ? 1 : l.week[i] === 'home' ? 0.5 : 0 })),
  }, { grab: (g) => { if (g.phase === 'tap' && g.r > 0.6) turn(Math.floor(g.a * 7) % 7) } })
  return (
    <>
      <p className="dy-note">Tap a day: office, home or off.</p>
      <div className="lf-pick dy-sets">{SETS.map(([name, w]) => <button key={name} type="button" aria-pressed={w.every((k, i) => k === l.week[i])} {...onTapUp(() => { haptic(); thump(1.2); set({ ...l, week: w }) })}>{name}</button>)}</div>
    </>
  )
}

/* ---------- times and lengths: tap a line, turn the ring ---------- */
interface Field { id: string; label: string; value: number; what: 'time' | 'min' | 'hours'; caption: string; max?: number; min?: number; set: (v: number) => void }
const DIAL = { time: { per: 720, step: 15, every: 60, min: 0, max: 1425, time: true }, min: { per: 120, step: 5, every: 15, min: 0, max: 120 }, hours: { per: 720, step: 15, every: 60, min: 300, max: 600, clock: true } }
const shown = (f: Field) => (f.what === 'time' ? say(f.value) : long(f.value))
function Fields({ fields, children }: { fields: Field[]; children?: ReactNode }) {
  const [at, setAt] = useState(fields[0].id)
  const f = fields.find((x) => x.id === at) ?? fields[0]
  const d = { ...DIAL[f.what], ...(f.max ? { max: f.max, per: Math.max(DIAL[f.what].per, f.max) } : {}), ...(f.min !== undefined ? { min: f.min } : {}) }
  const dial = { ...d, value: f.value }
  const grab = useDial(dial, f.set)
  const [t, ap] = clock(f.value)
  const look: Look = f.what === 'time'
    ? { key: `life-${f.id}`, big: t, unit: ap, caption: f.caption, marks: true, dial }
    : { key: `life-${f.id}`, big: f.what === 'hours' ? t.replace(/^12:/, '0:') : String(f.value), unit: f.what === 'hours' ? 'H' : 'MIN', caption: f.caption, marks: true, dial }
  usePlate(look, { grab, label: f.label, step: (by) => f.set(Math.min(d.max, Math.max(d.min, f.value + by * d.step))) })
  return (
    <>
      {children}
      {fields.map((x) => (
        <button key={x.id} type="button" className={`fa-line dy-field${x === f ? ' on' : ''}`} aria-pressed={x === f} {...onTapUp(() => { if (x !== f) { haptic(); setAt(x.id) } })}>
          <span>{x.label}</span><b className="lf-kg">{shown(x)}</b>
        </button>
      ))}
    </>
  )
}

export function StepBody({ step, life: l, set }: Edit & { step: LifeStep }) {
  if (step === 'week') return <WeekStep life={l} set={set} />
  if (step === 'work') {
    const office = l.week.includes('office'), home = l.week.includes('home'), both = office && home
    const side = (k: 'office' | 'home', name: string): Field[] => [
      { id: `${k}-from`, label: `${name} starts`, value: l[k].from, what: 'time', caption: 'STARTS', set: (v) => set({ ...l, [k]: { ...l[k], from: v } }) },
      { id: `${k}-to`, label: `${name} ends`, value: l[k].to, what: 'time', caption: 'ENDS', set: (v) => set({ ...l, [k]: { ...l[k], to: v } }) },
    ]
    return <Fields key={`${office}${home}`} fields={[
      ...(office ? side('office', both ? 'Office day' : 'Work') : []),
      ...(office ? [{ id: 'commute', label: 'Trip to work, one way', value: l.commute, what: 'min', caption: 'ONE WAY', set: (v: number) => set({ ...l, commute: v }) } as Field] : []),
      ...(home ? side('home', both ? 'Home day' : 'Work') : []),
    ]} />
  }
  if (step === 'sleep') return (
    <>
      <Fields fields={[
        { id: 'wake', label: 'Wake up', value: l.wake, what: 'time', caption: 'WAKE UP', set: (v) => set({ ...l, wake: v }) },
        { id: 'sleep', label: 'Sleep a night', value: l.sleep, what: 'hours', caption: 'OF SLEEP', set: (v) => set({ ...l, sleep: v }) },
      ]} />
      <p className="sx-note line">In bed by {say(l.wake - l.sleep)}.</p>
    </>
  )
  if (step === 'gym') return (
    <Fields fields={[
      { id: 'len', label: 'Time at the gym', value: l.gymLen, what: 'min', caption: 'AT THE GYM', min: 20, max: 180, set: (v) => set({ ...l, gymLen: v }) },
      { id: 'trip', label: 'Trip to the gym, one way', value: l.gymTrip, what: 'min', caption: 'ONE WAY', max: 60, set: (v) => set({ ...l, gymTrip: v }) },
    ]}>
      <div className="lf-pick dy-sets">{(Object.keys(GYM) as Life['gym'][]).map((g) => <button key={g} type="button" aria-pressed={l.gym === g} {...onTapUp(() => { haptic(); set({ ...l, gym: g }) })}>{GYM[g]}</button>)}</div>
    </Fields>
  )
  return <MealsStep life={l} set={set} />
}
function MealsStep({ life: l, set }: Edit) {
  usePlate({ key: 'life-meals', big: String(l.meals), caption: 'MEALS', marks: true, pieces: MEALS[l.meals].map((m) => ({ label: m, on: 1 })) },
    { label: 'meals', step: (by) => { const n = Math.min(5, Math.max(2, l.meals + by)); if (n !== l.meals) set({ ...l, meals: n }) } })
  return <p className="dy-note">Snacks count. Your calories are shared between them, and the meal after the gym gets a bit more.</p>
}

/* ---------- the day on the ring ---------- */
export function ringOf(p: Plan, l: Life, short: string, woke?: number): NonNullable<Look['day']> {
  return {
    arcs: p.blocks.flatMap((b) => (b.id === 'gym' ? [{ from: b.start, to: b.end, tone: 1, name: short }] : b.id === 'work' ? [{ from: b.start, to: b.end, tone: 0.42, name: 'WORK' }] : b.id === 'leave' ? [{ from: b.start, to: b.end, tone: 0.18 }] : b.id === 'sleep' ? [{ from: b.start, to: (woke ?? l.wake) + 1440, tone: 0.045, name: 'SLEEP' }] : [])),
    dots: p.blocks.filter((b) => b.id.startsWith('meal')).map((b) => ({ at: b.start + 15, full: !!b.done })),
  }
}

/** What to say when the gym can't be where you asked. */
export function clashText(p: Plan, kind: Kind, l: Life) {
  if (!p.clash) return null
  const day = kind === 'home' ? 'home days' : kind === 'office' ? 'office days' : 'days off', gym = p.blocks.find((b) => b.id === 'gym')
  const early = p.earlyWake !== undefined && l.gym === 'before' ? ` To train before work you’d wake up at ${say(p.earlyWake)}.` : ''
  if (p.clash === 'moved' && gym) return `On ${day} the gym doesn’t fit ${l.gym} work, so it’s at ${say(gym.start)}.${early}`
  return `The gym doesn’t fit on ${day}. Those workouts go to your other days.${early}`
}

/* ---------- the last page: your days ---------- */
export function Result({ life: l }: { life: Life }) {
  const kinds = (['office', 'home', 'off'] as Kind[]).filter((k) => l.week.includes(k))
  const [kind, setKind] = useState<Kind>(kinds[0])
  const p = planDay(l, kind, 'Workout', { kcal: 2400, protein: 150 })
  const gym = p.blocks.find((b) => b.id === 'gym'), clash = clashText(p, kind, l)
  const [t, ap] = clock(gym?.start ?? p.bed)
  usePlate({ key: `life-ready-${kind}`, big: t, unit: ap, caption: gym ? 'GYM' : 'SLEEP', dial: { value: gym?.start ?? p.bed, per: 1440, step: 5, every: 60, min: 0 }, day: ringOf(p, l, 'GYM') })
  return (
    <>
      {kinds.length > 1 && <Sides sides={kinds.map((k) => ({ id: k, label: k === 'off' ? 'Day off' : `${KIND[k]} day` }))} value={kind} onChange={setKind} />}
      {clash && <p className="dy-note dy-clash">{clash}</p>}
      {p.blocks.map((b) => <div key={b.id} className="fa-line dy-line"><span>{b.name}</span><b className="lf-kg">{say(b.start)}</b></div>)}
    </>
  )
}

/* ---------- Settings > My day ---------- */
export function LifePages({ step, open, back }: { step?: LifeStep; open: (s: LifeStep) => void; back: () => void }) {
  const life = useLife()
  if (life === undefined) return null
  const l = life ?? START
  return step ? <LifeEdit key={step} step={step} life={l} back={back} /> : <LifeList life={l} open={open} />
}
function LifeList({ life: l, open }: { life: Life; open: (s: LifeStep) => void }) {
  const kind = l.week.find((k) => k !== 'off') ?? 'off', p = planDay(l, kind, 'Workout', { kcal: 2400, protein: 150 })
  const [t, ap] = clock(l.wake)
  usePlate({ key: 'life', big: t, unit: ap, caption: 'WAKE UP', dial: { value: l.wake, per: 1440, step: 5, every: 60, min: 0 }, day: ringOf(p, l, 'GYM') })
  const n = (k: Kind) => l.week.filter((x) => x === k).length
  const hours = (h: { from: number; to: number }) => `${say(h.from).replace(':00', '')} to ${say(h.to).replace(':00', '')}`
  const value: Record<LifeStep, string> = {
    week: [n('office') && `${n('office')} office`, n('home') && `${n('home')} home`].filter(Boolean).join(', ') || 'None',
    work: hours(n('office') ? l.office : l.home), sleep: `Up at ${say(l.wake)}`, gym: GYM[l.gym], meals: `${l.meals} a day`,
  }
  return <div className="sx-page">{stepsFor(l).map((s) => <button key={s} type="button" className="fa-line dy-go" {...onTapUp(() => open(s))}><span>{LIFE[s].title}</span><em>{value[s]}</em><Chev /></button>)}</div>
}
function LifeEdit({ step, life: l, back }: { step: LifeStep; life: Life; back: () => void }) {
  const [draft, setDraft] = useState(l)
  return (
    <div className="sx-page">
      <h2 className="dy-q">{LIFE[step].ask}</h2>
      <StepBody step={step} life={draft} set={setDraft} />
      <Go show={JSON.stringify(draft) !== JSON.stringify(l)} onGo={() => { haptic('set'); thump(2.4, true); void undoable(`${LIFE[step].title} saved`, () => saveLife(draft)); back() }}>Save</Go>
    </div>
  )
}
