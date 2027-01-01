import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { deleteWeight, dropOldReports, logWeight, patchReport } from '../db/repo'
import { undoable } from '../db/undo'
import type { ReportPhoto, WeeklyReport } from '../db/types'
import { addDays, formatDay, weekDays } from '../logic/dates'
import { CARDIO_DAYS, reportScores, type ReportDay, type ReportScores } from '../logic/report'
import { waterGoalMl } from '../logic/water'
import { SwitchLine } from '../ui/addParts'
import { thump } from '../ui/dialEngine'
import { useSettings, useWeek } from '../ui/hooks'
import { prepPhoto } from '../ui/photo'
import { haptic } from '../ui/haptic'
import { Check, GlyphMinus, GlyphPlus, GlyphX } from '../ui/icons'
import { keepReport } from '../ui/backupFolder'
import { exportReport, type ExportKind } from '../ui/reportExport'
import { NUM, SENTENCE } from '../ui/keys'
import { SetPlate, usePlate, type Grab } from '../ui/SetPlate'
import { Chev } from '../ui/setParts'
import { onListTap, onTapUp, useHold } from '../ui/tap'
import { Word } from './Settings'

interface Props {
  today: string
  onClose: () => void
}

const PHOTOS: { id: ReportPhoto; label: string }[] = [
  { id: 'front', label: 'Front' },
  { id: 'side', label: 'Side' },
  { id: 'back', label: 'Back' },
]
const SCORES: { id: keyof ReportScores; name: string }[] = [
  { id: 'diet', name: 'Diet' },
  { id: 'sleep', name: 'Sleep' },
  { id: 'water', name: 'Water' },
  { id: 'workout', name: 'Workout' },
  { id: 'cardio', name: 'Cardio' },
]
const short = (d: string) => formatDay(d, { day: 'numeric', month: 'short' })

/** The weekly check-in: the week's five scores on the plate's ring (tap one to see it and tick its days), then weight, photos,
 *  the diet followed and questions. Goes to the coach as an image or PDF (ui/reportExport.ts). */
export function Report({ today, onClose }: Props) {
  const settings = useSettings()
  const days = weekDays(today)
  const first = days[0], last = days[6]
  const week = useWeek(today, today)
  // null = no report yet this week, undefined = still loading.
  const stored = useLiveQuery(async () => (await db.reports.get(first)) ?? null, [first])
  const report: WeeklyReport = stored ?? { week: first, photos: {}, oldDiet: '', sleep: [], cardio: [], toilet: {}, questions: [], updatedAt: 0 }
  const loaded = stored !== undefined
  const extra = useLiveQuery(async () => {
    const [water, sessions, plan, weights, latest, before] = await Promise.all([
      db.water.where('date').between(first, last, true, true).toArray(),
      db.sessions.where('date').between(first, last, true, true).toArray(),
      db.plan.toArray(),
      db.weights.where('date').between(first, last, true, true).toArray(),
      db.weights.orderBy('date').last(),
      db.weights.where('date').below(first).last(),
    ])
    return { water, sessions, plan, weights, latestKg: latest?.kg, beforeKg: before?.kg }
  }, [first, last])

  // Only this week is kept: older reports go once a new week starts.
  useEffect(() => { void dropOldReports(first) }, [first])
  // A whole week is on this page, so its light is green on a rest day too.
  useLayoutEffect(() => {
    const root = document.documentElement, was = root.dataset.day
    root.dataset.day = 'training'
    return () => { root.dataset.day = was }
  }, [])

  const goal = waterGoalMl(settings, extra?.latestKg)
  const rdays: ReportDay[] = useMemo(() => {
    if (!week || !extra) return []
    return week.days.map((d) => {
      const s = extra.sessions.find((x) => x.date === d.date)
      const total = s ? extra.plan.find((p) => p.id === s.dayId)?.exerciseIds.length ?? 0 : 0
      return {
        date: d.date, training: d.type === 'training', eaten: d.eaten, target: d.target,
        waterMl: extra.water.find((w) => w.date === d.date)?.ml ?? 0,
        workout: s && total ? Math.min(1, s.done.length / total) : 0,
      }
    })
  }, [week, extra])
  const scores = reportScores(rdays, today, goal, report.sleep, report.cardio)
  const weightOf = (d: string) => extra?.weights.find((w) => w.date === d)?.kg

  const patch = (change: (r: WeeklyReport) => Partial<WeeklyReport>) => patchReport(first, change)
  const toggleDay = (key: 'sleep' | 'cardio', d: string) => {
    haptic()
    void patch((r) => ({ [key]: r[key].includes(d) ? r[key].filter((x) => x !== d) : [...r[key], d].sort() }))
  }

  const [busy, setBusy] = useState<ExportKind | null>(null)
  const [ready, setReady] = useState<{ kind: ExportKind; share: () => Promise<void> } | null>(null)
  const [error, setError] = useState('')
  const [kept, setKept] = useState('')
  // Long enough to still be there when the share sheet closes.
  useEffect(() => {
    if (!kept || busy) return
    const t = window.setTimeout(() => setKept(''), 5000)
    return () => window.clearTimeout(t)
  }, [kept, busy])
  const doExport = async (kind: ExportKind) => {
    setBusy(kind); setError(''); setKept(''); setReady(null)
    try {
      const { file, share } = await exportReport(kind, {
        name: settings.name || 'Mahmoud', first, last, photos: report.photos, oldDiet: report.oldDiet, includeDiet: !report.dietHidden, scores,
        weights: days.map((d, i) => ({ day: i + 1, date: d, kg: weightOf(d), toilet: !!report.toilet[d] })),
        questions: report.questions.map((q) => q.trim()).filter(Boolean),
      })
      // Not waited for: the share sheet has to open straight away.
      void keepReport(file).then(setKept)
      // iPhone only opens the share sheet straight from a tap; if making the file took too long, one more tap shares it.
      try { await share(); void patch(() => ({ exportedAt: Date.now() })) } catch (e) { if ((e as Error).name === 'NotAllowedError') setReady({ kind, share }); else throw e }
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setError('Could not make the file. Try again.')
    } finally { setBusy(null) }
  }

  if (!week || !extra || !loaded) return null
  const upTo = days.filter((d) => d <= today)
  const ticked = (list: string[]) => list.filter((d) => upTo.includes(d)).length
  const planned = rdays.filter((d) => d.training).length, finished = rdays.filter((d) => d.date <= today && d.workout === 1).length
  const about: Record<keyof ReportScores, { note: string; body: ReactNode }> = {
    diet: {
      note: 'This week’s food, against its target',
      body: scores.diet === null ? 'Log food to get a score.' : 'Comes from your food log. Friday is the cheat day, so it isn’t counted.',
    },
    sleep: {
      note: `${ticked(report.sleep)} of ${upTo.length} nights, 7 to 8 hours`,
      body: <Seven days={days} today={today} on={report.sleep} onToggle={(d) => toggleDay('sleep', d)} what="slept 7 to 8 hours" />,
    },
    water: {
      note: `Goal ${(goal / 1000).toLocaleString('en-US', { maximumFractionDigits: 1 })} L a day`,
      body: 'Comes from the water on Home. Every day is one seventh of the week.',
    },
    workout: {
      note: planned ? `${Math.min(finished, planned)} of ${planned} finished` : 'No training days this week',
      body: 'Comes from Train. Every workout is an equal part of the week, and half a workout counts as half.',
    },
    cardio: {
      note: `${ticked(report.cardio)} of ${CARDIO_DAYS}, stair master 10 min`,
      body: <Seven days={days} today={today} on={report.cardio} onToggle={(d) => toggleDay('cardio', d)} what="cardio done" />,
    },
  }

  const weighed = upTo.map(weightOf).filter((kg) => kg !== undefined)
  const missing = PHOTOS.filter((p) => !report.photos[p.id])
  const asked = report.questions.filter((q) => q.trim()).length
  return (
    <section className="td hm sx in rp">
      <header className="hm-head">
        <h1 className="visually-hidden">Weekly report</h1>
        <small className="hm-kick"><button type="button" className="sx-back" {...onTapUp(onClose)}><Arrow />My day</button></small>
        <div className="hm-line"><Word word="REPORT" outline={false} /><span className="hm-day">{short(first)} to {short(last)}</span></div>
      </header>
      <div className="sx-stage"><SetPlate open /></div>
      <Ring scores={scores} about={about} />

      <Fold title="Weight" note={`${weighed.length} of ${upTo.length} days${weighed.length > 1 ? `, ${weighed[0]} to ${weighed.at(-1)} kg` : weighed.length ? `, ${weighed[0]} kg` : ''}`}>
        {upTo.map((d, i) => (
          <WeightRow key={d} date={d} kg={weightOf(d)} toilet={!!report.toilet[d]}
            start={upTo.slice(0, i).map(weightOf).filter((kg) => kg !== undefined).at(-1) ?? extra.beforeKg ?? extra.latestKg ?? settings.referenceWeightKg}
            onKg={(kg) => {
              const label = `Weigh-in ${formatDay(d)}`
              if (kg === null) haptic('warn')
              if (kg === null) return undoable(`${label} removed`, () => deleteWeight(d))
              return undoable(`${label}: ${kg} kg`, () => logWeight(d, kg))
            }}
            onToilet={() => { haptic(); void patch((r) => ({ toilet: { ...r.toilet, [d]: !r.toilet[d] } })) }} />
        ))}
      </Fold>

      <Fold title="Photos" note={!missing.length ? 'All 3 are in' : missing.length === 3 ? 'Front, side and back' : `${3 - missing.length} of 3, ${missing.map((p) => p.label.toLowerCase()).join(' and ')} missing`}>
        <div className="rp-photos">
          {PHOTOS.map((p) => <PhotoSlot key={p.id} label={p.label} src={report.photos[p.id]}
            onPick={(src) => patch((r) => ({ photos: { ...r.photos, [p.id]: src } }))}
            onRemove={() => { haptic('warn'); return undoable(`${p.label} photo removed`, () => patch((r) => { const photos = { ...r.photos }; delete photos[p.id]; return { photos } })) }} />)}
        </div>
      </Fold>

      <Fold title="Old diet" note={report.dietHidden ? 'Left out of the report' : report.oldDiet.trim() ? 'Included in the report' : 'Not filled in'}>
        <DietBox key={`diet-${first}`} value={report.oldDiet} onSave={(oldDiet) => patch(() => ({ oldDiet }))} />
        <SwitchLine label="Include in the report" note={report.dietHidden ? 'Left out, so the picture stays short' : 'Shown small, in two columns when it’s long'}
          on={!report.dietHidden} onChange={(on) => { void patch(() => ({ dietHidden: !on })) }} />
      </Fold>

      <Fold title="Questions" note={asked ? `${asked} for your coach` : 'None yet'}>
        <Questions key={`q-${first}`} list={report.questions} onSave={(questions) => patch(() => ({ questions }))} />
      </Fold>

      <p className="sx-note line rp-end">Send it on Thursday morning. A new report starts on Saturday {short(addDays(last, 1))}, and this one goes.</p>

      {createPortal(
        <div className="lf-dock sx-dock rp-dock">
          {error ? <p role="alert">{error}</p> : kept && <p role="status">{kept}</p>}
          {ready
            ? <button type="button" className="lf-log" onClick={() => { const r = ready; setReady(null); void r.share().then(() => patch(() => ({ exportedAt: Date.now() }))).catch(() => {}) }}><b>Share {ready.kind === 'pdf' ? 'PDF' : 'image'}</b></button>
            : <>
              <button type="button" className="lf-log" disabled={!!busy} onClick={() => void doExport('image')}><b>{busy === 'image' ? 'Making…' : 'Send image'}</b></button>
              <button type="button" className="sx-soft" disabled={!!busy} onClick={() => void doExport('pdf')}>{busy === 'pdf' ? 'Making…' : 'Send PDF'}</button>
            </>}
        </div>, document.body)}
    </section>
  )
}

const Arrow = () => <svg width="9" height="14" viewBox="0 0 8 13" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6.5 1.5l-5 5 5 5" /></svg>

/** The five scores on the plate. The one you tap comes to the middle, with what it's made of under the plate. */
function Ring({ scores, about }: { scores: ReportScores; about: Record<keyof ReportScores, { note: string; body: ReactNode }> }) {
  const [at, setAt] = useState(0)
  const { id, name } = SCORES[at], value = scores[id], { note, body } = about[id]
  const pick = (i: number) => { if (i !== at) { haptic(); thump(1); setAt(i) } }
  // The steel in the middle is not a score.
  const grab = (g: Grab) => { if (g.phase === 'tap' && g.r > 0.25) pick(Math.floor(g.a * SCORES.length) % SCORES.length) }
  usePlate({
    key: 'report', big: value === null ? '–' : String(value), unit: value === null ? undefined : '%', caption: name.toUpperCase(),
    scores: SCORES.map((s, i) => ({ name: s.name.toUpperCase(), value: String(scores[s.id] ?? '–'), share: (scores[s.id] ?? 0) / 100, on: i === at })),
  }, { grab })
  return (
    <>
      <div className="visually-hidden" role="radiogroup" aria-label="Scores">
        {SCORES.map((s, i) => <button key={s.id} type="button" role="radio" aria-checked={i === at} onClick={() => pick(i)}>{s.name}: {scores[s.id] === null ? 'no score yet' : `${scores[s.id]}%`}</button>)}
      </div>
      <div key={id} className="rp-now">
        <h2 className="dy-next"><b>{name}</b><span>{note}</span></h2>
        {typeof body === 'string' ? <p className="dy-note">{body}</p> : body}
      </div>
    </>
  )
}

/** Seven circles, one a day. */
function Seven({ days, today, on, onToggle, what }: { days: string[]; today: string; on: string[]; onToggle: (d: string) => void; what: string }) {
  return (
    <div className="rp-seven">
      {days.map((d) => {
        const yes = on.includes(d)
        return (
          <button key={d} type="button" className={d === today ? 'now' : ''} disabled={d > today} aria-pressed={yes} {...onListTap(() => { if (d <= today) onToggle(d) })}
            aria-label={`${formatDay(d, { weekday: 'long', day: 'numeric', month: 'short' })}, ${what}: ${yes ? 'yes' : 'no'}`}>
            <i className={yes ? 'on' : ''}>{yes && <Check size={16} />}</i>{formatDay(d, { weekday: 'short' })}
          </button>
        )
      })}
    </div>
  )
}

/** A line that opens under itself. */
function Fold({ title, note, children }: { title: string; note: string; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" className="fa-line" aria-expanded={open} {...onListTap(() => { haptic(); setOpen((o) => !o) })}>
        <span>{title}<small>{note}</small></span><span className={`rp-chev${open ? ' open' : ''}`}><Chev /></span>
      </button>
      {open && <div className="rp-in">{children}</div>}
    </>
  )
}

function PhotoSlot({ label, src, onPick, onRemove }: { label: string; src?: string; onPick: (src: string) => void; onRemove: () => void }) {
  const input = useRef<HTMLInputElement>(null)
  const [loading, setLoading] = useState(false)
  const pick = async (file?: File) => {
    if (!file) return
    setLoading(true)
    try { onPick(await prepPhoto(file)) } finally { setLoading(false); if (input.current) input.current.value = '' }
  }
  return (
    <div className={`rp-photo${loading ? ' loading' : ''}`}>
      <button type="button" className="rp-photo-btn" onClick={() => input.current?.click()} aria-label={src ? `Change ${label.toLowerCase()} photo` : `Add ${label.toLowerCase()} photo`}>
        {src ? <img key={src} src={src} alt="" /> : <GlyphPlus size={22} />}
        <small>{label}</small>
      </button>
      {src && <button type="button" className="rp-photo-x" onClick={onRemove} aria-label={`Remove ${label.toLowerCase()} photo`}><i><GlyphX size={12} /></i></button>}
      <input ref={input} type="file" accept="image/*" hidden onChange={(e) => void pick(e.target.files?.[0])} />
    </div>
  )
}

/** A text box that grows with its text and saves a moment after typing stops (and when you leave it). */
function AutoText({ value, onSave, className, placeholder, label, onEnter, autoFocus, onFocus }: {
  value: string; onSave: (v: string) => void; className?: string; placeholder?: string; label?: string; onEnter?: () => void; autoFocus?: boolean; onFocus?: () => void
}) {
  const [text, setText] = useState(value)
  const ref = useRef<HTMLTextAreaElement>(null)
  const timer = useRef(0)
  const saved = useRef(value)
  const save = (v: string) => { window.clearTimeout(timer.current); if (v !== saved.current) { saved.current = v; onSave(v) } }
  useEffect(() => { const el = ref.current; if (el) { el.style.height = 'auto'; el.style.height = `${el.scrollHeight}px` } }, [text])
  // Its part can be closed in the middle of typing: what is written is saved then too.
  const leave = useRef(() => {})
  useEffect(() => { leave.current = () => save(text) })
  useEffect(() => () => leave.current(), [])
  return (
    <textarea {...SENTENCE} ref={ref} className={className} rows={1} value={text} placeholder={placeholder} aria-label={label ?? placeholder} autoFocus={autoFocus}
      onChange={(e) => { const v = e.target.value; setText(v); window.clearTimeout(timer.current); timer.current = window.setTimeout(() => save(v), 500) }}
      onFocus={onFocus}
      onBlur={() => save(text)}
      onKeyDown={(e) => { if (onEnter && e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); save(text); onEnter() } }} />
  )
}

/** The pasted diet: a long one folds to a few lines with "Show all", so the page doesn't turn into a wall of text. */
function DietBox({ value, onSave }: { value: string; onSave: (v: string) => void }) {
  const [open, setOpen] = useState(false)
  const lines = value.split('\n').length
  const long = lines > 8 || value.length > 420
  return (
    <div className={`rp-dietbox${long && !open ? ' folded' : ''}`}>
      <AutoText className="rp-diet" value={value} placeholder="Paste the diet you followed this week" onSave={onSave} onFocus={() => setOpen(true)} />
      {long && <button type="button" className="sx-link" onClick={() => setOpen((o) => !o)}>{open ? 'Show less' : `Show all ${lines} lines`}</button>}
    </div>
  )
}

/** A day's weigh-in: type it, or − and + by 0.1 kg. On an empty day the first tap puts in the weight before it. */
function WeightRow({ date, kg, start, toilet, onKg, onToilet }: {
  date: string; kg?: number; start: number; toilet: boolean; onKg: (kg: number | null) => unknown; onToilet: () => void
}) {
  const say = (v?: number) => (v === undefined ? '' : v.toFixed(1))
  const [text, setText] = useState(say(kg))
  const [was, setWas] = useState(kg)
  if (was !== kg) { setWas(kg); setText(say(kg)) }
  const fine = (v: number) => v > 20 && v < 300
  const typed = Math.round(Number(text.trim().replace(',', '.')) * 10) / 10
  const commit = () => {
    if (text === say(kg)) return
    if (!text.trim()) onKg(null)
    else if (fine(typed) && typed !== kg) onKg(typed)
    else setText(say(kg))
  }
  // Steps are saved once the finger rests, so holding + is one change (and one Undo), not fifty.
  const due = useRef<{ timer: number; v: number } | null>(null), save = useRef<(v: number) => void>(() => {})
  useEffect(() => { save.current = (v) => { if (v !== kg) onKg(v) } })
  const flush = () => { const d = due.current; if (!d) return; window.clearTimeout(d.timer); due.current = null; save.current(d.v) }
  useEffect(() => () => flush(), [])
  const hold = useHold((by) => {
    const from = due.current?.v ?? (fine(typed) ? typed : kg), v = from === undefined ? start : Math.round((from + by * 0.1) * 10) / 10
    if (!fine(v)) return
    haptic('tick')
    window.clearTimeout(due.current?.timer)
    setText(say(v))
    due.current = { v, timer: window.setTimeout(flush, 600) }
  })
  const day = formatDay(date, { weekday: 'long' })
  return (
    <div className="fa-line rp-day">
      <button type="button" className="rp-wc" aria-pressed={toilet} aria-label={`${day}: ${toilet ? 'after' : 'not after'} the toilet. Tap to switch`} {...onListTap(onToilet)}>
        <i className={toilet ? 'on' : ''}>{toilet && <Check size={16} />}</i>
        <span>{day}<small>{toilet ? 'After the toilet' : kg === undefined ? 'Not weighed' : 'Before the toilet'}</small></span>
      </button>
      <span className="fa-step">
        <button type="button" aria-label={`${day}, 0.1 kg less`} {...hold(-1)}><GlyphMinus /></button>
        <input {...NUM} className="rp-kg" placeholder="–" value={text} aria-label={`${day}, weight in kg`}
          onFocus={flush} onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }} />
        <button type="button" aria-label={`${day}, 0.1 kg more`} {...hold(1)}><GlyphPlus /></button>
      </span>
    </div>
  )
}

function Questions({ list, onSave }: { list: string[]; onSave: (q: string[]) => void }) {
  // Always at least one empty line to type into; ids keep each box stable while others are added or removed.
  const [items, setItems] = useState(() => (list.length ? list : ['']).map((text, i) => ({ id: i, text })))
  const [focus, setFocus] = useState<number | null>(null)
  const next = useRef(items.length)
  const latest = useRef(items)
  const store = (change: (xs: typeof items) => typeof items) => {
    const xs = change(latest.current)
    latest.current = xs
    setItems(xs)
    onSave(xs.map((x) => x.text))
  }
  const add = () => { const id = next.current++; latest.current = [...latest.current, { id, text: '' }]; setItems(latest.current); setFocus(id) }
  return (
    <>
      <ol className="rp-qs">
        {items.map((q, i) => (
          <li key={q.id} className="rp-q">
            <i aria-hidden="true">{i + 1}</i>
            <AutoText value={q.text} placeholder={i === 0 ? 'Ask your coach anything' : 'Another question'} label={`Question ${i + 1}`} autoFocus={focus === q.id}
              onSave={(text) => store((xs) => xs.map((x) => (x.id === q.id ? { ...x, text } : x)))} onEnter={add} />
            {items.length > 1 && (
              <button type="button" className="rp-q-x" onClick={() => store((xs) => xs.filter((x) => x.id !== q.id))} aria-label={`Remove question ${i + 1}`}><GlyphX size={11} /></button>
            )}
          </li>
        ))}
      </ol>
      <button type="button" className="sx-link" onClick={add}>Add a question</button>
    </>
  )
}
