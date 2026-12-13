import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { fmtClock, restLeft } from '../logic/train'
import { haptic } from './haptic'
import type { Rest } from './rest'

/**
 * The one button you need at the gym, pinned above the tabs under your thumb.
 * Ready: "Set 2 of 3 done" (or "Done" when logging whole exercises). Tap it after each set.
 * Resting: the same button shows the countdown, draining as it goes, with +15 beside it; tap it when your next set is
 * done (that ends the rest and starts the next one). When the rest runs out the button pulses "Go" with a buzz.
 */
export function GymDock({ label, sub, rest, onLog, onRest, onRestEnd, flash = null, onFlashEnd }: {
  /** What a tap logs, e.g. "Set 2 of 3" or "Bench press". */
  label: string
  /** Small line under it when ready, e.g. "25 kg × 10". */
  sub?: string
  rest: Rest | null
  onLog: () => void
  onRest: (r: Rest) => void
  onRestEnd: () => void
  /** Superset: the other lift to go straight to, no rest. Shown in green for a moment, then the normal button. */
  flash?: string | null
  onFlashEnd?: () => void
}) {
  const [now, setNow] = useState(() => Date.now())
  const [go, setGo] = useState(false)
  const left = rest ? restLeft(rest.endsAt, now) : 0
  const resting = !!rest && left > 0

  useEffect(() => {
    if (!rest) return
    const tick = () => setNow(Date.now())
    tick()
    const id = window.setInterval(tick, 250)
    document.addEventListener('visibilitychange', tick)
    return () => { window.clearInterval(id); document.removeEventListener('visibilitychange', tick) }
  }, [rest])

  // Rest over: one buzz, the button pulses "Go" for a moment, and the rest clears itself (nothing to tap).
  useEffect(() => {
    if (!rest || left > 0) return
    haptic(200)
    setGo(true)
    onRestEnd()
  }, [rest, left, onRestEnd])
  useEffect(() => {
    if (!go) return
    const t = window.setTimeout(() => setGo(false), 2600)
    return () => window.clearTimeout(t)
  }, [go])

  useEffect(() => {
    if (!flash) return
    const t = window.setTimeout(() => onFlashEnd?.(), 2200)
    return () => window.clearTimeout(t)
  }, [flash]) // eslint-disable-line react-hooks/exhaustive-deps
  const norest = !!flash && !resting

  const add = () => {
    if (!rest) return
    haptic()
    const endsAt = rest.endsAt + 15_000
    onRest({ ...rest, endsAt, total: Math.max(rest.total, Math.ceil((endsAt - Date.now()) / 1000)) })
  }
  const share = resting && rest!.total > 0 ? left / rest!.total : 0

  return createPortal(
    <div className={`gd${resting ? ' resting' : ''}${go ? ' go' : ''}${norest ? ' norest' : ''}`}>
      <button className="gd-main" onClick={() => { haptic(); setGo(false); onLog() }} aria-label={resting ? `Resting, ${fmtClock(left)} left. Tap when ${label} is done` : `${label} done`}>
        <i className="gd-fill" style={{ transform: `scaleX(${share})` }} aria-hidden="true" />
        {resting ? (
          <span className="gd-text">
            <b className="gd-clock" key={left <= 5 ? left : 'n'}>{fmtClock(left)}</b>
            <small>Rest · then {label}</small>
          </span>
        ) : norest ? (
          <span className="gd-text" key="norest">
            <b>No rest · go</b>
            <small>{flash}</small>
          </span>
        ) : (
          <span className="gd-text">
            <b>
              <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
              {go ? `Go · ${label}` : `${label} done`}
            </b>
            {sub && <small>{sub}</small>}
          </span>
        )}
      </button>
      {resting && <button className="gd-add" onClick={add} aria-label="15 seconds more rest">+15</button>}
    </div>,
    document.body,
  )
}
