import { Fragment, useEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode, type TouchEvent } from 'react'
import { createPortal } from 'react-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { addExerciseToDay, deleteWeight, logWeight, removeExerciseFromDay, renamePlanDay, reorderDay, saveExercise, saveSettings, saveTrainingWeek, setSuperset } from '../db/repo'
import { dayList, partnerOf, type DayExercise } from '../logic/plan'
import { hasTraining, parseBackup, restoreBackup } from '../db/backup'
import { shareBackup, useBackupStamp } from '../ui/backupStamp'
import { backupAgo } from '../logic/backupDue'
import type { DayType, Exercise, Macros, PlanDay, Settings as SettingsT } from '../db/types'
import { addDays, formatDay } from '../logic/dates'
import { weeklyWeights } from '../logic/weight'
import { kcalFromMacros } from '../logic/macros'
import { DEFAULT_WEEK, FULL_DAY, WEEKDAYS, dayIndex, weekOf } from '../logic/schedule'
import { DEFAULT_REST, applyWeights, describeChange, fmtClock, fmtWeight } from '../logic/train'
import { recordUndo, undoable } from '../db/undo'
import { getPass, setPass } from '../logic/ai'
import { ACTIVITY, suggestedWaterMl, waterGoalMl } from '../logic/water'
import { useSettings } from '../ui/hooks'
import { useCountUp } from '../ui/motion'
import { PlateBar } from '../ui/PlateBar'
import { Avatar, AvatarSheet } from '../ui/Avatar'
import type { ThemeMode } from '../ui/theme'
import { GlyphMinus, GlyphPlus } from '../ui/icons'
import { PageTitle } from '../ui/PageTitle'
import { haptic } from '../ui/haptic'
import { enableRestPush, pushSupported, syncRestPush } from '../ui/restPush'
import { loadRest } from '../ui/rest'
import { NUM, WHOLE, WORD } from '../ui/keys'

type PanelId = 'targets' | 'training' | 'weight' | 'ai' | 'look' | 'backup'
type Origin = { top: number; left: number; right: number; bottom: number }

const k = (v: number) => Math.round(v).toLocaleString('en-US')
// Calories and grams are whole numbers. Every number pad has a dot, so a dot (or a pasted 150.5) rounds instead of
// running the digits together.
const whole = (v: string) => Math.round(parseFloat(v.replace(/[^\d.]/g, ''))) || 0

interface Props {
  today: string
  themeMode: ThemeMode
  onThemeMode: (m: ThemeMode) => void
  onOpenFoods: () => void
}

/** Settings = control centre: a live profile card, then one coloured tile per area that grows into its panel. */
export function Settings({ today, themeMode, onThemeMode, onOpenFoods }: Props) {
  const settings = useSettings()
  const week = weekOf(today)
  const weights = useLiveQuery(() => db.weights.orderBy('date').toArray(), []) ?? []
  const foodCount = useLiveQuery(() => db.foods.filter((f) => f.archived !== 1).count(), []) ?? 0
  const wp = useLiveQuery(() => db.weeks.get(week), [week])
  const sessions = useLiveQuery(() => db.sessions.where('date').between(week, addDays(week, 6), true, true).toArray(), [week]) ?? []
  const plan = useLiveQuery(() => db.plan.orderBy('order').toArray(), []) ?? []
  const [open, setOpen] = useState<{ id: PanelId; origin: Origin } | null>(null)
  const [picking, setPicking] = useState(false)

  const latest = weights.at(-1)
  const weekAgo = weights.filter((w) => w.date <= addDays(today, -7)).at(-1)
  const delta = latest && weekAgo ? Math.round((latest.kg - weekAgo.kg) * 10) / 10 : null
  const trainDays = (wp?.days ?? DEFAULT_WEEK).map((d, i) => ({ d, i })).filter((x) => x.d !== 'rest')
  const doneIdx = new Set(sessions.filter((s) => s.finishedAt).map((s) => dayIndex(week, s.date)))
  const ti = dayIndex(week, today)
  const todayPlan = wp?.days[ti]
  const todayName = todayPlan && todayPlan !== 'rest' ? plan.find((p) => p.id === todayPlan)?.name : 'Rest day'
  const pass = getPass() // localStorage read; re-evaluated on every render (e.g. after the AI panel closes)
  const lastBackup = useBackupStamp().last

  const openPanel = (id: PanelId) => (e: { currentTarget: HTMLElement }) => {
    const r = e.currentTarget.getBoundingClientRect()
    setOpen({ id, origin: { top: r.top, left: r.left, right: window.innerWidth - r.right, bottom: window.innerHeight - r.bottom } })
  }

  return (
    <section className="td st">
      <ProfileCard
        name={settings.name || 'Mahmoud'} avatar={settings.avatar} onAvatar={() => setPicking(true)}
      />

      <h3 className="st-group-h">Plan</h3>
      <div className="st-rows">
        <Row tone="kcal" delay={0} onOpen={openPanel('targets')}
          icon={<path d="M12 3a9 9 0 1 0 9 9M12 7a5 5 0 1 0 5 5M12 11a1 1 0 1 0 1 1" />}
          title="Targets" sub={`Training ${k(settings.targets.training.kcal)} · Rest ${k(settings.targets.rest.kcal)} kcal`} />
        <Row tone="carbs" delay={1} onOpen={openPanel('training')}
          icon={<path d="M6.5 7v10M17.5 7v10M3.5 9.5v5M20.5 9.5v5M6.5 12h11" />}
          title="Training" sub={`Today · ${todayName ?? 'Rest'}`} value={`${doneIdx.size}/${trainDays.length}`} />
        <Row tone="protein" delay={2} onOpen={openPanel('weight')}
          icon={<><rect x="3.5" y="4" width="17" height="16" rx="4" /><path d="M8.5 9.5a5 5 0 0 1 7 0L12 13" /></>}
          title="Weight" value={latest ? `${fmtWeight(latest.kg)} kg` : undefined}
          sub={delta === null ? (latest ? `Last ${formatDay(latest.date, { day: 'numeric', month: 'short' })}` : 'Log your first weigh-in') : `${delta > 0 ? '+' : ''}${delta} kg this week`} />
      </div>

      <h3 className="st-group-h">Food</h3>
      <div className="st-rows">
        <Row tone="fat" delay={3} onOpen={onOpenFoods}
          icon={<path d="M7 3v8a2 2 0 0 0 4 0V3M9 11v10M16 3c-1.7 0-3 2-3 5s1.3 4 3 4v9" />}
          title="My foods" sub="Open, edit or add" value={String(foodCount)} />
        <Row tone="ai" delay={4} onOpen={openPanel('ai')}
          icon={<><path d="M3.5 13.5h17a8.5 6.5 0 0 1-17 0z" /><path d="M9.5 21h5" /><path d="M11 2.8c.35 1.9 1 2.55 2.9 2.9-1.9.35-2.55 1-2.9 2.9-.35-1.9-1-2.55-2.9-2.9 1.9-.35 2.55-1 2.9-2.9z" fill="currentColor" strokeWidth={1.2} /></>}
          title="AI" sub="Meals and labels" value={pass ? 'Connected' : 'Set passcode'} />
      </div>

      <h3 className="st-group-h">App</h3>
      <div className="st-rows">
        <Row tone="look" delay={5} onOpen={openPanel('look')}
          icon={<><circle cx="12" cy="12" r="8.5" /><path d="M12 3.5v17A8.5 8.5 0 0 0 12 3.5z" fill="currentColor" /></>}
          title="Look" sub="Theme" value={themeMode === 'auto' ? 'Auto' : themeMode === 'dark' ? 'Dark' : 'Light'} />
        <Row tone="teal" delay={6} onOpen={openPanel('backup')}
          icon={<path d="M7 18a4.5 4.5 0 0 1-.5-9A6 6 0 0 1 18 8.5a4 4 0 0 1-.5 9.5M12 12v8M9 17l3 3 3-3" />}
          title="Backup" sub="Export or restore your data" value={backupAgo(today, lastBackup)} />
      </div>
      <p className="st-foot">RepFuel · your data stays on this phone</p>

      {picking && (
        <AvatarSheet
          value={settings.avatar} photo={settings.avatarPhoto} name={settings.name || 'Mahmoud'} onClose={() => setPicking(false)}
          onPick={(avatar, avatarPhoto) => { void undoable(avatar ? 'Profile picture changed' : 'Profile picture removed', () => saveSettings({ ...settings, avatar, avatarPhoto })) }}
          onName={(name) => { void undoable(`Name: ${settings.name || 'Mahmoud'} → ${name || 'Mahmoud'}`, () => saveSettings({ ...settings, name })) }}
          gender={settings.gender} activity={settings.activity}
          // The first time both are set, water switches to the suggestion (unless you've chosen auto or manual before).
          onBody={(gender, activity) => { void undoable('Profile updated', () => saveSettings({ ...settings, gender, activity, waterAuto: settings.waterAuto ?? (gender && activity ? true : undefined) })) }}
        />
      )}
      {open && (
        <Panel
          origin={open.origin} tone={TONES[open.id]} title={TITLES[open.id]}
          onClose={() => setOpen(null)}
        >
          {open.id === 'targets' && <TargetsPanel settings={settings} />}
          {open.id === 'weight' && <WeightPanel today={today} settings={settings} />}
          {open.id === 'training' && <TrainingPanel today={today} settings={settings} plan={plan} />}
          {open.id === 'ai' && <AiPanel />}
          {open.id === 'look' && <LookPanel mode={themeMode} onMode={onThemeMode} />}
          {open.id === 'backup' && <BackupPanel />}
        </Panel>
      )}
    </section>
  )
}

const TONES: Record<PanelId, string> = { targets: 'kcal', training: 'carbs', weight: 'protein', ai: 'ai', look: 'look', backup: 'teal' }
const TITLES: Record<PanelId, string> = { targets: 'Targets', training: 'Training', weight: 'Weight', ai: 'AI', look: 'Look', backup: 'Backup' }

/* ---------- Profile card ---------- */

function ProfileCard({ name, avatar, onAvatar }: { name: string; avatar?: string; onAvatar: () => void }) {
  // The masthead, as on every tab: the name on the small line, the word, and the avatar where the others keep their button.
  return (
    <div className="td-hero st-hero">
      <PageTitle
        label="Settings"
        kicker={`${name} · Plan, food and app`}
        word="SETTINGS"
        action={
          <button className="st-avatar" onClick={onAvatar} aria-label="Edit name and picture">
            <Avatar value={avatar} name={name} size={40} />
            <span className="st-avatar-edit" aria-hidden>
              <svg width="10" height="10" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14" /></svg>
            </span>
          </button>
        }
      />
    </div>
  )
}

/* ---------- Row: iOS-style setting row, opens its panel ---------- */

function Row({ tone, icon, title, sub, value, delay, onOpen }: {
  tone: string; icon: ReactNode; title: string; sub: string; value?: string
  delay: number; onOpen: (e: { currentTarget: HTMLElement }) => void
}) {
  return (
    <button
      className={`st-row-btn t-${tone}`}
      style={{ animationDelay: `${80 + delay * 40}ms` }}
      onClick={onOpen} aria-label={`${title}: ${value ?? ''} ${sub}`}
    >
      <span className="st-ico">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>{icon}</svg>
      </span>
      <span className="st-row-text">
        <strong>{title}</strong>
      </span>
      {value && <span className="st-row-val">{value}</span>}
      <svg className="st-row-chev" width="8" height="13" viewBox="0 0 8 13" aria-hidden><path d="M1.5 1.5l5 5-5 5" /></svg>
    </button>
  )
}

function Panel({ origin, tone, title, onClose, children }: { origin: Origin; tone: string; title: string; onClose: () => void; children: ReactNode }) {
  const [closing, setClosing] = useState(false)
  const [drag, setDrag] = useState(0)
  const start = useRef<number | null>(null)
  const close = () => setClosing(true)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close()
    window.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = '' }
  }, [])
  const touch = {
    onTouchStart: (e: TouchEvent) => { start.current = e.touches[0].clientY },
    onTouchMove: (e: TouchEvent) => { if (start.current !== null) setDrag(Math.max(0, e.touches[0].clientY - start.current)) },
    onTouchEnd: () => { if (drag > 90) close(); else setDrag(0); start.current = null },
  }
  const vars = {
    '--o-t': `${origin.top}px`, '--o-l': `${origin.left}px`, '--o-r': `${origin.right}px`, '--o-b': `${origin.bottom}px`,
    transform: drag ? `translateY(${drag}px) scale(${1 - Math.min(drag, 300) / 3000})` : undefined,
    borderRadius: drag ? 28 : undefined,
  } as CSSProperties
  return createPortal(
    <div className={`st-scrim${closing ? ' out' : ''}`} onClick={close}>
      <div
        className={`st-panel t-${tone}${closing ? ' closing' : ''}${drag ? ' dragging' : ''}`} style={vars}
        role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()}
        onAnimationEnd={(e) => { if (closing && e.target === e.currentTarget) onClose() }}
      >
        <header className="st-panel-head" {...touch}>
          <span className="wd-grab" aria-hidden />
          <div className="st-panel-bar">
            <h2>{title}</h2>
            <button className="st-close" onClick={close} aria-label="Close">
              <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden><path d="M6 6l12 12M18 6L6 18" /></svg>
            </button>
          </div>
        </header>
        <div className="st-panel-body">{children}</div>
      </div>
    </div>,
    document.body,
  )
}

function Saved({ show, label = 'Saved' }: { show: boolean; label?: string }) {
  return show ? (
    <span className="st-saved" role="status">
      <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>{label}
    </span>
  ) : null
}

/* ---------- Targets ---------- */

const MACRO_ROWS = [
  { key: 'protein', label: 'Protein', kcal: 4, max: 300, color: 'var(--protein)' },
  { key: 'carbs', label: 'Carbs', kcal: 4, max: 500, color: 'var(--carbs)' },
  { key: 'fat', label: 'Fat', kcal: 9, max: 150, color: 'var(--fat)' },
] as const

function TargetsPanel({ settings }: { settings: SettingsT }) {
  const [draft, setDraft] = useState(settings)
  const [type, setType] = useState<DayType>('training')
  const [saved, setSaved] = useState(false)
  const latestKg = useLiveQuery(() => db.weights.orderBy('date').last(), [])?.kg
  const kg = latestKg ?? settings.referenceWeightKg
  // Water a day: suggested from your weight, gender and activity (Profile), or your own amount.
  const suggested = suggestedWaterMl(kg, settings.gender, settings.activity)
  const [waterText, setWaterText] = useState(String(waterGoalMl(settings, latestKg) / 1000))
  // When the saved targets change (Save, or an undo), the form shows them.
  const savedKey = JSON.stringify(settings)
  useEffect(() => {
    setDraft(settings)
    setWaterText(String(waterGoalMl(settings, latestKg) / 1000))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedKey, latestKg])
  const t = draft.targets[type]
  const set = (key: keyof Macros, v: number) => {
    const next = { ...t, [key]: Math.max(0, Math.round(v)) }
    // Changing protein, carbs or fat recalculates calories (4/4/9).
    if (key !== 'kcal') next.kcal = Math.round(kcalFromMacros(next))
    setDraft({ ...draft, targets: { ...draft.targets, [type]: next } })
    setSaved(false)
  }
  const fromMacros = t.protein * 4 + t.carbs * 4 + t.fat * 9
  const gap = fromMacros - t.kcal
  const shares = MACRO_ROWS.map((m) => (fromMacros ? (t[m.key] * m.kcal) / fromMacros : 0))
  const dirty = JSON.stringify(draft) !== JSON.stringify(settings)
  const kcalShown = useCountUp(t.kcal, 350)

  return (
    <div className="st-targets">
      <div className="unit-seg" role="radiogroup" style={{ '--n': 2, '--i': type === 'training' ? 0 : 1 } as CSSProperties}>
        <span className="unit-thumb" aria-hidden />
        <button role="radio" aria-checked={type === 'training'} onClick={() => setType('training')}>Training day</button>
        <button role="radio" aria-checked={type === 'rest'} onClick={() => setType('rest')}>Rest day</button>
      </div>

      <div className="st-kcal" key={type}>
        <button onClick={() => set('kcal', t.kcal - 50)} aria-label="50 kcal less"><GlyphMinus /></button>
        <div>
          <input
            {...WHOLE} value={t.kcal} aria-label="Calories"
            onChange={(e) => set('kcal', whole(e.target.value))}
            style={{ opacity: 0, position: 'absolute', inset: 0 }}
          />
          <strong>{k(kcalShown)}</strong>
          <small>kcal a day</small>
        </div>
        <button onClick={() => set('kcal', t.kcal + 50)} aria-label="50 kcal more"><GlyphPlus /></button>
      </div>

      <div className="st-split" aria-hidden>
        {MACRO_ROWS.map((m, i) => <span key={m.key} style={{ flexGrow: shares[i] || 0.0001, background: m.color }} />)}
      </div>

      <div className="st-macros">
        {MACRO_ROWS.map((m) => (
          <div key={m.key} className="st-macro" style={{ '--c': m.color, '--p': `${Math.min(100, (t[m.key] / m.max) * 100)}%` } as CSSProperties}>
            <div className="st-macro-head">
              <span><i />{m.label}</span>
              <span className="st-macro-num">
                <input {...WHOLE} value={t[m.key]} aria-label={`${m.label} grams`} onChange={(e) => set(m.key, whole(e.target.value))} />g
                <small>{k(t[m.key] * m.kcal)} kcal</small>
              </span>
            </div>
            <input type="range" min={0} max={m.max} step={5} value={t[m.key]} onChange={(e) => set(m.key, Number(e.target.value))} aria-label={`${m.label} slider`} />
          </div>
        ))}
      </div>

      <p className={`st-check ${Math.abs(gap) <= 50 ? 'ok' : 'off'}`}>
        {Math.abs(gap) <= 50
          ? <>Macros add up to <b>{k(fromMacros)}</b> kcal ✓</>
          : <>Macros add up to <b>{k(fromMacros)}</b> kcal, {k(Math.abs(gap))} {gap > 0 ? 'over' : 'under'} your target. <button className="link" onClick={() => set('kcal', fromMacros)}>Use {k(fromMacros)}</button></>}
      </p>

      <div className="st-row st-water">
        <span>Water a day</span>
        <span className="st-inline">
          <input
            {...NUM} value={waterText} aria-label="Water a day in litres"
            onChange={(e) => {
              const text = e.target.value.replace(',', '.').replace(/[^\d.]/g, '')
              setWaterText(text)
              const l = Number(text)
              if (l > 0) { setDraft({ ...draft, waterGoalMl: Math.round(Math.min(10, l) * 1000), waterAuto: false }); setSaved(false) }
            }}
          /> L
        </span>
        <p className="st-note st-water-note">
        {suggested === null
          ? 'Add your gender and activity in Profile (tap your picture) for a suggested amount.'
          : draft.waterAuto
            ? <>Suggested from {fmtWeight(kg)} kg, {ACTIVITY.find((a) => a.id === settings.activity)?.label.toLowerCase()}. Updates with your weight.</>
            : <>Suggested {suggested / 1000} L. <button className="link" onClick={() => { setDraft({ ...draft, waterAuto: true, waterGoalMl: suggested }); setWaterText(String(suggested / 1000)); setSaved(false) }}>Use suggested</button></>}
        </p>
      </div>

      <div className="st-actions">
        <Saved show={saved} />
        <button className="primary" disabled={!dirty} onClick={async () => { await undoable('Targets changed', () => saveSettings(draft)); setSaved(true) }}>Save targets</button>
      </div>
    </div>
  )
}

/* ---------- Weight ---------- */

function WeightPanel({ today, settings }: { today: string; settings: SettingsT }) {
  const logs = useLiveQuery(() => db.weights.orderBy('date').toArray(), []) ?? []
  const latest = logs.at(-1)
  const [kg, setKg] = useState<number | null>(null)
  const [date, setDate] = useState(today)
  const [saved, setSaved] = useState(false)
  const [all, setAll] = useState(false)
  const value = kg ?? latest?.kg ?? settings.referenceWeightKg
  const weeks = weeklyWeights(logs).slice(0, 6)
  const step = (d: number) => { setKg(Math.round((value + d) * 10) / 10); setSaved(false) }

  return (
    <div className="st-weight">
      <WeightChart logs={logs.slice(-30)} />

      <div className="st-log">
        <div className="st-kcal st-kg">
          <button onClick={() => step(-0.1)} aria-label="0.1 kg less"><GlyphMinus /></button>
          <div>
            <strong key={value}>{value.toFixed(1)}</strong>
            <small>kg</small>
          </div>
          <button onClick={() => step(0.1)} aria-label="0.1 kg more"><GlyphPlus /></button>
        </div>
        <div className="st-row">
          <span>Date</span>
          <input type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} aria-label="Weigh-in date" className="st-date" />
        </div>
        <div className="st-actions">
          <Saved show={saved} label="Logged" />
          <button className="primary" onClick={async () => { if (value > 20 && value < 300) { await undoable(`Weigh-in ${value} kg · ${formatDay(date)}`, () => logWeight(date, value)); setSaved(true); setKg(null) } }}>Log weigh-in</button>
        </div>
      </div>

      {weeks.length > 0 && (
        <>
          <h3 className="st-h">Weekly average</h3>
          <ul className="st-list">
            {weeks.map((w, i) => (
              <li key={w.weekStart} style={{ animationDelay: `${i * 40}ms` }}>
                <span>Week of {formatDay(w.weekStart, { day: 'numeric', month: 'short' })}<small>{w.count} weigh-in{w.count > 1 ? 's' : ''}</small></span>
                <span className="st-list-val"><b>{w.avgKg}</b> kg{w.vsPrev !== null && <small className={w.vsPrev > 0 ? 'up' : 'down'}>{w.vsPrev >= 0 ? '+' : ''}{w.vsPrev}</small>}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      {logs.length > 0 && (
        <>
          <button className="st-more" onClick={() => setAll((v) => !v)}>{all ? 'Hide' : 'Show'} all weigh-ins ({logs.length})</button>
          {all && (
            <ul className="st-list">
              {[...logs].reverse().map((l) => (
                <li key={l.date}>
                  <span>{formatDay(l.date)}</span>
                  <span className="st-list-val"><b>{l.kg}</b> kg <button className="st-del" onClick={() => undoable(`Removed weigh-in ${l.kg} kg · ${formatDay(l.date)}`, () => deleteWeight(l.date))} aria-label={`Delete ${l.date}`}>Delete</button></span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  )
}

function WeightChart({ logs }: { logs: { date: string; kg: number }[] }) {
  if (logs.length < 2) {
    return <div className="st-chart empty"><p>Log two weigh-ins to see your trend.</p></div>
  }
  const W = 320, H = 130, P = 10
  const vals = logs.map((l) => l.kg)
  const min = Math.min(...vals) - 0.3, max = Math.max(...vals) + 0.3
  const x = (i: number) => P + (i / (logs.length - 1)) * (W - 2 * P)
  const y = (v: number) => P + (1 - (v - min) / (max - min)) * (H - 2 * P)
  const d = logs.map((l, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(l.kg).toFixed(1)}`).join(' ')
  return (
    <div className="st-chart">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-label="Weight trend">
        <path d={`${d} L${x(logs.length - 1)} ${H} L${x(0)} ${H} Z`} className="st-chart-fill" />
        <path d={d} className="st-chart-line" pathLength={1} />
        {logs.map((l, i) => <circle key={l.date} cx={x(i)} cy={y(l.kg)} r={i === logs.length - 1 ? 4 : 2.2} className="st-chart-dot" style={{ animationDelay: `${600 + i * 20}ms` }} />)}
      </svg>
      <div className="st-chart-legend">
        <span>{formatDay(logs[0].date, { day: 'numeric', month: 'short' })}</span>
        <span>{formatDay(logs.at(-1)!.date, { day: 'numeric', month: 'short' })}</span>
      </div>
    </div>
  )
}

/* ---------- Training ---------- */

function TrainingPanel({ today, settings, plan }: { today: string; settings: SettingsT; plan: PlanDay[] }) {
  const base = settings.trainingWeek ?? DEFAULT_WEEK
  const [days, setDays] = useState(base)
  // The saved week changed (Save, or an undo): show it.
  useEffect(() => { setDays(base) }, [base.join()]) // eslint-disable-line react-hooks/exhaustive-deps
  const [pick, setPick] = useState<number | null>(null)
  const [thisWeek, setThisWeek] = useState(true)
  const [saved, setSaved] = useState(false)
  const [openDay, setOpenDay] = useState<string | null>(null)
  const [pushMsg, setPushMsg] = useState<string | null>(null)
  const exercises = useLiveQuery(() => db.exercises.toArray(), []) ?? []
  const byId = new Map(exercises.map((e) => [e.id, e]))
  const short = (id: string) => (id === 'rest' ? 'Rest' : plan.find((p) => p.id === id)?.short ?? id)
  const dirty = days.join() !== base.join()
  const count = (id: string) => days.filter((d) => d === id).length
  const missing = plan.filter((p) => !days.includes(p.id))
  const opened = plan.find((p) => p.id === openDay)
  if (opened) {
    const i = plan.indexOf(opened)
    return <DayPage key={opened.id} day={opened} tone={DAY_TONES[i % DAY_TONES.length]} plan={plan} exercises={exercises}
      on={days.flatMap((d, j) => (d === opened.id ? [WEEKDAYS[j]] : []))} onBack={() => setOpenDay(null)} />
  }

  const tracking = settings.setTracking ?? true // on unless switched off (Train logs set by set by default)
  const restSec = settings.restSec ?? DEFAULT_REST
  const notify = !!settings.restNotify
  const toggleNotify = async (on: boolean) => {
    setPushMsg(null)
    if (!on) {
      syncRestPush(null) // a rest running now won't notify either
      undoable('Rest notifications off', () => saveSettings({ ...settings, restNotify: false }))
      return
    }
    const problem = await enableRestPush() // asks iPhone for permission: must start straight from this tap
    if (problem) { setPushMsg(problem); return }
    const running = loadRest()
    if (running) syncRestPush(running) // a rest already running gets its notification too
    undoable('Rest notifications on', () => saveSettings({ ...settings, restNotify: true }))
  }
  return (
    <div className="st-training">
      <h3 className="st-h">During a workout</h3>
      <label className="st-toggle st-toggle-first">
        <input type="checkbox" checked={tracking} onChange={(ev) => { const on = ev.target.checked; undoable(`Set by set ${on ? 'on' : 'off'}`, () => saveSettings({ ...settings, setTracking: on })) }} />
        <span aria-hidden />
        Set by set + rest timer
      </label>
      {tracking && (
        <div className="st-rest">
          <Mini label="Rest between sets" value={restSec} min={15} step={15} show={fmtClock}
            onChange={(n) => undoable(`Rest ${fmtClock(restSec)} → ${fmtClock(n)}`, () => saveSettings({ ...settings, restSec: n }))} />
        </div>
      )}
      {tracking && pushSupported() && (
        <label className="st-toggle">
          <input type="checkbox" checked={notify} onChange={(ev) => toggleNotify(ev.target.checked)} />
          <span aria-hidden />
          Notify me when rest ends
        </label>
      )}
      {tracking && pushMsg && <p className="st-warn">{pushMsg}</p>}
      <p className="st-note">{!tracking
        ? 'Off: one check per exercise.'
        : notify
          ? 'One tap on the big Train button logs each set and starts the rest timer. When it ends the button pulses Go and your phone gets a notification, even when locked. Sound and buzz follow iPhone Settings → Notifications → RepFuel.'
          : 'One tap on the big Train button logs each set and starts the rest timer. When it ends the button pulses Go (and buzzes where the phone allows), no sound.'}</p>

      <h3 className="st-h">Your normal week</h3>
      <div className="st-week">
        {days.map((d, i) => (
          <button key={i} className={`st-wday${d === 'rest' ? ' rest' : ''}${pick === i ? ' sel' : ''}`} onClick={() => setPick(pick === i ? null : i)} aria-label={`${FULL_DAY[i]}: ${short(d)}`}>
            <small>{WEEKDAYS[i][0]}</small>
            <span key={d}>{short(d)}</span>
          </button>
        ))}
      </div>
      {pick !== null && (
        <div className="st-picker" key={pick}>
          <span>{FULL_DAY[pick]}</span>
          <div>
            {[...plan.map((p) => p.id), 'rest'].map((id, j) => (
              <button key={id} className={days[pick] === id ? 'on' : ''} style={{ animationDelay: `${j * 25}ms` }}
                onClick={() => { const n = [...days]; n[pick] = id; setDays(n); setSaved(false); setPick(null) }}>
                {short(id)}
              </button>
            ))}
          </div>
        </div>
      )}
      {missing.length > 0 && <p className="st-warn">Not in the week: {missing.map((m) => m.short).join(', ')}</p>}
      {plan.some((p) => count(p.id) > 1) && <p className="st-warn">Some workouts are on two days.</p>}
      <label className="st-toggle">
        <input type="checkbox" checked={thisWeek} onChange={(e) => setThisWeek(e.target.checked)} />
        <span aria-hidden />
        Also change the rest of this week
      </label>
      <div className="st-actions">
        <Saved show={saved} />
        <button className="small" disabled={days.join() === DEFAULT_WEEK.join()} onClick={() => { setDays(DEFAULT_WEEK); setSaved(false) }}>Default</button>
        <button className="primary" disabled={!dirty} onClick={async () => { await undoable('Normal week changed', () => saveTrainingWeek(days, thisWeek, today)); setSaved(true) }}>Save week</button>
      </div>
      <p className="st-note">Rest days here also set your rest-day calorie targets.</p>

      <h3 className="st-h">Workout days <span>{plan.length}</span></h3>
      <div className="st-days">
        {plan.map((p, i) => {
          const list = dayList(p, byId)
          const on = days.flatMap((d, j) => (d === p.id ? [WEEKDAYS[j]] : []))
          return (
            <button key={p.id} className="st-day" style={{ '--dc': DAY_TONES[i % DAY_TONES.length], animationDelay: `${i * 45}ms` } as CSSProperties} onClick={() => setOpenDay(p.id)}>
              <span className="st-day-top">
                <b className="st-day-chip">{p.short}</b>
                <small className={on.length ? '' : 'off'}>{on.length ? on.join(' · ') : 'Not in your week'}</small>
              </span>
              <strong>{p.name}</strong>
              <span className="st-day-meta">{list.length} exercises · {list.reduce((t, e) => t + e.sets, 0)} sets</span>
              <span className="st-day-peek">{list.slice(0, 3).map((e) => e.name).join(', ')}{list.length > 3 ? ` +${list.length - 3}` : ''}</span>
              <svg className="st-day-go" width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
            </button>
          )
        })}
      </div>
      <p className="st-note">Tap a day to rename it and edit its exercises.</p>
    </div>
  )
}

const DAY_TONES = ['var(--protein)', 'var(--kcal)', 'var(--carbs)', 'var(--fat)', 'var(--ai)', 'var(--teal)']

/** One workout day, opened from its card: rename it, then edit, reorder, add or remove its exercises. */
function DayPage({ day, tone, plan, exercises, on, onBack }: { day: PlanDay; tone: string; plan: PlanDay[]; exercises: Exercise[]; on: string[]; onBack: () => void }) {
  const byId = new Map(exercises.map((e) => [e.id, e]))
  // Right after a drop the new order shows at once, before the database catches up.
  const [order, setOrder] = useState<string[] | null>(null)
  useEffect(() => setOrder(null), [day.exerciseIds])
  const list = dayList({ ...day, exerciseIds: order ?? day.exerciseIds }, byId)
  const [name, setName] = useState(day.name)
  const [short, setShort] = useState(day.short)
  // The saved name changed (rename, or an undo): show it.
  useEffect(() => { setName(day.name); setShort(day.short) }, [day.name, day.short])
  const [saved, setSaved] = useState(false)
  const [editing, setEditing] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [dial, setDial] = useState<Exercise | null>(null)
  const alsoOn = (id: string) => plan.filter((p) => p.id !== day.id && p.exerciseIds.includes(id)).map((p) => p.short)
  const remove = (e: Exercise) => undoable(`Removed ${e.name} from ${day.short}`, () => removeExerciseFromDay(day.id, e.id))

  useEffect(() => { document.querySelector('.st-panel-body')?.scrollTo({ top: 0 }) }, [])
  useEffect(() => {
    if (!saved) return
    const id = window.setTimeout(() => setSaved(false), 1400)
    return () => window.clearTimeout(id)
  }, [saved])

  // Names save when you leave the field (or press Return); empty names snap back.
  const commit = async () => {
    const n = name.trim(), sh = short.trim().slice(0, 6)
    if (!n || !sh) { setName(day.name); setShort(day.short); return }
    if (n === day.name && sh === day.short) return
    await undoable(`${day.name} → ${n}`, () => renamePlanDay(day.id, n, sh))
    setSaved(true)
  }
  const blurOnEnter = (ev: { key: string; currentTarget: HTMLInputElement }) => { if (ev.key === 'Enter') ev.currentTarget.blur() }

  /* Drag to reorder: press the grip and move. The row follows the finger, the others slide out of its way,
     and the panel scrolls when the finger nears its top or bottom edge. */
  const listRef = useRef<HTMLUListElement>(null)
  const [drag, setDrag] = useState<{ from: number; to: number; dy: number } | null>(null)
  const dragRef = useRef<{ from: number; to: number; y0: number; y: number; s0: number; tops: number[]; hs: number[]; scroller: HTMLElement | null; raf: number } | null>(null)
  // iOS starts scrolling the panel (and cancels the drag) despite touch-action: none on the grip, so while a grip is
  // held its touchmove is cancelled here. React's touch handlers are passive and can't do this.
  useEffect(() => {
    const ul = listRef.current
    if (!ul) return
    const stop = (e: globalThis.TouchEvent) => { if ((e.target as Element).closest?.('.st-dgrip') || dragRef.current) e.preventDefault() }
    ul.addEventListener('touchmove', stop, { passive: false })
    return () => ul.removeEventListener('touchmove', stop)
  }, [list.length > 0])
  const dragMove = () => {
    const c = dragRef.current
    if (!c) return
    const dy = c.y - c.y0 + ((c.scroller?.scrollTop ?? 0) - c.s0)
    const last = c.tops.length - 1
    const cdy = Math.max(c.tops[0] - c.tops[c.from], Math.min(c.tops[last] + c.hs[last] - c.hs[c.from] - c.tops[c.from], dy))
    const centre = c.tops[c.from] + c.hs[c.from] / 2 + cdy
    let to = 0
    c.tops.forEach((t, j) => { if (j !== c.from && t + c.hs[j] / 2 < centre) to++ })
    if (to !== c.to) { c.to = to; haptic() }
    setDrag({ from: c.from, to, dy: cdy })
  }
  const grip = (i: number) => ({
    onPointerDown: (ev: PointerEvent<HTMLButtonElement>) => {
      if (dial) { setDial(null); return }
      setSwiped(null)
      const rows = [...(listRef.current?.querySelectorAll<HTMLElement>(':scope > li.st-drow') ?? [])]
      const scroller = listRef.current?.closest<HTMLElement>('.st-panel-body') ?? null
      ev.currentTarget.setPointerCapture(ev.pointerId)
      const c = { from: i, to: i, y0: ev.clientY, y: ev.clientY, s0: scroller?.scrollTop ?? 0, tops: rows.map((r) => r.offsetTop), hs: rows.map((r) => r.offsetHeight), scroller, raf: 0 }
      dragRef.current = c
      setDrag({ from: i, to: i, dy: 0 })
      haptic()
      const tick = () => {
        const d = dragRef.current
        if (!d) return
        if (d.scroller) {
          const r = d.scroller.getBoundingClientRect(), edge = 90
          const v = d.y < r.top + edge ? -(r.top + edge - d.y) / 5 : d.y > r.bottom - edge ? (d.y - (r.bottom - edge)) / 5 : 0
          if (v) d.scroller.scrollTop += v
        }
        dragMove()
        d.raf = requestAnimationFrame(tick)
      }
      c.raf = requestAnimationFrame(tick)
    },
    onPointerMove: (ev: PointerEvent<HTMLButtonElement>) => { if (dragRef.current) dragRef.current.y = ev.clientY },
    onPointerUp: () => dragEnd(),
    onPointerCancel: () => dragEnd(),
  })
  const dragEnd = () => {
    const c = dragRef.current
    if (!c) return
    cancelAnimationFrame(c.raf)
    dragRef.current = null
    setDrag(null)
    if (c.to === c.from) return
    const ids = list.map((e) => e.id)
    const [moved] = ids.splice(c.from, 1)
    ids.splice(c.to, 0, moved)
    setOrder(ids)
    undoable(`Moved ${byId.get(moved)?.name ?? 'exercise'}`, () => reorderDay(day.id, ids))
  }
  const shift = (j: number) => {
    if (!drag) return undefined
    const c = dragRef.current
    const h = c ? c.hs[drag.from] : 0
    if (j === drag.from) return `translateY(${drag.dy}px)`
    if (drag.from < drag.to && j > drag.from && j <= drag.to) return `translateY(${-h}px)`
    if (drag.to < drag.from && j >= drag.to && j < drag.from) return `translateY(${h}px)`
    return undefined
  }

  /* Swipe a row left to show Remove; a long swipe removes straight away. Vertical moves stay a normal scroll. */
  const OPEN = 96
  const [swiped, setSwiped] = useState<string | null>(null)
  const [swipe, setSwipe] = useState<{ id: string; dx: number } | null>(null)
  const sw = useRef<{ id: string; x0: number; y0: number; base: number; mode: 'h' | 'v' | null; dx: number } | null>(null)
  const swipedAt = useRef(0)
  const swipeRow = (e: Exercise) => ({
    onPointerDown: (ev: PointerEvent<HTMLDivElement>) => {
      if (drag || ev.button > 0) return
      if (swiped && swiped !== e.id) setSwiped(null)
      sw.current = { id: e.id, x0: ev.clientX, y0: ev.clientY, base: swiped === e.id ? -OPEN : 0, mode: null, dx: 0 }
    },
    onPointerMove: (ev: PointerEvent<HTMLDivElement>) => {
      const s = sw.current
      if (!s || s.id !== e.id) return
      const dx = ev.clientX - s.x0, dy = ev.clientY - s.y0
      if (!s.mode) {
        if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy)) { s.mode = 'h'; ev.currentTarget.setPointerCapture(ev.pointerId) }
        else if (Math.abs(dy) > 8) s.mode = 'v'
      }
      if (s.mode !== 'h') return
      s.dx = Math.min(0, s.base + dx)
      setSwipe({ id: e.id, dx: s.dx })
    },
    onPointerUp: () => swipeEnd(e),
    onPointerCancel: () => { sw.current = null; setSwipe(null) },
  })
  const swipeEnd = (e: Exercise) => {
    const s = sw.current
    sw.current = null
    if (!s || s.mode !== 'h') return
    swipedAt.current = Date.now()
    setSwipe(null)
    if (s.dx < -200) { setSwiped(null); remove(e); return }
    setSwiped(s.dx < -OPEN / 2 ? e.id : null)
  }
  // A tap right after a swipe, or on a row that's swiped open, only closes it.
  const tapGuard = (id: string, act: () => void) => () => {
    if (Date.now() - swipedAt.current < 350) return
    if (swiped) { setSwiped(null); if (swiped === id) return }
    act()
  }

  const open = editing ? list.find((e) => e.id === editing) : undefined

  return (
    <div className="st-dpage" style={{ '--dc': tone } as CSSProperties}>
      <button className="st-back" onClick={onBack}>
        <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
        Workout days
      </button>

      <div className="st-dhero">
        <label className="st-dtitle">
          <input {...WORD} value={name} onChange={(e) => setName(e.target.value)} onBlur={commit} onKeyDown={blurOnEnter} aria-label="Workout day name" />
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z" /><path d="M13.5 6.5l4 4" /></svg>
        </label>
        <div className="st-dsub">
          <label className="st-dchip" title="Short name (max 6)">
            <input {...WORD} value={short} maxLength={6} onChange={(e) => setShort(e.target.value)} onBlur={commit} onKeyDown={blurOnEnter} aria-label="Short name, up to 6 letters" />
          </label>
          <span>{on.length ? on.join(' · ') : 'Not in your week'} · {list.length} exercises · {list.reduce((t, e) => t + e.sets, 0)} sets</span>
          <span className={`st-dsaved${saved ? ' on' : ''}`} aria-live="polite">{saved ? 'Saved' : ''}</span>
        </div>
      </div>

      <div className="st-dbar">
        <h3 className="st-h">Exercises</h3>
        {list.length > 1 && <small className="st-dhint">Drag ≡ to move · swipe left to remove</small>}
      </div>
      {list.length ? (
        <ul ref={listRef} className={`st-dlist${drag ? ' dragging' : ''}`}>
          {list.map((e, i) => {
            const shared = alsoOn(e.id)
            const dx = swipe?.id === e.id ? swipe.dx : swiped === e.id ? -OPEN : 0
            return (
              <Fragment key={e.id}>
                <li className={`st-drow${drag?.from === i ? ' lifted' : ''}`} style={{ transform: shift(i), animationDelay: `${Math.min(i, 10) * 30}ms` }}>
                  {dx < 0 && <button className={`st-dswipe${swipe?.id === e.id ? ' moving' : ''}`} style={{ width: -dx }} onClick={() => { setSwiped(null); remove(e) }}>Remove</button>}
                  <div className={`st-drow-in${swipe?.id === e.id ? ' moving' : ''}`} style={{ transform: dx ? `translateX(${dx}px)` : undefined }} {...swipeRow(e)}>
                    <span className="st-dnum">{i + 1}</span>
                    <button className="st-dname" onClick={tapGuard(e.id, () => { setDial(null); setEditing(e.id) })} aria-label={`Edit ${e.name}`}>
                      <b>{e.name}</b>
                      <small>{e.sets} × {e.reps || 'failure'}{partnerOf(day, e.id) && <i className="st-ss">superset with {byId.get(partnerOf(day, e.id)!.other)?.name}</i>}{shared.length > 0 && <i>also {shared.join(', ')}</i>}</small>
                    </button>
                    <button className="tr-wpill" onClick={tapGuard(e.id, () => setDial(dial?.id === e.id ? null : e))} aria-label={`${e.name} weight, tap to change`} aria-expanded={dial?.id === e.id}>
                      <span key={e.weight} className="tr-w">{e.noWeight ? 'Set weight' : `${fmtWeight(e.weight)} ${e.unit}`}</span>
                      {e.next && <small className="st-goal">→ {fmtWeight(e.next.weight)}</small>}
                    </button>
                    {list.length > 1 && (
                      <button className="st-dgrip" {...grip(i)} aria-label={`Drag to move ${e.name}`}>
                        <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 8h14M5 12h14M5 16h14" /></svg>
                      </button>
                    )}
                  </div>
                </li>
                {/* The weight, loaded right under the row: − / +, plates, Save or ×. */}
                {dial?.id === e.id && (
                  <li className="st-dplate">
                    <PlateBar weight={e.weight} unit={e.unit} label={`${e.name} weight`} autoEdit empty={e.noWeight} onClose={() => setDial(null)}
                      onCommit={async (w) => { const next = applyWeights(e, w, undefined); await undoable(describeChange(e, next), () => saveExercise(next)) }} />
                  </li>
                )}
              </Fragment>
            )
          })}
        </ul>
      ) : (
        <p className="st-dempty">No exercises yet. Add the first one below.</p>
      )}

      <button className="st-dadd" onClick={() => { setDial(null); setSwiped(null); setAdding(true) }}>
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
        Add exercise
      </button>

      {open && (
        <ExerciseSheet key={open.id} e={open} day={day} list={list} tone={tone} dayShort={day.short} shared={alsoOn(open.id)} onClose={() => setEditing(null)}
          onRemove={async () => { setEditing(null); await remove(open) }} />
      )}
      {adding && <AddSheet day={day} tone={tone} exercises={exercises} onClose={() => setAdding(false)} />}
    </div>
  )
}

function Mini({ label, value, min, step = 1, onChange, show }: { label: string; value: number; min: number; step?: number; onChange: (n: number) => void; show?: (n: number) => string }) {
  return (
    <div className="st-step">
      <span>{label}</span>
      <div>
        <button type="button" onClick={() => onChange(Math.max(min, value - step))} disabled={value <= min} aria-label={`Less ${label}`}><GlyphMinus /></button>
        <b key={value}>{show ? show(value) : value}</b>
        <button type="button" onClick={() => onChange(value + step)} aria-label={`More ${label}`}><GlyphPlus /></button>
      </div>
    </div>
  )
}

/** Big − value + control for the exercise sheets: thumb-sized buttons. */
function BigStep({ label, value, min, step = 1, onChange, show }: { label: string; value: number; min: number; step?: number; onChange: (n: number) => void; show?: (n: number) => string }) {
  return (
    <div className="st-big">
      <span>{label}</span>
      <div>
        <button type="button" onClick={() => onChange(Math.max(min, value - step))} disabled={value <= min} aria-label={`Less ${label}`}><GlyphMinus /></button>
        <b key={value}>{show ? show(value) : value}</b>
        <button type="button" onClick={() => onChange(value + step)} aria-label={`More ${label}`}><GlyphPlus /></button>
      </div>
    </div>
  )
}

/** Weight: type it, or − / + by one plate step. */
function BigWeight({ value, unit, onChange }: { value: string; unit: string; onChange: (v: string) => void }) {
  const step = unit === 'lb' ? 5 : 2.5
  const n = Number(value.replace(',', '.')) || 0
  const set = (v: number) => onChange(fmtWeight(Math.max(0, Math.round(v / step) * step)))
  return (
    <div className="st-big">
      <span>Weight</span>
      <div>
        <button type="button" onClick={() => set(n - step)} disabled={n <= 0} aria-label="Less weight"><GlyphMinus /></button>
        <label className="st-big-w">
          <input {...NUM} value={value} placeholder="—" style={{ width: `${Math.max(1, value.length) + 0.6}ch` }} onChange={(ev) => onChange(ev.target.value)} onFocus={(ev) => ev.currentTarget.select()} aria-label={`Weight in ${unit}`} />
          <small>{unit}</small>
        </label>
        <button type="button" onClick={() => set(n + step)} aria-label="More weight"><GlyphPlus /></button>
      </div>
    </div>
  )
}

/** Bottom sheet over the Training panel: backdrop tap, Escape or Cancel closes it. */
function Sheet({ title, tone, onClose, children }: { title: string; tone: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return createPortal(
    <div className="wd-backdrop" onClick={onClose}>
      <div className="wd-sheet st-sheet" style={{ '--dc': tone } as CSSProperties} role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <span className="wd-grab" aria-hidden />
        <h2 className="wd-title">{title}</h2>
        {children}
      </div>
    </div>,
    document.body,
  )
}

/** Edit one exercise: name, sets, reps, weight (and rest when set tracking is on). A shared lift changes on every day it's on. */
function ExerciseSheet({ e, day, list, tone, dayShort, shared, onClose, onRemove }: { e: DayExercise; day: PlanDay; list: DayExercise[]; tone: string; dayShort: string; shared: string[]; onClose: () => void; onRemove: () => void }) {
  const [name, setName] = useState(e.name)
  const [sets, setSets] = useState(e.sets)
  const [reps, setReps] = useState(e.reps)
  // No weight yet stays empty: it's set at the gym.
  const [weight, setWeight] = useState(e.noWeight ? '' : fmtWeight(e.weight))
  const settings = useSettings()
  const [rest, setRest] = useState<number>(e.restSec ?? 0) // 0 = use the default
  const was = partnerOf(day, e.id)?.other ?? null
  const [mate, setMate] = useState<string | null>(was)
  const empty = weight.trim() === ''
  const w = empty ? 0 : Number(weight.replace(',', '.'))
  const ok = !!name.trim() && (empty || (Number.isFinite(w) && w >= 0))
  const save = async () => {
    if (!ok) return
    let next: DayExercise = { ...e, name: name.trim(), sets, reps, restSec: rest > 0 ? rest : undefined }
    if (empty) next = { ...next, weight: 0, noWeight: true }
    else if (w !== e.weight || e.noWeight) next = { ...applyWeights(next, w, undefined), noWeight: undefined }
    const partner = mate ? list.find((x) => x.id === mate) : undefined
    const label = mate !== was ? (partner ? `Superset · ${next.name} + ${partner.name}` : `${next.name} out of its superset`) : describeChange(e, next)
    await undoable(label, async () => {
      await saveExercise(next)
      // The lift you edit goes first (A); picking None splits the pair.
      if (mate !== was) await setSuperset(day.id, e.id, mate)
    })
    onClose()
  }
  return (
    <Sheet title="Edit exercise" tone={tone} onClose={onClose}>
      <form className="st-sheet-form" onSubmit={(ev) => { ev.preventDefault(); save() }}>
        <input {...WORD} className="st-sheet-name" value={name} onChange={(ev) => setName(ev.target.value)} aria-label="Exercise name" />
        <div className="st-big-row">
          <BigStep label="Sets" value={sets} min={1} onChange={setSets} />
          <BigStep label="Reps" value={reps} min={0} onChange={setReps} show={(n) => (n ? String(n) : 'fail')} />
        </div>
        <BigWeight value={weight} unit={e.unit} onChange={setWeight} />
        {settings?.setTracking && (
          <BigStep label="Rest between sets" value={rest} min={0} step={15} onChange={setRest}
            show={(n) => (n ? fmtClock(n) : `Default ${fmtClock(settings.restSec ?? DEFAULT_REST)}`)} />
        )}
        {list.length > 1 && (
          <div className="st-ssw">
            <span className="st-ssw-h">Superset with</span>
            <div className="st-ssw-list" role="radiogroup" aria-label="Superset with">
              {[null, ...list.filter((x) => x.id !== e.id).map((x) => x.id)].map((id) => {
                const x = id ? list.find((y) => y.id === id)! : null
                // A lift already paired with a third one can't be picked here (split that pair first).
                const busy = !!id && !!partnerOf(day, id) && partnerOf(day, id)!.other !== e.id
                return (
                  <button key={id ?? 'none'} type="button" role="radio" aria-checked={mate === id} disabled={busy}
                    className={`st-ssw-opt${mate === id ? ' on' : ''}`} onClick={() => { haptic(); setMate(id) }}>
                    <span className="st-ssw-rd" aria-hidden="true" />
                    {x ? x.name : 'None'}
                    {x && <small>{busy ? 'in a superset' : `${x.sets} × ${x.reps || 'fail'}`}</small>}
                  </button>
                )
              })}
            </div>
          </div>
        )}
        {shared.length > 0 && <p className="st-note">Also on {shared.join(', ')}: the name and weight change there too; sets and reps are for {dayShort} only.</p>}
        <div className="wd-actions">
          <button type="button" onClick={onClose}>Cancel</button>
          <button type="submit" className="primary" disabled={!ok}>Save</button>
        </div>
        <button type="button" className="st-sheet-remove" onClick={onRemove}>Remove from {dayShort}</button>
      </form>
    </Sheet>
  )
}

/** Add an exercise: type the name, set sets, reps and weight, Add. Stays open to add several.
 *  A name you already have elsewhere reuses that exercise (so it isn't duplicated); one already on this day can't be added twice. */
function AddSheet({ day, tone, exercises, onClose }: { day: PlanDay; tone: string; exercises: Exercise[]; onClose: () => void }) {
  const [name, setName] = useState('')
  const [sets, setSets] = useState(3)
  const [reps, setReps] = useState(10)
  const [weight, setWeight] = useState('')
  const [added, setAdded] = useState<{ name: string; at: number } | null>(null)
  // From another day: null = the form, 'days' = pick a day, otherwise the id of the day whose lifts are shown.
  const [pick, setPick] = useState<string | null>(null)
  const days = useLiveQuery(() => db.plan.orderBy('order').toArray(), []) ?? []
  const byId = new Map(exercises.map((e) => [e.id, e]))
  const n = name.trim()
  const same = exercises.find((e) => e.name.toLowerCase() === n.toLowerCase())
  const onDay = !!same && day.exerciseIds.includes(same.id)
  const ok = !!n && !onDay
  const add = async () => {
    if (!ok) return
    const ex: Exercise = same
      ? { ...same, sets, reps, weight: Number(weight.replace(',', '.')) || same.weight, updatedAt: Date.now() }
      : { id: `custom-${Date.now().toString(36)}`, name: n, sets, reps, weight: Number(weight.replace(',', '.')) || 0, unit: 'kg', ...(Number(weight.replace(',', '.')) > 0 ? null : { noWeight: true }), updatedAt: Date.now() }
    await undoable(`Added ${ex.name} to ${day.short}`, () => addExerciseToDay(day.id, ex))
    setAdded({ name: ex.name, at: Date.now() }); haptic()
    setName(''); setSets(3); setReps(10); setWeight('')
  }
  // The same lift (same weight and progress on every day); it starts with that day's sets x reps.
  const addShared = async (e: DayExercise) => {
    const { dayId: _from, ...ex } = e
    void _from
    await undoable(`Added ${ex.name} to ${day.short}`, () => addExerciseToDay(day.id, ex))
    setAdded({ name: ex.name, at: Date.now() }); haptic()
  }
  const note = (
    <p key={onDay ? 'dup' : added?.at} className={`st-added${onDay ? ' on warn' : added ? ' on' : ''}`} aria-live="polite">
      {onDay ? `${same!.name} is already on ${day.short}` : added ? `Added ${added.name} ✓` : ''}
    </p>
  )
  if (pick) {
    const from = days.find((d) => d.id === pick)
    return (
      <Sheet title={from ? from.name : 'From another day'} tone={tone} onClose={onClose}>
        <button type="button" className="st-from-back" onClick={() => setPick(from ? 'days' : null)}>
          <svg viewBox="0 0 24 24" aria-hidden><path d="M15 5l-7 7 7 7" /></svg>{from ? 'Days' : `Add to ${day.short}`}
        </button>
        {from ? (
          <>
            <span className="st-ssw-h">Tap to add to {day.short}</span>
            <div key={from.id} className="st-ssw-list st-from-list">
              {dayList(from, byId).map((e) => {
                const here = day.exerciseIds.includes(e.id)
                return (
                  <button key={e.id} type="button" className="st-ssw-opt" disabled={here} onClick={() => void addShared(e)}>
                    <span className="st-from-n">{e.name}<small>{e.sets} × {e.reps} · {e.noWeight ? 'no weight yet' : `${fmtWeight(e.weight)} ${e.unit}`}</small></span>
                    <i className={`st-from-add${here ? ' on' : ''}`} aria-hidden>{here ? '✓' : '+'}</i>
                  </button>
                )
              })}
            </div>
            {note}
          </>
        ) : (
          <>
            <span className="st-ssw-h">Pick a day</span>
            <div className="st-ssw-list st-from-list">
              {days.filter((d) => d.id !== day.id).map((d) => (
                <button key={d.id} type="button" className="st-ssw-opt" onClick={() => setPick(d.id)}>
                  <span className="st-from-n">{d.name}<small>{d.exerciseIds.length} exercises</small></span>
                  <svg className="st-from-go" viewBox="0 0 24 24" aria-hidden><path d="M9 5l7 7-7 7" /></svg>
                </button>
              ))}
            </div>
          </>
        )}
        <div className="wd-actions one">
          <button type="button" onClick={onClose}>Done</button>
        </div>
      </Sheet>
    )
  }
  return (
    <Sheet title={`Add to ${day.name}`} tone={tone} onClose={onClose}>
      <button type="button" className="st-from" onClick={() => { setAdded(null); setPick('days') }}>
        <svg viewBox="0 0 24 24" aria-hidden><path d="M4 7h11M4 12h11M4 17h7M18 14v6M15 17h6" /></svg>
        From another day
        <svg className="st-from-go" viewBox="0 0 24 24" aria-hidden><path d="M9 5l7 7-7 7" /></svg>
      </button>
      <form className="st-sheet-form" onSubmit={(ev) => { ev.preventDefault(); void add() }}>
        <input {...WORD} className="st-sheet-name" value={name} onChange={(ev) => setName(ev.target.value)} placeholder="New exercise" aria-label="New exercise" />
        {note}
        <div className="st-big-row">
          <BigStep label="Sets" value={sets} min={1} onChange={setSets} />
          <BigStep label="Reps" value={reps} min={0} onChange={setReps} show={(r) => (r ? String(r) : 'fail')} />
        </div>
        <BigWeight value={weight} unit={same?.unit ?? 'kg'} onChange={setWeight} />
        <div className="wd-actions">
          <button type="button" onClick={onClose}>Done</button>
          <button type="submit" className="primary" disabled={!ok}>Add</button>
        </div>
      </form>
    </Sheet>
  )
}

/* ---------- AI ---------- */

function AiPanel() {
  const [value, setValue] = useState(getPass)
  const [show, setShow] = useState(false)
  const [saved, setSaved] = useState(false)
  const has = !!getPass()
  return (
    <div className="st-ai">
      <div className={`st-status ${has ? 'ok' : 'off'}`}>
        <span />
        {has ? 'Ask AI and Scan label are ready' : 'Add the passcode to use Ask AI and Scan label'}
      </div>
      <form onSubmit={(e) => {
        e.preventDefault()
        const prev = getPass(), next = value.trim()
        if (next === prev) return setSaved(true)
        setPass(next)
        setSaved(true)
        recordUndo(next ? 'AI passcode saved' : 'AI passcode removed', () => { setPass(prev); setValue(prev); setSaved(false) })
      }}>
        <div className="st-pass">
          <input {...WORD} autoCapitalize="none" type={show ? 'text' : 'password'} placeholder="AI passcode" value={value} onChange={(e) => { setValue(e.target.value); setSaved(false) }} aria-label="AI passcode" />
          <button type="button" onClick={() => setShow((v) => !v)} aria-label={show ? 'Hide passcode' : 'Show passcode'}>{show ? 'Hide' : 'Show'}</button>
        </div>
        <div className="st-actions">
          <Saved show={saved} />
          <button type="submit" className="primary">Save passcode</button>
        </div>
      </form>
      <p className="st-note">Kept on this phone only. Typed once.</p>
    </div>
  )
}

/* ---------- Look ---------- */

function LookPanel({ mode, onMode }: { mode: ThemeMode; onMode: (m: ThemeMode) => void }) {
  const opts: { id: ThemeMode; label: string }[] = [{ id: 'auto', label: 'Auto' }, { id: 'light', label: 'Light' }, { id: 'dark', label: 'Dark' }]
  return (
    <div className="st-look">
      <h3 className="st-h">Appearance</h3>
      <div className="st-themes">
        {opts.map((o, i) => (
          <button key={o.id} className={`st-theme${mode === o.id ? ' on' : ''}`} onClick={() => onMode(o.id)} style={{ animationDelay: `${i * 50}ms` }} aria-pressed={mode === o.id}>
            <span className={`st-mock ${o.id}`} aria-hidden>
              <i /><i /><i />
            </span>
            {o.label}
          </button>
        ))}
      </div>
      <p className="st-note">Auto follows your iPhone.</p>
    </div>
  )
}

/* ---------- Backup (unchanged behaviour) ---------- */

function BackupPanel() {
  const [msg, setMsg] = useState('')
  const [persisted, setPersisted] = useState<boolean | null>(null)
  useEffect(() => { navigator.storage?.persisted?.().then(setPersisted).catch(() => setPersisted(null)) }, [])

  const doExport = async () => {
    // On iPhone the share sheet lets you save straight to Files or iCloud Drive.
    if (await shareBackup()) setMsg('Backup exported')
  }

  const doImport = async (file: File | undefined) => {
    if (!file) return
    try {
      const backup = parseBackup(await file.text())
      const training = hasTraining(backup)
      const day = backup.exportedAt.slice(0, 10)
      if (!window.confirm(training
        ? `Replace everything in RepFuel with the backup from ${day}? You can undo it right after.`
        : `Replace your food, weight and settings with the backup from ${day}? This file has no training data, so your training stays as it is now. You can undo it right after.`)) return
      await undoable('Backup restored', () => restoreBackup(backup))
      setMsg(`Backup imported: ${backup.entries.length} logged items, ${backup.foods.length} foods, ${training ? `${backup.sessions!.length} workouts` : 'training left as it was'}`)
    } catch (err) {
      setMsg((err as Error).message)
    }
  }

  return (
    <div className="st-backup">
      <p className="st-note st-lead">Your data lives only on this phone. Export a backup to Files or iCloud Drive now and then.</p>
      <div className="st-bk">
        <button onClick={doExport}>
          <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden><path d="M12 15V3M7 8l5-5 5 5M5 14v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5" /></svg>
          Export
        </button>
        <label className="button">
          <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden><path d="M12 3v12M7 10l5 5 5-5M5 14v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5" /></svg>
          Import
          <input type="file" accept="application/json,.json" hidden onChange={(e) => { doImport(e.target.files?.[0]); e.target.value = '' }} />
        </label>
      </div>
      {msg && <p className="st-msg" role="status">{msg}</p>}
      {persisted === false && <p className="st-note">Storage isn&apos;t locked yet. Add RepFuel to your Home Screen so iOS keeps your data.</p>}
    </div>
  )
}
