import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { fitMissed } from '../db/repo'
import { addDays } from '../logic/dates'
import { weekOf } from '../logic/schedule'
import { afterIntro } from './introGate'
import { useWeekPlan } from './weekPlan'

/**
 * A workout you missed moves to the days left as soon as the app opens (or a new day starts), so every page shows the
 * same day. A short message says where it went. When the days left are full it asks what to skip, only where `canAsk`.
 */
export function Missed({ today, canAsk }: { today: string; canAsk: boolean }) {
  const week = weekOf(today)
  const plan = useLiveQuery(() => db.plan.orderBy('order').toArray(), [])
  const wp = useLiveQuery(() => db.weeks.get(week), [week])
  const sessions = useLiveQuery(() => db.sessions.where('date').between(week, addDays(week, 6), true, true).toArray(), [week])
  const { asking, ask, describe, short, sheets } = useWeekPlan(today, plan)
  const [toast, setToast] = useState<string | null>(null)
  useEffect(() => {
    if (!toast) return
    const t = window.setTimeout(() => setToast(null), 3800)
    return () => window.clearTimeout(t)
  }, [toast])

  const loaded = !!plan && !!sessions
  useEffect(() => {
    if (!loaded || asking) return
    let off = false, cancel = () => {}
    void fitMissed(today).then((m) => {
      if (!m) return
      // The opening animation finishes first, and Home is seen for a moment.
      if (!m.r.drop.length) afterIntro(() => setToast(`Missed ${m.missed.map(short).join(', ')} · ${describe(m.r)}`), 1300)
      else if (canAsk && !off) cancel = afterIntro(() => ask(m.plan, m.r), 1300)
    })
    return () => { off = true; cancel() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, wp, sessions, today, canAsk])

  return <>{sheets}{toast && createPortal(<div className="tr-toast" role="status">{toast}</div>, document.body)}</>
}
