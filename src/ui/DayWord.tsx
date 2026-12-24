import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { afterIntro, introRunning } from './introGate'

const Letters = ({ word, className }: { word: string; className: string }) => (
  <span className={className}>
    {[...word].map((c, i) => <u key={i} style={{ '--i': i } as CSSProperties}>{c}</u>)}
  </span>
)

/** Today's big word, and the training / rest switch: tap it and the old word's letters fall away while the new ones drop
 *  in one by one, solid for a workout, an outline for rest. */
export function DayWord({ word, rest, onToggle }: { word: string; rest: boolean; onToggle: () => void }) {
  const [shown, setShown] = useState<{ word: string; rest: boolean; old?: { word: string; rest: boolean }; n: number }>({ word, rest, n: 0 })
  if (shown.word !== word || shown.rest !== rest) setShown({ word, rest, old: { word: shown.word, rest: shown.rest }, n: shown.n + 1 })
  // On launch the letters wait for the plate to land.
  const [cold] = useState(introRunning)
  const [ready, setReady] = useState(!cold)
  useEffect(() => afterIntro(() => setReady(true)), [])
  const [turns, setTurns] = useState(0)

  // The arrows sit right after the word: when its length changes they glide to their new place.
  const box = useRef<HTMLElement>(null), arrows = useRef<SVGSVGElement>(null), width = useRef(0)
  useLayoutEffect(() => {
    const w = box.current?.offsetWidth ?? 0, dx = width.current - w
    if (width.current && dx && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      arrows.current?.animate([{ translate: `${dx}px 0` }, { translate: '0 0' }], { duration: 480, delay: 170, fill: 'backwards', easing: 'cubic-bezier(0.34, 1.3, 0.64, 1)' })
    }
    width.current = w
  }, [word])

  const size = Math.min(1, 6 / word.length) // a long name of your own still fits beside the day
  return (
    <button type="button" className="hm-word" style={{ '--hm-fit': size } as CSSProperties} onClick={() => { setTurns(turns + 1); onToggle() }} aria-label={`Switch to ${rest ? 'training' : 'rest'} day`}>
      <b ref={box} aria-hidden="true">
        {shown.old && <Letters key={`o${shown.n}`} className={`old${shown.old.rest ? ' rest' : ''}`} word={shown.old.word} />}
        <Letters key={`${shown.n}${ready}`} className={`${ready ? 'in' : 'wait'}${rest ? ' rest' : ''}${cold && !shown.n ? ' cold' : ''}`} word={word} />
      </b>
      <svg ref={arrows} style={{ rotate: `${turns * 180}deg` }} width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7 4L3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7" /></svg>
    </button>
  )
}
