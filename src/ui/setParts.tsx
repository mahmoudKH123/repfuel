import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { onTapUp, useHold } from './tap'
import { haptic } from './haptic'
import { GlyphMinus, GlyphPlus } from './icons'

/* The small parts every Settings page is made of. */

/** Calories and grams are whole numbers. Every number pad has a dot, so a dot (or a pasted 150.5) rounds instead of
 *  running the digits together. */
export const whole = (v: string) => Math.round(parseFloat(v.replace(/[^\d.]/g, ''))) || 0

/** The two sides of the plate: tap the other word and the plate turns over. */
export function Sides<T extends string>({ sides, value, onChange }: { sides: { id: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="sx-sides" role="tablist">
      {sides.map((s) => <button key={s.id} type="button" role="tab" aria-selected={s.id === value} {...onTapUp(() => { if (s.id !== value) { haptic(); onChange(s.id) } })}>{s.label}</button>)}
    </div>
  )
}

/** The page's button, under your thumb. It comes up when there is something to do. */
export function Go({ show = true, side, onGo, children }: { show?: boolean; side?: ReactNode; onGo: () => void; children: ReactNode }) {
  // On top of the page (as on Train): inside it, the toolbar's fade would cover it.
  return createPortal(
    <div className={`lf-dock sx-dock${show ? '' : ' off'}`} inert={!show}>
      <button type="button" className="lf-log" {...onTapUp(() => { if (show) onGo() })}><b>{children}</b></button>
      {side}
    </div>, document.body,
  )
}

export function Step({ label, note, words, value, min, max = Infinity, step = 1, show, onChange }: { label: string; note?: string; words?: boolean; value: number; min: number; max?: number; step?: number; show?: (n: number) => string; onChange: (n: number) => void }) {
  const hold = useHold((by) => { const n = Math.min(max, Math.max(min, value + by * step)); if (n !== value) { haptic('tick'); onChange(n) } })
  return (
    <div className="fa-line">
      <span>{label}{note && <small>{note}</small>}</span>
      <span className="fa-step">
        <button type="button" disabled={value <= min} aria-label={`Less ${label}`} {...hold(-1)}><GlyphMinus /></button>
        <b className={words ? 'sx-num words' : 'sx-num'}>{show ? show(value) : value}</b>
        <button type="button" disabled={value >= max} aria-label={`More ${label}`} {...hold(1)}><GlyphPlus /></button>
      </span>
    </div>
  )
}

export function Choice<T extends string>({ label, options, value, onChange }: { label: string; options: { id: T; label: string }[]; value?: T; onChange: (v: T) => void }) {
  return (
    <div className="fa-line">
      <span>{label}</span>
      <span className="sx-either" role="radiogroup" aria-label={label}>
        {options.map((o) => <button key={o.id} type="button" role="radio" aria-checked={o.id === value} {...onTapUp(() => { if (o.id !== value) onChange(o.id) })}>{o.label}</button>)}
      </span>
    </div>
  )
}

export const Chev = () => <svg className="lf-chev" width="9" height="14" viewBox="0 0 8 13" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M1.5 1.5l5 5-5 5" /></svg>
