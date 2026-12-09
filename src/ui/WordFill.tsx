import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { afterIntro } from './introGate'

/* Train's hero word as a tank: the day's word is outlined, and the same liquid as Today's dumbbell rises inside the
   letters as lifts get done (springy rise, a moving surface that surges when a lift goes in, a sheen once on open).
   Drawn in one SVG so the outline and the liquid share the exact same letters: no gaps at curves. */

/** Last level each word showed, so switching day or tab carries the liquid on from where it was. */
const lastLevel = new Map<string, number>()

// Where the letters sit, as a share of the font size (SF Pro heavy): baseline at 0, cap tops (with overshoot) above.
const TOP = -0.745
const BOT = 0.02

export function WordFill({ word, ratio, size, id, full }: { word: string; ratio: number; size: number; id: string; full: boolean }) {
  const text = useRef<SVGTextElement>(null)
  const liquid = useRef<SVGPathElement>(null)
  const [box, setBox] = useState<{ x: number; w: number } | null>(null)
  const fs = 100 // drawing units; the SVG is scaled to `size` px on screen
  const s = useRef({ level: lastLevel.get(id) ?? 0, to: lastLevel.get(id) ?? 0, wob: 0 })

  // Measure the word once the font is ready, so the SVG is exactly as wide as the letters.
  useLayoutEffect(() => {
    let live = true
    const measure = () => {
      const b = text.current?.getBBox()
      if (live && b && b.width > 0) setBox({ x: b.x, w: b.width })
    }
    measure()
    void document.fonts?.ready.then(measure)
    return () => { live = false }
  }, [word])

  // A new level: after a beat, the liquid heads there; a rise makes the surface surge.
  useEffect(() => {
    let t = 0
    const cancel = afterIntro(() => {
      t = window.setTimeout(() => {
        const st = s.current
        if (ratio > st.to + 0.002) st.wob = Math.min(9, 4 + (ratio - st.to) * 30)
        st.to = ratio
        lastLevel.set(id, ratio)
      }, 250)
    })
    return () => { cancel(); window.clearTimeout(t) }
  }, [ratio, id])

  // Every frame: the springy level and the moving surface, written straight onto the path.
  useEffect(() => {
    if (!box) return
    let raf = 0
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const x0 = box.x - 6, x1 = box.x + box.w + 6
    const top = TOP * fs, bot = BOT * fs
    const frame = (time: number) => {
      const st = s.current
      st.level = still ? st.to : st.level + (st.to - st.level) * 0.06
      st.wob *= 0.965
      const lv = st.level
      let d = ''
      if (lv > 0.003) {
        if (lv > 0.997) d = `M${x0} ${top - 10}H${x1}V${bot + 10}H${x0}Z`
        else {
          const y = bot - (bot - top) * lv
          const wave = (x: number) => (still ? 0 : Math.sin(x / 11 + time / 380) * 2.2 + Math.sin(x / 6.5 - time / 240) * st.wob * 0.7)
          const pts: string[] = []
          for (let x = x0; x <= x1 + 4; x += 4) pts.push(`${x.toFixed(1)} ${(y + wave(x)).toFixed(1)}`)
          d = `M${x0} ${bot + 10}L${pts.join('L')}L${x1 + 4} ${bot + 10}Z`
        }
      }
      liquid.current?.setAttribute('d', d)
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [box])

  const vbY = (TOP - 0.03) * fs, vbH = (BOT - TOP + 0.06) * fs
  const w = box ? box.w + 4 : fs * word.length * 0.7
  const x = box ? box.x - 2 : 0
  const clip = `wf-clip-${id}`, grad = `wf-grad-${id}`, sheen = `wf-sh-${id}`
  return (
    <svg
      className={`wf${full ? ' full' : ''}${box ? ' ready' : ''}`}
      viewBox={`${x} ${vbY} ${w} ${vbH}`}
      style={{ height: (vbH / fs) * size, width: (w / fs) * size }}
      aria-hidden="true"
    >
      <defs>
        <clipPath id={clip}><text x="0" y="0" className="wf-glyphs" fontSize={fs}>{word}</text></clipPath>
        <linearGradient id={grad} x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" style={{ stopColor: 'var(--logo-ch2)' }} />
          <stop offset="1" style={{ stopColor: 'var(--logo-ch1)' }} />
        </linearGradient>
        <linearGradient id={sheen} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#fff" stopOpacity="0" />
          <stop offset="0.5" stopColor="#fff" stopOpacity="0.5" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <g clipPath={`url(#${clip})`}>
        <rect className="wf-tank" x={x} y={vbY} width={w} height={vbH} />
        <path ref={liquid} fill={`url(#${grad})`} />
        <rect className="wf-sheen" x={x - 60} y={vbY} width={60} height={vbH} fill={`url(#${sheen})`} style={{ "--run": `${w + 60}px` } as CSSProperties} />
      </g>
      <text ref={text} x="0" y="0" className="wf-glyphs wf-line" fontSize={fs}>{word}</text>
    </svg>
  )
}
