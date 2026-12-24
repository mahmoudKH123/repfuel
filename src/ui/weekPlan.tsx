import { useState, type ReactNode } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import type { DayType, PlanDay, WeekPlan } from '../db/types'
import { getSettings, saveWeek, setDayType, weekState } from '../db/repo'
import { undoable } from '../db/undo'
import { defaultDayType } from '../logic/budget'
import { formatDay } from '../logic/dates'
import { DEFAULT_WEEK, WEEKDAYS, dayIndex, openFrom, putOn, restOn, trainOn, weekOf, type Reshuffle } from '../logic/schedule'
import { ChooseSheet, OverflowSheet, WeekSheet } from './weekSheets'

type Overflow = { plan: WeekPlan; r: Reshuffle }

/**
 * Changing which days you train, the same from every page: Home and Week's training / rest switch, and everything on
 * Train. The plan is what changes, and the day's calories follow it (saveWeek). Put `sheets` somewhere on the page.
 * `loaded`: the workouts, when the page already has them.
 */
export function useWeekPlan(today: string, loaded?: PlanDay[]) {
  const live = useLiveQuery(() => db.plan.orderBy('order').toArray(), [])
  const plan = loaded ?? live ?? []
  const [overflow, setOverflow] = useState<Overflow | null>(null)
  const [sheet, setSheet] = useState<string | null>(null)
  const [choose, setChoose] = useState<string | null>(null)

  const short = (id: string) => plan.find((d) => d.id === id)?.short ?? id
  const nameOf = (id: string) => plan.find((d) => d.id === id)?.name ?? 'Rest'
  const moves = (r: Reshuffle) => r.moved.slice(0, 2).map((m) => `${short(m.id)} → ${WEEKDAYS[m.to]}`).join(', ')
  const describe = (r: Reshuffle) => moves(r) || 'Week updated'
  const at = async (date: string) => {
    const week = weekOf(date), s = await weekState(week, today), ti = dayIndex(week, today)
    return { ...s, week, ti, i: dayIndex(week, date), from: openFrom(ti, s.trained) }
  }

  /** Not everything fits: what to skip? */
  const ask = (next: WeekPlan, r: Reshuffle) => setOverflow({ plan: next, r })
  /** Saves a reshuffled week, or asks what to skip when it doesn't all fit. True when it was saved. */
  const fit = async (next: WeekPlan, r: Reshuffle): Promise<boolean> => {
    if (r.drop.length) { ask(next, r); return false }
    await saveWeek({ ...next, days: r.days }, today)
    return true
  }
  /** Can't train that day: its workout moves to the days left. `also`: something to save with it, as one step to undo. */
  const rest = async (date: string, also?: () => Promise<void>, label?: string) => {
    const { plan: wp, i, ti, trained } = await at(date)
    const { plan: next, r } = restOn(wp, i, ti, trained)
    await undoable(label ?? `${i === ti ? 'Rest today' : `Rest ${WEEKDAYS[i]}`} · ${describe(r)}`, async () => { await also?.(); return fit(next, r) }, label ? { detail: moves(r) || undefined } : {})
  }
  /** Put a workout on a day; if it's already on another day the two swap. */
  const put = async (date: string, id: string) => {
    const { plan: wp, i, from } = await at(date)
    await undoable(`${WEEKDAYS[i]} → ${nameOf(id)}`, () => saveWeek(putOn(wp, i, id, from), today))
  }
  /** Straight back to the normal week (Settings, else the default), no questions: days already trained stay,
   *  past days that weren't trained are just left as missed (not re-fitted), today onwards is the normal plan. */
  const reset = async (week: string) => {
    const { plan: wp, ti, from, trained } = await at(week)
    const normal = (await getSettings()).trainingWeek ?? DEFAULT_WEEK
    const days = normal.map((x, i) => (i < from ? (trained.get(i) ?? x) : x))
    const missed = days.flatMap((x, i) => (i < ti && x !== 'rest' && !trained.has(i) ? [i] : []))
    const owed = days.filter((x, i) => x !== 'rest' && i >= from)
    await undoable('Back to your normal week', () => saveWeek({ ...wp, days, owed, blocked: [], dropped: [], missed, declined: false }, today))
  }

  /** The training / rest switch on Home and Week. */
  const switchDay = async (date: string, to: DayType, pick?: string) => {
    const label = `${formatDay(date)}: ${to === 'rest' ? 'Training → Rest' : 'Rest → Training'}`
    const { plan: wp, i, ti, trained } = await at(date)
    // A day that's over, or that you've trained on, keeps its workout: only its calories change.
    if (date < today || trained.has(i)) {
      const settings = await getSettings()
      return undoable(label, () => setDayType(date, to, defaultDayType(date, settings)))
    }
    if (to === 'rest') {
      if (wp.days[i] === 'rest') return undoable(label, () => saveWeek(wp, today))
      const { plan: next, r } = restOn(wp, i, ti, trained)
      return undoable(label, () => fit(next, r), { detail: moves(r) || undefined })
    }
    const next = trainOn(wp, i, ti, trained, pick)
    if (!next) return setChoose(date)
    await undoable(label, () => saveWeek(next, today), { detail: nameOf(next.days[i]) })
  }

  const when = (week: string) => (week === weekOf(today) ? 'this week' : 'that week')
  const sheets: ReactNode = (
    <>
      {sheet && <WeekSheet week={sheet} today={today} plan={plan} onDay={(d, id) => void put(d, id)} onRest={(d) => void rest(d)} onReset={() => void reset(sheet)} onClose={() => setSheet(null)} />}
      {choose && <ChooseSheet date={choose} plan={plan} onPick={(id) => { setChoose(null); void switchDay(choose, 'training', id) }} onClose={() => setChoose(null)} />}
      {overflow && (
        <OverflowSheet
          names={overflow.r.drop.map(nameOf)} when={when(overflow.plan.week)}
          onSkip={async () => {
            const { plan: p, r } = overflow
            setOverflow(null)
            await undoable(`Skipped ${r.drop.map(nameOf).join(', ')} ${when(p.week)}`, () => saveWeek({ ...p, days: r.days, dropped: [...p.dropped, ...r.drop] }, today))
          }}
          onSelf={async () => {
            const p = overflow.plan
            setOverflow(null)
            const d = p.days.map((x, i) => (p.blocked.includes(i) || p.missed.includes(i) ? 'rest' : x))
            await undoable('Missed days set to rest', () => saveWeek({ ...p, days: d, declined: true }, today))
            setSheet(p.week)
          }}
        />
      )}
    </>
  )
  return { asking: overflow !== null, ask, short, describe, rest, put, switchDay, openWeek: setSheet, sheets }
}
