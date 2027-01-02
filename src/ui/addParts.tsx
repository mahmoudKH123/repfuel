import { useState, type CSSProperties, type ReactNode } from 'react'
import { createPortal, flushSync } from 'react-dom'
import { db } from '../db/db'
import { haptic } from './haptic'
import { saveFood } from '../db/repo'
import type { Macros } from '../db/types'
import type { SourceType } from '../logic/meal'
import { STEP, unitName, type AmountUnit } from '../logic/units'
import { GlyphMinus, GlyphPlus } from './icons'
import { onTapUp } from './tap'
import { NUM } from './keys'

/* Parts shared by the Add food pages: Add food, Describe, New food and a food's own page. */

export const k = (v: number) => Math.round(v).toLocaleString('en-US')

/** Small line under an "Added" undo: calories left (or over) for the day after this item. */
export const leftAfter = (target: number, eaten: number, added: number) => {
  const left = target - eaten - added
  return `${k(Math.abs(left))} kcal ${left < 0 ? 'over' : 'left'}`
}

/** Shortens long names for the undo pill ("McDonald's medium vanilla milkshake" -> "McDonald's medium…"). */
export const short = (name: string) => (name.length > 22 ? name.slice(0, 20).trimEnd() + '…' : name)

export const lessMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

/** The day a food goes into: what's eaten already and the target. */
export interface Day { eaten: Macros; target: Macros }
/** The same in letters, where the − and + leave no room for the words: "P 70  C 164  F 60" */
export const macroLetters = (m: Omit<Macros, 'kcal'>) => `P ${k(m.protein)}\u2002C ${k(m.carbs)}\u2002F ${k(m.fat)}`
/** "70 protein, 164 carbs, 60 fat" */
export const macroWords = (m: Omit<Macros, 'kcal'>) => `${k(m.protein)} protein, ${k(m.carbs)} carbs, ${k(m.fat)} fat`

/** Moves between the Add food pages. The new page fades in on a background that stays: iOS's own page change (a view transition)
    showed both pages on top of each other, and the start of a landing food once more when it ended.
    toTitle: to the page with the big title. plated: that page has the plate; to one without it, the old page fades out first. */
export function glide(change: () => void, toTitle = false, plated = false) {
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  if (fading) return
  if (lessMotion() || document.hidden) return change()
  if (plated) return aroundPlate(change, toTitle)
  const old = [...document.querySelectorAll('.addpage > :not(.add-cover), .ap-layer > *, .add-dock, .app > .tabs')]
    .map((el) => el.animate([{ opacity: 0 }], { duration: OUT, easing: 'ease-out', fill: 'forwards' }))
  fading = true
  // All of it has to be gone, however late the phone started; never longer than a moment.
  void Promise.race([Promise.allSettled(old.map((a) => a.finished)), new Promise((r) => window.setTimeout(r, OUT * 3))]).then(() => {
    fading = false
    aroundPlate(change, toTitle, true)
    for (const a of old) a.cancel()
    // The dome comes up in its own place, clear of the numbers next to it.
    document.querySelector('.fa-stand')?.animate([{ transform: 'scale(0.86)' }, { transform: 'none' }], { duration: 320, easing: 'cubic-bezier(0.3, 0, 0.2, 1)' })
  })
}
const OUT = 90
let fading = false

/** The plate and its foods go on by themselves and the rest of the new page fades in round them. */
function aroundPlate(change: () => void, toTitle: boolean, faded = !!document.querySelector('.addpage.fin')) {
  const tabs = () => document.querySelector('.app > .tabs'), had = tabs()?.checkVisibility()
  const button = () => document.querySelector<HTMLElement>('.ap-go .add-go, .add-dock .add-go')
  // Save next to Delete, or a button that has just faded out, is not the same button any more: the new one comes with its page.
  const r = button()?.getBoundingClientRect(), was = r && !faded && Math.abs(r.left + r.width / 2 - window.innerWidth / 2) < 2 ? r : undefined
  around = toTitle
  try { flushSync(change) } finally { around = false }
  const fade = (el: Element) => {
    if (el.matches('.add-cover, .hm-plate, .ap-tray, .lifting .ap-under') || (was && el.matches('.ap-go'))) return
    if (el.querySelector('.hm-plate, .ap-tray')) for (const c of el.children) fade(c)
    else el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' })
  }
  for (const el of document.querySelectorAll('.addpage > *, .ap-layer > *')) fade(el)
  const bar = tabs()
  if (bar && !had) fade(bar)
  // The main button is the same one on both pages: it stays, and only takes its new width.
  const go = button(), dock = go?.closest<HTMLElement>('.add-dock')
  if (!was || !go) return
  if (dock) dock.style.animation = 'none'
  if (go.closest('.fa-dock-row')) return // next to the camera there is no room to come from wider
  const to = go.getBoundingClientRect()
  if (Math.abs(was.width - to.width) > 1) go.animate([{ marginLeft: `${was.left - to.left}px`, width: `${was.width}px` }, { marginLeft: '0px', width: `${to.width}px` }], { duration: 260, easing: 'cubic-bezier(0.3, 0, 0.2, 1)' })
}
let around = false

/** Drawn as part of a page change that ends on a big title: what is on the page is simply there. */
export const gliding = () => around

/** The page's main button, pinned to the bottom of the screen so it's always in reach. */
export function Dock({ className = '', children }: { className?: string; children: ReactNode }) {
  return createPortal(<div className={`add-dock ${className}`}>{children}</div>, document.body)
}

/** What was typed in a number box, as a clean number text: a comma is a dot, nothing but digits and one dot (".5" is "0.5"). */
export const cleanNum = (v: string) => v.replace(',', '.').replace(/[^\d.]/g, '').replace(/(\..*)\./g, '$1').replace(/^0+(?=\d)/, '').replace(/^\./, '0.')

/** The page's one button: flat, cream, the same as Train's. */
export function GoButton({ children, small, form, disabled, onTap }: { children: ReactNode; small?: string; form?: string; disabled?: boolean; onTap?: () => void }) {
  // Counts when the finger lifts: Safari can drop the click while food is landing on the plate. (A keyboard still clicks.)
  const tap = onTapUp(() => { if (disabled) return; haptic('set'); if (form) (document.getElementById(form) as HTMLFormElement).requestSubmit(); else onTap?.() })
  return (
    <button type={form ? 'submit' : 'button'} form={form} className="lf-log add-go" disabled={disabled} {...tap} onClick={(e) => { if (!form) tap.onClick(e); else if (e.detail) e.preventDefault() }}>
      <b>{children}</b>{small && <small>{small}</small>}
    </button>
  )
}

/** An amount you can type; the − and + for it are on the plate. */
export function AmountField({ amount, label, onChange }: { amount: number; label: string; onChange: (v: number) => void }) {
  const [text, setText] = useState(String(amount || ''))
  if (Number(text) !== amount) setText(amount ? String(amount) : '')
  return <input {...NUM} className="fa-type" type="text" value={text} style={{ width: `${Math.max(2, text.length) + 1.4}ch` }} onFocus={(e) => e.currentTarget.select()} onChange={(e) => { const t = cleanNum(e.target.value); setText(t); onChange(Number(t) || 0) }} aria-label={label} />
}

/** Less, the amount (tap to type it), more. */
export function AmountStep({ amount, unit, noun, name, onChange }: { amount: number; unit: AmountUnit; noun: string; name: string; onChange: (v: number) => void }) {
  const [text, setText] = useState(String(amount || ''))
  // Changed from outside (a unit switch, a size chip): show that. "1." while typing stays as typed.
  if (Number(text) !== amount) setText(amount ? String(amount) : '')
  const step = STEP[unit]
  const bump = (d: number) => onChange(Math.max(0, Math.round((amount + d) * 100) / 100))
  return (
    <div className="fa-step">
      <button type="button" onClick={() => bump(-step)} disabled={amount <= step} aria-label={`Less ${name}`}><GlyphMinus /></button>
      <input
        {...NUM} type="text" value={text} style={{ width: `${Math.max(2, text.length) + 1}ch` }}
        onChange={(e) => { const t = cleanNum(e.target.value); setText(t); onChange(Number(t) || 0) }}
        aria-label={`Amount of ${name} in ${unitName(unit, noun)}`}
      />
      <button type="button" onClick={() => bump(step)} aria-label={`More ${name}`}><GlyphPlus /></button>
    </div>
  )
}

export const macroText = (m: Macros) => `${Math.round(m.kcal)} kcal, P ${Math.round(m.protein)} g, C ${Math.round(m.carbs)} g, F ${Math.round(m.fat)} g`

const SOURCE_LABEL: Record<SourceType, string> = {
  restaurant: 'Restaurant menu', brand: 'Brand site', database: 'Nutrition database', label: 'Pack label', user: 'Your numbers', estimate: 'Estimate', other: 'Web page',
}

/** Small line icon per source type (flat, 1.8 stroke, same family as the rest of the app). */
function SourceIcon({ type }: { type: SourceType }) {
  const d: Record<SourceType, ReactNode> = {
    restaurant: <><path d="M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10" /><path d="M17 21V3c-2 1.5-3 4-3 7v3h3" /></>,
    brand: <><path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9z" /><circle cx="7.5" cy="7.5" r="1.3" /></>,
    database: <><ellipse cx="12" cy="5.5" rx="7" ry="2.5" /><path d="M5 5.5v13c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5v-13M5 12c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5" /></>,
    label: <><rect x="5" y="3" width="14" height="18" rx="2" /><path d="M8.5 8h7M8.5 12h7M8.5 16h4" /></>,
    user: <><circle cx="12" cy="8" r="3.5" /><path d="M5 20c1-3.6 3.8-5.5 7-5.5s6 1.9 7 5.5" /></>,
    estimate: <><path d="M5 9.5c2.3-2 4.7-2 7 0s4.7 2 7 0M5 15c2.3-2 4.7-2 7 0s4.7 2 7 0" /></>,
    other: <><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.5 2.6 3.7 5.6 3.7 9s-1.2 6.4-3.7 9c-2.5-2.6-3.7-5.6-3.7-9S9.5 5.6 12 3z" /></>,
  }
  return <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d[type]}</svg>
}

/** Where the numbers came from: type icon + label + site (a link to the exact page when known), and what was used on a second, quieter line. */
export function SourceLine({ type, site, url, note }: { type: SourceType; site?: string; url?: string; note?: string }) {
  const where = type === 'estimate' ? 'no source found' : type === 'user' || type === 'label' ? '' : site
  const head = (
    <>
      <SourceIcon type={type} />
      <span className="src-kind">{SOURCE_LABEL[type]}</span>
      {where && <span className="src-site">· {where}</span>}
      {url && <svg className="src-go" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>}
    </>
  )
  return (
    <div className={`src compact${type === 'estimate' ? ' est' : ''}`}>
      {url ? <a className="src-head" href={url} target="_blank" rel="noopener noreferrer" aria-label={`${SOURCE_LABEL[type]}, ${site ?? ''}: open the page`}>{head}</a> : <span className="src-head">{head}</span>}
      {note && <span className="src-note">{note}</span>}
    </div>
  )
}

/** The units an amount can be in, as the app's sliding switch. */
export function UnitSwitch<T extends string>({ options, value, label, onChange }: { options: { value: T; label: string }[]; value: T; label: string; onChange: (v: T) => void }) {
  return (
    <div className="unit-seg" role="radiogroup" aria-label={label} style={{ '--n': options.length, '--i': Math.max(0, options.findIndex((o) => o.value === value)) } as CSSProperties}>
      <span className="unit-thumb" aria-hidden="true" />
      {options.map((o) => <button type="button" role="radio" key={o.value} aria-checked={o.value === value} onClick={() => onChange(o.value)}>{o.label}</button>)}
    </div>
  )
}

/** On/off line with the iOS-style switch. */
export function SwitchLine({ label, note, on, onChange }: { label: string; note?: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="fa-line">
      <span>{label}{note && <small>{note}</small>}</span>
      <input type="checkbox" role="switch" className="fa-switch" checked={on} onChange={(e) => { haptic(e.target.checked ? 'on' : 'off'); onChange(e.target.checked) }} />
    </label>
  )
}

/** Saves a new food, unless an identical one (same name, serving and numbers) is already saved: then that one is used,
 *  so adding the same AI result twice doesn't leave two copies in Your foods. */
export async function saveNew(f: Parameters<typeof saveFood>[0]): Promise<number> {
  const name = f.name.trim().toLowerCase()
  const same = await db.foods.where('archived').equals(0).filter((x) => x.name.trim().toLowerCase() === name && x.unit === f.unit
    && x.baseAmount === f.baseAmount && x.kcal === f.kcal && x.protein === f.protein && x.carbs === f.carbs && x.fat === f.fat).first()
  return same?.id ?? saveFood(f)
}

export const IconCamera = () => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 8h3l1.5-2.5h7L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z" /><circle cx="12" cy="13" r="3.5" /></svg>
)
