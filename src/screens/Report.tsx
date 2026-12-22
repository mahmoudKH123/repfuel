import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { deleteWeight, dropOldReports, logWeight, patchReport } from '../db/repo'
import { undoable } from '../db/undo'
import type { ReportPhoto, WeeklyReport } from '../db/types'
import { addDays, formatDay, weekDays } from '../logic/dates'
import { CARDIO_DAYS, reportScores, type ReportDay, type ReportScores } from '../logic/report'
import { waterGoalMl } from '../logic/water'
import { useSettings, useWeek } from '../ui/hooks'
import { useCountUp } from '../ui/motion'
import { prepPhoto } from '../ui/photo'
import { haptic } from '../ui/haptic'
import { GlyphPlus, GlyphX } from '../ui/icons'
import { ToiletIcon } from '../ui/ToiletIcon'
import { exportReport, type ExportKind } from '../ui/reportExport'
import { NUM, SENTENCE } from '../ui/keys'

interface Props {
  today: string
  onClose: () => void
}

const PHOTOS: { id: ReportPhoto; label: string }[] = [
  { id: 'front', label: 'Front' },
  { id: 'side', label: 'Side' },
  { id: 'back', label: 'Back' },
]

/** The weekly check-in: photos, the diet followed, the week's scores, daily weigh-ins, questions. Exports as an image or PDF. */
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
    const [water, sessions, plan, weights, latest] = await Promise.all([
      db.water.where('date').between(first, last, true, true).toArray(),
      db.sessions.where('date').between(first, last, true, true).toArray(),
      db.plan.toArray(),
      db.weights.where('date').between(first, last, true, true).toArray(),
      db.weights.orderBy('date').last(),
    ])
    return { water, sessions, plan, weights, latestKg: latest?.kg }
  }, [first, last])

  // Only this week is kept: older reports go once a new week starts.
  useEffect(() => { void dropOldReports(first) }, [first])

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
  const sofar = days.filter((d) => d <= today).length
  const dayNo = days.indexOf(today) + 1
  const weightOf = (d: string) => extra?.weights.find((w) => w.date === d)?.kg

  const patch = (change: (r: WeeklyReport) => Partial<WeeklyReport>) => patchReport(first, change)
  const toggleDay = (key: 'sleep' | 'cardio', d: string) => {
    haptic()
    void patch((r) => ({ [key]: r[key].includes(d) ? r[key].filter((x) => x !== d) : [...r[key], d].sort() }))
  }

  const [busy, setBusy] = useState<ExportKind | null>(null)
  const [ready, setReady] = useState<{ kind: ExportKind; share: () => Promise<void> } | null>(null)
  const [error, setError] = useState('')
  const doExport = async (kind: ExportKind) => {
    setBusy(kind); setError(''); setReady(null)
    try {
      const share = await exportReport(kind, {
        name: settings.name || 'Mahmoud', first, last, photos: report.photos, oldDiet: report.oldDiet, includeDiet: !report.dietHidden, scores,
        weights: days.map((d, i) => ({ day: i + 1, date: d, kg: weightOf(d), toilet: !!report.toilet[d] })),
        questions: report.questions.map((q) => q.trim()).filter(Boolean),
      })
      // iPhone only opens the share sheet straight from a tap; if making the file took too long, one more tap shares it.
      try { await share(); void patch(() => ({ exportedAt: Date.now() })) } catch (e) { if ((e as Error).name === 'NotAllowedError') setReady({ kind, share }); else throw e }
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setError('Could not make the file. Try again.')
    } finally { setBusy(null) }
  }

  if (!week || !extra || !loaded) return null
  const word = 'REPORT'
  const range = `${formatDay(first, { day: 'numeric', month: 'short' })} – ${formatDay(last, { day: 'numeric', month: 'short' })}`
  const photosIn = PHOTOS.filter((p) => report.photos[p.id]).length

  return (
    <section className="td wk rp">
      <div className="td-hero">
        <div className="td-tag wk-head">
          <h1 className="visually-hidden">Weekly report</h1>
          <small className="wk-kick"><span>{range} · Day {dayNo} of 7</span></small>
          <b aria-hidden="true">{[...word].map((ch, i) => <span key={i} style={{ '--i': i } as CSSProperties}>{ch}</span>)}</b>
          <div className="wk-nav">
            <button onClick={onClose} aria-label="Back to Week">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
            </button>
          </div>
        </div>
      </div>
      <p className="td-weektext rp-lede">Fill it in through the week. On Thursday morning, export it and send it.</p>

      <Section n={1} title="Photos" aside={`${photosIn} of 3`}>
        <div className="rp-photos">
          {PHOTOS.map((p, i) => <PhotoSlot key={p.id} index={i} label={p.label} src={report.photos[p.id]}
            onPick={(src) => patch((r) => ({ photos: { ...r.photos, [p.id]: src } }))}
            onRemove={() => undoable(`${p.label} photo removed`, () => patch((r) => { const photos = { ...r.photos }; delete photos[p.id]; return { photos } }))} />)}
        </div>
      </Section>

      <Section n={2} title="Old diet">
        <DietBox key={`diet-${first}`} value={report.oldDiet} onSave={(oldDiet) => patch(() => ({ oldDiet }))} />
        <label className="rp-include">
          <span>Include in export<small>{report.dietHidden ? 'Left out: the picture stays short' : 'Shown small, in two columns'}</small></span>
          <input type="checkbox" {...{ switch: '' }} checked={!report.dietHidden} onChange={(e) => { haptic(); const on = e.target.checked; void patch(() => ({ dietHidden: !on })) }} />
        </label>
      </Section>

      <Section n={3} title="Scores" aside="0 – 100%">
        <ul className="rp-scores">
          <Score n={0} c="var(--kcal)" label="Diet" value={scores.diet}
            detail={scores.diet === null ? 'Log food to get a score' : 'This week\'s food against the week\'s target · Fri is cheat day, not counted'} />
          <Score n={1} c="var(--ai)" label="Sleep" value={scores.sleep} detail={`7–8 hours · ${report.sleep.filter((d) => d <= today && days.includes(d)).length} of ${sofar} nights`}>
            <DayChips days={days} today={today} on={report.sleep} onToggle={(d) => toggleDay('sleep', d)} what="slept 7 to 8 hours" />
          </Score>
          <Score n={2} c="var(--water)" label="Water" value={scores.water} detail={`Toward the whole week · goal ${(goal / 1000).toLocaleString('en-US', { maximumFractionDigits: 1 })} L a day`} />
          <Score n={3} c="var(--fb-done)" label="Workout" value={scores.workout}
            detail={scores.workout === null ? 'From Train, once a training day is done' : `From Train · toward this week's ${rdays.filter((d) => d.training).length} training days`} />
          <Score n={4} c="var(--fat)" label="Cardio" value={scores.cardio}
            detail={`Stair master 10 min, level 8 · ${report.cardio.filter((d) => d <= today && days.includes(d)).length} of ${CARDIO_DAYS}`}>
            <DayChips days={days} today={today} on={report.cardio} onToggle={(d) => toggleDay('cardio', d)} what="cardio done" />
          </Score>
        </ul>
      </Section>

      <Section n={4} title="Scale weight" aside="kg">
        <ul className="rp-weights">
          {days.map((d, i) => (
            <WeightRow key={d} index={i} date={d} future={d > today} kg={weightOf(d)} toilet={!!report.toilet[d]}
              onKg={(kg) => {
                const label = `Weigh-in ${formatDay(d)}`
                if (kg === null) return undoable(`${label} removed`, () => deleteWeight(d))
                return undoable(`${label}: ${kg} kg`, () => logWeight(d, kg))
              }}
              onToilet={() => { haptic(); void patch((r) => ({ toilet: { ...r.toilet, [d]: !r.toilet[d] } })) }} />
          ))}
        </ul>
        <p className="td-note rp-note"><ToiletIcon on size={14} /> = weighed after the toilet. Weights here are your normal weigh-ins.</p>
      </Section>

      <Section n={5} title="Questions">
        <Questions key={`q-${first}`} list={report.questions} onSave={(questions) => patch(() => ({ questions }))} />
      </Section>

      <div className="rp-export">
        {ready ? (
          <button className="primary rp-share" onClick={() => { const r = ready; setReady(null); void r.share().then(() => patch(() => ({ exportedAt: Date.now() }))).catch(() => {}) }}>
            Share {ready.kind === 'pdf' ? 'PDF' : 'image'}
          </button>
        ) : (
          <>
            <button className="primary" disabled={!!busy} onClick={() => doExport('image')}>{busy === 'image' ? 'Making…' : 'Export image'}</button>
            <button className="primary" disabled={!!busy} onClick={() => doExport('pdf')}>{busy === 'pdf' ? 'Making…' : 'Export PDF'}</button>
          </>
        )}
      </div>
      {error && <p className="td-note warn">{error}</p>}
      <p className="td-note">Resets on Saturday {formatDay(addDays(last, 1), { day: 'numeric', month: 'short' })}. Export it before then.</p>
    </section>
  )
}

/** Plays its entrance once, the first time it scrolls into view. */
function useInView<T extends Element>(): [React.RefObject<T | null>, boolean] {
  const ref = useRef<T>(null)
  const [seen, setSeen] = useState(() => typeof IntersectionObserver === 'undefined')
  useEffect(() => {
    const el = ref.current
    if (!el || seen) return
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setSeen(true); io.disconnect() } }, { rootMargin: '0px 0px -12% 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [seen])
  return [ref, seen]
}

function Section({ n, title, aside, children }: { n: number; title: string; aside?: string; children: ReactNode }) {
  const [ref, seen] = useInView<HTMLElement>()
  return (
    <section ref={ref} className={`rp-sec${seen ? ' in' : ''}`} aria-labelledby={`rp-h${n}`}>
      <div className="td-loghead rp-head">
        <h2 id={`rp-h${n}`}><i aria-hidden="true">{n}</i>{title}</h2>
        {aside && <small>{aside}</small>}
      </div>
      {children}
    </section>
  )
}

function PhotoSlot({ index, label, src, onPick, onRemove }: { index: number; label: string; src?: string; onPick: (src: string) => void; onRemove: () => void }) {
  const input = useRef<HTMLInputElement>(null)
  const [loading, setLoading] = useState(false)
  const pick = async (file?: File) => {
    if (!file) return
    setLoading(true)
    try { onPick(await prepPhoto(file)) } finally { setLoading(false); if (input.current) input.current.value = '' }
  }
  return (
    <div className={`rp-photo${src ? ' has' : ''}${loading ? ' loading' : ''}`} style={{ '--i': index } as CSSProperties}>
      <button className="rp-photo-btn" onClick={() => input.current?.click()} aria-label={src ? `Change ${label.toLowerCase()} photo` : `Add ${label.toLowerCase()} photo`}>
        {src ? <img key={src} src={src} alt="" /> : <span className="rp-photo-add" aria-hidden="true"><GlyphPlus size={20} /></span>}
        <span className="rp-photo-label">{label}</span>
      </button>
      {src && <button className="rp-photo-x" onClick={onRemove} aria-label={`Remove ${label.toLowerCase()} photo`}><GlyphX size={12} /></button>}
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
  useEffect(() => () => window.clearTimeout(timer.current), [])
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
      {long && <button className="rp-fold" onClick={() => setOpen((o) => !o)}>{open ? 'Show less' : `Show all · ${lines} lines`}</button>}
    </div>
  )
}

function Ring({ value, seen, delay }: { value: number | null; seen: boolean; delay: number }) {
  const R = 22, C = 2 * Math.PI * R
  const shown = useCountUp(seen && value !== null ? value : 0, 900, delay * 1000)
  const p = seen && value !== null ? value / 100 : 0
  return (
    <span className="rp-ring" aria-hidden="true">
      <svg viewBox="0 0 56 56">
        <circle cx="28" cy="28" r={R} className="rp-ring-track" />
        <circle cx="28" cy="28" r={R} className="rp-ring-fill" style={{ strokeDasharray: C, strokeDashoffset: C * (1 - p), transitionDelay: `${delay}s` }} />
      </svg>
      <b>{value === null ? '–' : Math.round(shown)}<small>{value === null ? '' : '%'}</small></b>
    </span>
  )
}

function Score({ n, c, label, value, detail, children }: { n: number; c: string; label: string; value: ReportScores[keyof ReportScores]; detail: string; children?: ReactNode }) {
  const [ref, seen] = useInView<HTMLLIElement>()
  return (
    <li ref={ref} className={`rp-score${seen ? ' in' : ''}${value === 100 ? ' full' : ''}`} style={{ '--c': c, '--i': n } as CSSProperties}
      aria-label={`${label}: ${value === null ? 'no score yet' : `${value}%`}. ${detail}`}>
      <Ring value={value} seen={seen} delay={0.12 + n * 0.06} />
      <span className="rp-score-mid">
        <strong>{label}</strong>
        <small>{detail}</small>
        {children}
      </span>
    </li>
  )
}

function DayChips({ days, today, on, onToggle, what }: { days: string[]; today: string; on: string[]; onToggle: (d: string) => void; what: string }) {
  return (
    <span className="rp-chips">
      {days.map((d) => {
        const yes = on.includes(d)
        return (
          <button key={d} className={`rp-chip${yes ? ' on' : ''}${d === today ? ' now' : ''}`} disabled={d > today} onClick={() => onToggle(d)}
            aria-pressed={yes} aria-label={`${formatDay(d, { weekday: 'long', day: 'numeric', month: 'short' })}, ${what}: ${yes ? 'yes' : 'no'}`}>
            {formatDay(d, { weekday: 'narrow' })}
          </button>
        )
      })}
    </span>
  )
}

function WeightRow({ index, date, future, kg, toilet, onKg, onToilet }: {
  index: number; date: string; future: boolean; kg?: number; toilet: boolean; onKg: (kg: number | null) => unknown; onToilet: () => void
}) {
  const [text, setText] = useState(kg === undefined ? '' : String(kg))
  const [was, setWas] = useState(kg)
  if (was !== kg) { setWas(kg); setText(kg === undefined ? '' : String(kg)) }
  const commit = () => {
    const t = text.trim().replace(',', '.')
    if (!t) { if (kg !== undefined) onKg(null); return }
    const v = Math.round(Number(t) * 10) / 10
    if (!(v > 20 && v < 300)) { setText(kg === undefined ? '' : String(kg)); return }
    if (v !== kg) onKg(v)
    else setText(String(kg))
  }
  return (
    <li className={`rp-wrow${future ? ' future' : ''}`} style={{ '--i': index } as CSSProperties}>
      <span className="rp-wday"><b>Day {index + 1}</b><small>{formatDay(date, { weekday: 'short', day: 'numeric', month: 'short' })}</small></span>
      <span className="rp-kg">
        <input {...NUM} placeholder="–" value={text} disabled={future} aria-label={`Weight day ${index + 1} in kg`}
          onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }} />
        <small>kg</small>
      </span>
      <button className={`rp-wc${toilet ? ' on' : ''}`} disabled={future} onClick={onToilet} aria-pressed={toilet}
        aria-label={`Day ${index + 1}: ${toilet ? 'after' : 'not after'} the toilet. Tap to switch`}>
        <ToiletIcon on={toilet} />
      </button>
    </li>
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
              <button className="rp-q-x" onClick={() => store((xs) => xs.filter((x) => x.id !== q.id))} aria-label={`Remove question ${i + 1}`}><GlyphX size={11} /></button>
            )}
          </li>
        ))}
      </ol>
      <button className="td-addrow rp-q-add" onClick={add}><span aria-hidden="true"><GlyphPlus size={16} /></span>Add question</button>
    </>
  )
}
