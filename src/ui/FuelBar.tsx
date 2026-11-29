import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { afterIntro, introRunning } from './introGate'
import { useCountUp } from './motion'
import { hot } from './heat'
import type { Macros } from '../db/types'

/* Today's hero object: the logo's dumbbell, wide. The cell is today's fuel: what you've eaten flows in from the left as
   a liquid with a moving edge (the digits inside fill with it), heating to yellow, orange and red when you go over.
   The plates are the macros, mirrored on both sides from the collar out: protein, carbs, fat. They stay plain until
   you hit that macro's target, then clunk into its colour (blue, orange, pink), like loading a finished set. The lifts
   (training days on Week) are a row of ticks under the bar that clunk into amber as each is done. Drawn on the logo's own grid (640 wide), so the launch intro's dumbbell grows
   straight into it (Intro.tsx). */

export interface Lift { id: string; done: boolean }

const VB_W = 640, VB_H = 220, CY = 110
const CELL = { x: 140, y: 35, w: 360, h: 150 }
const IN = { x: 154, y: 49, w: 332, h: 122 }
const COLLAR = { w: 40, h: 56 }
// Plate thickness and height going outward from the collar (the first two are the logo's plates). A side is never
// longer than the logo's (100): with more lifts the plates get thinner, like real ones.
const THICK = [56, 36, 30, 26, 22, 20], TALL = [220, 150, 128, 112, 100, 90], SIDE = 100
const MAX = THICK.length * 2
// Three plates a side, the same on both: protein next to the collar (the logo's big plate), then carbs, then fat.
const MACROS = ['protein', 'carbs', 'fat'] as const
type MacroKey = typeof MACROS[number]

/* The logo's dumbbell (Logo.tsx, x 192-832, y 670-870) on this bar's grid: x - 192, heights x 1.1 (200 -> 220 tall).
   Used for the launch hand-off, so the bar first shows exactly what the intro's dumbbell landed as. */
const LOGO_PLATE = {
  r: [{ x: 540, w: 56, h: 220 }, { x: 604, w: 36, h: 145.2 }],
  l: [{ x: 44, w: 56, h: 220 }, { x: 0, w: 36, h: 145.2 }],
}
/** Transform that draws plate `p` where and how big the logo's plate `to` is (origin: the plate's own centre). */
function toLogo(p: { x: number; w: number; h: number }, to: { x: number; w: number; h: number }) {
  const dx = to.x + to.w / 2 - (p.x + p.w / 2)
  return `translateX(${dx.toFixed(2)}px) scale(${(to.w / p.w).toFixed(4)}, ${(to.h / p.h).toFixed(4)})`
}

interface Plate { id: string; x: number; y: number; w: number; h: number; side: 'l' | 'r'; n: number }

function load(lifts: Lift[]): Plate[] {
  const sides: Record<'l' | 'r', Lift[]> = { l: [], r: [] }
  lifts.slice(0, MAX).forEach((l, i) => sides[i % 2 ? 'r' : 'l'].push(l))
  const out: Plate[] = []
  for (const side of ['l', 'r'] as const) {
    const list = sides[side], n = list.length, gap = n > 3 ? 5 : 8
    const natural = THICK.slice(0, n).reduce((t, v) => t + v, 0)
    const fit = Math.min(1, (SIDE - gap * (n - 1)) / natural)
    let edge = side === 'l' ? CELL.x - COLLAR.w : CELL.x + CELL.w + COLLAR.w
    list.forEach((l, i) => {
      const w = THICK[i] * fit, h = TALL[i]
      const x = side === 'l' ? edge - w : edge
      out.push({ id: l.id, x, y: CY - h / 2, w, h, side, n: i })
      edge = side === 'l' ? x - gap : x + w + gap
    })
  }
  return out
}

/** The macro plates, three a side, drawn the same on every bar. */
const PLATES = load(MACROS.flatMap((m) => [{ id: m, done: false }, { id: m, done: false }]))
/** Lift plates with no lifts (Train, nothing planned): a plain set, so the sleeve is never empty. */
const PLAIN: Lift[] = [0, 1, 2, 3].map((i) => ({ id: `plain${i}`, done: false }))

/** The lifts each day's bar last showed as done (seeded the first time a day is shown, so opening the app doesn't clunk). */
const seenDone = new Map<string, Set<string>>()

/** Last fuel level shown, so changing day or tab carries the liquid on from where it was. */
const lastLevel = new Map<string, number>()

/** The moving edge of the fuel, drawn every frame straight onto the SVG path and the inked digits' clip. */
function useFuel(ratio: number, start: number, delay: number, scope: string) {
  const charge = useRef<SVGPathElement>(null)
  const ink = useRef<HTMLDivElement>(null)
  const s = useRef({ level: start, to: start, wob: 0 })
  useEffect(() => {
    let t = 0
    const cancel = afterIntro(() => {
      t = window.setTimeout(() => {
        const st = s.current
        if (ratio > st.to + 0.002) st.wob = Math.min(9, 4 + (ratio - st.to) * 30) // a meal went in: the surface surges
        st.to = ratio
        lastLevel.set(scope, ratio)
      }, delay)
    })
    return () => { cancel(); window.clearTimeout(t) }
  }, [ratio, delay, scope])
  useEffect(() => {
    let id = 0
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const frame = (time: number) => {
      const st = s.current
      // A springy rise: fast at first, settling softly.
      st.level = still ? st.to : st.level + (st.to - st.level) * 0.06
      st.wob *= 0.965
      const lv = st.level
      const edge = IN.x + IN.w * lv
      const wave = (y: number) => (still ? 0 : Math.sin(y / 11 + time / 380) * 3.2 + Math.sin(y / 6.5 - time / 240) * st.wob)
      let d = '', clip = 'polygon(0 0, 0 0, 0 100%, 0 100%)'
      if (lv > 0.003) {
        if (lv > 0.997) {
          d = `M${IN.x - 4} ${IN.y - 4}H${IN.x + IN.w + 4}V${IN.y + IN.h + 4}H${IN.x - 4}Z`
          clip = 'none'
        } else {
          const pts: string[] = [], cp: string[] = []
          for (let y = CELL.y; y <= CELL.y + CELL.h; y += 6) {
            const x = edge + wave(y)
            if (y >= IN.y - 6 && y <= IN.y + IN.h + 6) pts.push(`${x.toFixed(1)} ${y}`)
            cp.push(`${(((x - CELL.x) / CELL.w) * 100).toFixed(2)}% ${(((y - CELL.y) / CELL.h) * 100).toFixed(2)}%`)
          }
          d = `M${IN.x - 4} ${IN.y - 6}L${pts.join('L')}L${IN.x - 4} ${IN.y + IN.h + 6}Z`
          clip = `polygon(0 -5%, ${cp.join(', ')}, 0 105%)`
        }
      }
      charge.current?.setAttribute('d', d)
      if (ink.current) ink.current.style.clipPath = clip
      id = requestAnimationFrame(frame)
    }
    id = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(id)
  }, [])
  return { charge, ink }
}

export function FuelBar({ day, eaten, target, macros, lifts, rest, scope = 'today', unit = 'lifts', word = 'kcal', plateMode = 'macros' }: {
  day: string
  eaten: number
  target: number
  /** Eaten and target macros: each macro's plates light up once its target is eaten (macro plates only). */
  macros?: { eaten: Macros; target: Macros }
  lifts: Lift[]
  rest: boolean
  /** Which page's bar this is ('today', 'week'): each remembers its own last number and fuel level. */
  scope?: string
  /** What the plates stand for, read out by screen readers ("lifts" on Today, "training days" on Week). */
  unit?: string
  /** What the number counts ("kcal"; Train: "lifts"), as in "6 lifts left of 9". */
  word?: string
  /** 'macros': three macro plates a side (Today, Week). 'lifts': one plate per lift, amber when done (Train). */
  plateMode?: 'macros' | 'lifts'
}) {
  // Straight out of the launch intro the bar starts as the logo's dumbbell left it: 2 plates a side, 75% charged.
  const [fromLogo] = useState(() => scope === 'today' && introRunning())
  const [ready, setReady] = useState(false)
  useEffect(() => afterIntro(() => requestAnimationFrame(() => setReady(true))), [])
  // Hand-off phases: 'logo' = drawn exactly as the logo's dumbbell lands (same cell, solid plates, 2 a side), then
  // 'morph' = everything eases from there into today's bar together, then 'off' (transitions back to normal).
  const [phase, setPhase] = useState<'logo' | 'morph' | 'off'>(fromLogo ? 'logo' : 'off')
  useEffect(() => {
    if (!ready || phase !== 'logo') return
    let id = requestAnimationFrame(() => { id = requestAnimationFrame(() => setPhase('morph')) })
    return () => cancelAnimationFrame(id)
  }, [ready, phase])
  useEffect(() => {
    if (phase !== 'morph') return
    const t = window.setTimeout(() => setPhase('off'), 1400)
    return () => window.clearTimeout(t)
  }, [phase])

  const left = target - eaten
  const over = left < 0
  const ratio = target > 0 ? Math.min(1, Math.max(0, eaten / target)) : 0
  const shown = useCountUp(Math.abs(left), 1100, fromLogo ? 250 : 380, `${scope}-left`)
  // A macro's plates light up in its colour once you've eaten its target.
  const lit = macros && plateMode === 'macros' ? MACROS.filter((m) => macros.target[m] > 0 && macros.eaten[m] >= macros.target[m]) : []
  const { charge, ink } = useFuel(ratio, fromLogo ? 0.75 : lastLevel.get(scope) ?? 0, fromLogo ? 120 : 420, scope)
  const fuel = over ? hot(eaten / target - 1) : undefined

  // The plates are always the three macros, so the bar is never an empty sleeve (rest day, or a training day with no
  // workout planned). The lift ticks only show when there are lifts.
  const plain = rest || lifts.length === 0
  const liftPlates = plateMode === 'lifts'
  const plates = liftPlates ? load(lifts.length ? lifts : PLAIN) : PLATES
  const doneCount = lifts.filter((l) => l.done).length

  // A lift finished (you tick them in Train) or a macro target reached since this bar was last on screen: once the bar
  // has built, that tick or those plates clunk in and the bar takes the hit.
  const [hit, setHit] = useState<{ ids: string[]; at: number }>({ ids: [], at: 0 })
  const doneKey = [...lifts.filter((l) => l.done).map((l) => l.id), ...lit.map((m) => `m-${m}`)].join(',')
  useEffect(() => {
    if (!ready) return
    const now = new Set(doneKey ? doneKey.split(',') : [])
    const before = seenDone.get(day)
    const fresh = before ? [...now].filter((id) => !before.has(id)) : []
    if (!fresh.length) { seenDone.set(day, now); return }
    // Remembered only once it has played, so a re-render in between doesn't swallow it.
    const t = window.setTimeout(() => {
      seenDone.set(day, now)
      firstHit.current = true
      setHit({ ids: fresh, at: performance.now() })
    }, firstHit.current ? 0 : 950)
    return () => window.clearTimeout(t)
  }, [doneKey, ready, day])
  const firstHit = useRef(false)
  const freshLifts = hit.ids.filter((id) => !id.startsWith('m-')).length

  // The hit: a short, heavy jolt, like a plate slammed onto the sleeve.
  const bar = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!hit.at || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    bar.current?.animate([
      { transform: 'none' }, { transform: 'translateY(3px) scale(1.012, 0.985)', offset: 0.18 },
      { transform: 'translateY(-1.5px)', offset: 0.45 }, { transform: 'none' },
    ], { duration: 420, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' })
  }, [hit.at])

  const num = `${over ? '+' : ''}${Math.round(shown).toLocaleString('en-US')}`
  // Over: the number is how far past (with a +), and the goal is named, so it can't read as "over of".
  const cap = over
    ? <><b>{word} over</b> · goal {Math.round(target).toLocaleString('en-US')}</>
    : <><b>{word} left</b> of {Math.round(target).toLocaleString('en-US')}</>

  return (
      <div
        ref={bar}
        className={`fb${over ? ' over' : ''}${over && eaten / target - 1 >= 0.15 ? ' hot' : ''}${ready ? ' fb-in' : ''}${fromLogo ? ' fb-handoff' : ''}${phase === 'logo' ? ' fb-logo' : phase === 'morph' ? ' fb-morph' : ''}`}
        role="img"
        aria-label={`${Math.round(Math.abs(left)).toLocaleString('en-US')} kcal ${over ? 'over' : 'left'} of ${Math.round(target).toLocaleString('en-US')}${plain ? '' : `. ${doneCount} of ${lifts.length} ${unit} done`}`}
      >
        <svg className="fb-bar" viewBox={`0 0 ${VB_W} ${VB_H}`} aria-hidden="true">
          <defs>
            <linearGradient id="fb-ch" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" style={{ stopColor: 'var(--logo-ch2)' }} />
              <stop offset="1" style={{ stopColor: 'var(--logo-ch1)' }} />
            </linearGradient>
            <linearGradient id="fb-sh" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" stopColor="#fff" stopOpacity="0" />
              <stop offset="0.5" stopColor="#fff" stopOpacity="0.55" />
              <stop offset="1" stopColor="#fff" stopOpacity="0" />
            </linearGradient>
            <clipPath id="fb-clip"><rect x={IN.x} y={IN.y} width={IN.w} height={IN.h} rx={IN.h / 2} /></clipPath>
          </defs>
          <rect className="fb-collar l" x={CELL.x - COLLAR.w} y={CY - COLLAR.h / 2} width={COLLAR.w} height={COLLAR.h} rx={10} />
          <rect className="fb-collar r" x={CELL.x + CELL.w} y={CY - COLLAR.h / 2} width={COLLAR.w} height={COLLAR.h} rx={10} />
          {plates.map((p) => {
            const m = p.id as MacroKey
            // Lift plates fill in loading order, whichever lifts you did: collar outwards, left then right, so both
            // sides stay mirrored (5 of 9 done = the inner plates on both sides plus the next one on the left).
            const order = p.n * 2 + (p.side === 'r' ? 1 : 0)
            const done = order < doneCount
            const kind = liftPlates ? (done ? ' done' : '') : ` ${m}${lit.includes(m) ? ' lit' : ''}`
            const clunk = liftPlates ? done && order >= doneCount - freshLifts : hit.ids.includes(`m-${m}`)
            return (
              <rect
                key={p.id + p.side}
                className={`fb-plate ${p.side}${kind}${p.n < 2 ? ' logo' : ''}${clunk ? ' clunk' : ''}`}
                x={p.x} y={p.y} width={p.w} height={p.h} rx={Math.min(14, p.w / 2.4)}
                style={{ '--d': `${(0.08 + p.n * 0.085 + (p.side === 'r' ? 0.04 : 0)).toFixed(3)}s`, '--m': fromLogo && p.n < 2 ? toLogo(p, LOGO_PLATE[p.side][p.n]) : undefined } as CSSProperties}
              />
            )
          })}
          <g className="fb-core">
            <rect className="fb-cell" x={CELL.x} y={CELL.y} width={CELL.w} height={CELL.h} rx={CELL.h / 2} />
            <g clipPath="url(#fb-clip)">
              <path ref={charge} className="fb-charge" style={fuel ? { fill: fuel } : undefined} />
              <rect className="fb-sheen" x={IN.x - 120} y={IN.y} width={120} height={IN.h} fill="url(#fb-sh)" />
            </g>
          </g>
        </svg>
        {/* The numbers sit over the cell twice: plain, and inked where the fuel has reached. */}
        <div className="fb-read" aria-hidden="true">
          <div className="fb-txt"><span className="fb-num">{num}</span><span className="fb-cap">{cap}</span></div>
          <div className="fb-txt fb-ink" ref={ink}><span className="fb-num">{num}</span><span className="fb-cap">{cap}</span></div>
        </div>
        {/* One tick per lift (Week: per training day), amber once done; a freshly done one clunks in. */}
        {!plain && !liftPlates && (
          <div className="fb-lifts" aria-hidden="true">
            {lifts.map((l, i) => (
              <i key={l.id} className={`${i < doneCount ? 'done' : ''}${i < doneCount && i >= doneCount - freshLifts ? ' clunk' : ''}`} style={{ '--d': `${(0.5 + i * 0.05).toFixed(2)}s` } as CSSProperties} />
            ))}
          </div>
        )}
      </div>
  )
}
