import { useState } from 'react'
import { createPortal } from 'react-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import type { PlanDay } from '../db/types'
import { weekState } from '../db/repo'
import { addDays, formatDay } from '../logic/dates'
import { FULL_DAY, dayIndex, openFrom, weekOf } from '../logic/schedule'
import { haptic } from './haptic'
import { Check } from './icons'

/** The sheets ui/weekPlan.tsx opens over whichever page you're on. */

export function WeekSheet({ week, today, plan, onDay, onRest, onReset, onClose }: {
  week: string; today: string; plan: PlanDay[]
  onDay: (date: string, id: string) => void; onRest: (date: string) => void; onReset: () => void; onClose: () => void
}) {
  const [open, setOpen] = useState<number | null>(null)
  const state = useLiveQuery(() => weekState(week, today), [week, today])
  if (!state) return null
  const { plan: wp, trained, sessions } = state
  const ti = dayIndex(week, today)
  const from = openFrom(ti, trained)
  const nameOf = (id: string) => plan.find((d) => d.id === id)?.name ?? id
  const title = week === weekOf(today) ? 'This week' : `Week of ${formatDay(week, { day: 'numeric', month: 'short' })}`
  return createPortal(
    <div className="wd-backdrop" onClick={onClose}>
      <div className="wd-sheet lf-sheet" role="dialog" aria-label={title} onClick={(ev) => ev.stopPropagation()}>
        <span className="wd-grab" aria-hidden="true" />
        <div className="hm-eaten"><h2>{title}</h2><button className="lf-txt" onClick={() => { haptic(); setOpen(null); onReset() }}>Reset</button></div>
        <ul className="hm-list">
          {wp.days.map((planned, i) => {
            const id = trained.get(i) ?? planned, rest = id === 'rest'
            const missed = i < ti && !trained.has(i) && wp.missed.includes(i) && !rest
            // Ticked once the whole workout is in, as in Settings; until then how far it got.
            const s = trained.has(i) ? sessions.find((x) => x.date === addDays(week, i)) : undefined
            return (
              <li key={i} className={`hm-row${i < ti ? ' past' : ''}`}>
                <button className="lf-wdb" disabled={i < from} aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)}>
                  <span>{FULL_DAY[i]}</span>
                  <strong className={rest ? 'rest' : missed ? 'missed' : ''}>{rest ? (wp.blocked.includes(i) ? 'Off' : 'Rest') : nameOf(id)}</strong>
                  <em>{s?.finishedAt ? <><Check size={16} /><span className="visually-hidden">Done</span></> : s ? `${s.done.length} of ${plan.find((d) => d.id === id)?.exerciseIds.length ?? s.done.length}` : missed ? 'Missed' : i === ti ? 'Today' : ''}</em>
                </button>
                {open === i && (
                  <div className="lf-pick">
                    {plan.map((d) => <button key={d.id} aria-pressed={d.id === id} onClick={() => { haptic(); setOpen(null); if (d.id !== id) onDay(addDays(week, i), d.id) }}>{d.name}</button>)}
                    <button aria-pressed={rest} onClick={() => { haptic(); setOpen(null); if (!rest || !wp.blocked.includes(i)) onRest(addDays(week, i)) }}>Rest</button>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
        {wp.dropped.length > 0 && <p className="td-note">Skipped this week: {wp.dropped.map(nameOf).join(', ')}</p>}
        {from < 7 && <p className="td-note">Tap a day to change it. If the workout is on another day, the two swap. Rest moves what you miss to the days left.</p>}
      </div>
    </div>,
    document.body,
  )
}

/** Training on a rest day with no workout left after it that week: which one? */
export function ChooseSheet({ date, plan, onPick, onClose }: { date: string; plan: PlanDay[]; onPick: (id: string) => void; onClose: () => void }) {
  return createPortal(
    <div className="wd-backdrop" onClick={onClose}>
      <div className="wd-sheet lf-sheet" role="dialog" aria-label="Pick a workout" onClick={(ev) => ev.stopPropagation()}>
        <span className="wd-grab" aria-hidden="true" />
        <div className="hm-eaten"><h2>Pick a workout</h2></div>
        <p className="lf-full">There&apos;s no later workout to bring to <b>{formatDay(date, { weekday: 'long' })}</b>. If you pick one that&apos;s on another day, the two swap.</p>
        <div className="lf-pick">{plan.map((d) => <button key={d.id} onClick={() => { haptic(); onPick(d.id) }}>{d.name}</button>)}</div>
      </div>
    </div>,
    document.body,
  )
}

export function OverflowSheet({ names, when, onSkip, onSelf }: { names: string[]; when: string; onSkip: () => void; onSelf: () => void }) {
  return createPortal(
    <div className="wd-backdrop">
      <div className="wd-sheet lf-sheet" role="alertdialog" aria-label="Not enough days left">
        <span className="wd-grab" aria-hidden="true" />
        <div className="hm-eaten"><h2>Not enough days left</h2></div>
        <p className="lf-full">Everything can&apos;t fit before Saturday, when the next week starts. Skip <b>{names.join(' and ')}</b> {when}?</p>
        <div className="lf-pick two">
          <button onClick={onSelf}>I&apos;ll edit it</button>
          <button aria-pressed="true" onClick={onSkip}>Skip {names.join(' + ')}</button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
