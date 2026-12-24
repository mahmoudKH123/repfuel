import { useEffect, useRef } from 'react'
import { Logo, LogoDumbbell } from './Logo'
import { PLATE_URL } from './mark'
import { plateReady, settlePlate, turnToPlate } from './plateEngine'

const PEAK = 2010 // top of the press: the dumbbell starts to turn
const REVEAL = 2640 // the page comes in around the landing plate
const END = 2900
const TRACK = 2660 // length of the lift's keyframes
const ease = 'cubic-bezier(0.22, 1, 0.36, 1)'
const drive = 'cubic-bezier(0.38, 0, 0.22, 1)'

/** One Rep. The logo is built and pressed overhead; at the top its dumbbell turns end-on to face you and lands as
 *  Today's plate (turnToPlate, ui/plateEngine.ts, which draws it from the turn on). */
export function Intro({ onLand, onDone }: { onLand: () => void; onDone: () => void }) {
  const slot = useRef<HTMLDivElement>(null)
  const tile = useRef<HTMLDivElement>(null)
  const bar = useRef<HTMLDivElement>(null)
  const word = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const moves: Animation[] = []
    let frame = 0, landed = false
    let observer: ResizeObserver | undefined
    const timeout = window.setTimeout(onDone, 5200)
    const run = (el: Element, frames: Keyframe[], duration: number, delay = 0) => {
      const move = el.animate(frames, { duration, delay, fill: 'both' })
      moves.push(move)
      return move
    }

    // The logo's picture is ready before the first frame. If it can't load, the dumbbell still plays.
    let drawn = false
    const picture = new Image()
    picture.src = PLATE_URL
    picture.decode().catch(() => {}).finally(() => { drawn = true })

    // Today mounts after the local database is ready, and its plate is drawn once before it's needed.
    const start = () => {
      if (!drawn || !plateReady() || !slot.current || !tile.current || !bar.current || !word.current) {
        frame = requestAnimationFrame(start)
        return
      }
      const rise = (a: DOMRect) => Math.min(a.height * 0.33, a.top * 0.55)
      const layout = () => {
        const a = slot.current!.getBoundingClientRect(), up = rise(a)
        const pose = (y: number, scale: number) => `translateY(${y}px) scale(${scale})`
        // Core opens wide, two sets of plates seat with a short recoil,
        // then the assembled mark loads into a single press.
        const beat = (ms: number, y: number, scale: number, easing = drive): Keyframe =>
          ({ transform: pose(y, scale), opacity: 1, offset: ms / TRACK, easing })
        const lift = [
          beat(0, 0, 1.24), beat(720, 0, 1.24, ease), beat(1070, 0, 1, 'ease-in'),
          beat(1140, 3, 0.988, ease), beat(1230, 0, 1, 'ease-in'),
          beat(1290, 4, 0.98, ease), beat(1430, 0, 1), beat(1530, 0, 1),
          beat(1680, 11, 0.99, 'cubic-bezier(0.45, 0, 0.18, 1)'),
          beat(PEAK, -up, 1, 'cubic-bezier(0.42, 0, 0.16, 1)'),
        ]
        const gone = { transform: pose(-up - 24, 0.66), opacity: 0 }
        const top = pose(-up, 1)
        // Up close on the plate's steel, then pulling back.
        const zoom = Math.max(innerWidth, innerHeight) / a.width
        return {
          tile: [...lift, { ...gone, offset: 2360 / TRACK }, gone],
          // Stays a few frames under the plate engine's own dumbbell, so there is never a gap between the two.
          bar: [...lift, { transform: top, opacity: 1, offset: (PEAK + 50) / TRACK }, { transform: top, opacity: 0, offset: (PEAK + 110) / TRACK }, { transform: top, opacity: 0 }],
          camera: [
            { transform: `translate(12%, 28%) rotate(-26deg) scale(${zoom * 3.15})`, easing: 'cubic-bezier(0.28, 0.04, 0.72, 0.45)' },
            { transform: `translate(-5%, 15%) rotate(-12deg) scale(${zoom * 1.33})`, offset: 0.4, easing: 'cubic-bezier(0.22, 0.62, 0.18, 1)' },
            { transform: 'translate(0%, 0%) rotate(0deg) scale(1)' },
          ],
        }
      }
      const frames = layout()
      const mark = run(tile.current, frames.tile, TRACK)
      const press = run(bar.current, frames.bar, TRACK)
      const camera = run(tile.current.querySelector('.intro-camera')!, frames.camera, 1010)
      run(word.current, [
        { opacity: 0, transform: 'translateY(36%) scale(0.92)', clipPath: 'inset(0 0 100% 0)', easing: ease },
        { opacity: 1, transform: 'none', clipPath: 'inset(0 0 0% 0)', offset: 0.38 },
        { opacity: 1, transform: 'none', clipPath: 'inset(0 0 0% 0)', offset: 0.73, easing: 'ease-in' },
        { opacity: 0, transform: 'translateY(-30%) scale(0.94)', clipPath: 'inset(100% 0 0% 0)' },
      ], 930, 1010)
      // A viewport change mid-press moves the logo without restarting it.
      observer = new ResizeObserver(() => {
        const next = layout()
        for (const [move, k] of [[camera, next.camera], [mark, next.tile], [press, next.bar]] as const) {
          if (move.effect instanceof KeyframeEffect) move.effect.setKeyframes(k)
        }
      })
      observer.observe(slot.current.parentElement!)
      const root = document.documentElement
      root.dataset.intro = 'lift'
      // The lift's own clock, so a launch in the background can't land out of step.
      const begun = performance.now() - Number(press.currentTime ?? 0)
      const sync = () => {
        const t = Math.max(Number(press.currentTime ?? 0), performance.now() - begun)
        if (t >= PEAK && root.dataset.intro === 'lift') {
          root.dataset.intro = 'turn'
          // Logo grid 1024 across, dumbbell centred at (512, 770).
          const a = slot.current!.getBoundingClientRect(), unit = a.width / 1024
          turnToPlate(a.left + a.width / 2, a.top + 770 * unit - rise(a), unit)
        }
        if (t >= REVEAL && root.dataset.intro === 'turn') {
          revealToday()
          onLand()
        }
        if (t >= END) { landed = true; onDone() } else frame = requestAnimationFrame(sync)
      }
      frame = requestAnimationFrame(sync)
    }
    frame = requestAnimationFrame(start)
    const motion = matchMedia('(prefers-reduced-motion: reduce)')
    motion.addEventListener('change', onDone)
    return () => {
      window.clearTimeout(timeout)
      observer?.disconnect()
      cancelAnimationFrame(frame)
      moves.forEach((move) => move.cancel())
      motion.removeEventListener('change', onDone)
      if (!landed) settlePlate()
    }
  }, [onLand, onDone])

  return (
    <>
      <div className="intro" aria-hidden="true">
        <div className="intro-slot" ref={slot}>
          <div className="intro-tile" ref={tile}><Logo /></div>
          <div className="intro-bar" ref={bar}><LogoDumbbell /></div>
        </div>
        <div className="intro-word" ref={word}>RepFuel</div>
      </div>
      <div className="intro-skip" aria-hidden="true" onPointerDown={onDone} />
    </>
  )
}

/** The page comes in around the plate; the big word drops in by itself (ui/DayWord.tsx).
 *  Individual translate leaves the tab bar's centring transform intact. */
function revealToday() {
  // The page is on screen from here on, so its own fade-in (.screen, index.css) must not play again when the intro ends.
  const page = document.querySelector<HTMLElement>('.screen')
  if (page) page.style.animationDuration = '0s'
  const enter = (selector: string, y: number, delay: number) => {
    document.querySelectorAll(selector).forEach((el) => el.animate([
      { opacity: 0, translate: `0 ${y}px` }, { opacity: 1, translate: '0 0' },
    ], { duration: 520, delay, easing: ease, fill: 'backwards' }))
  }
  enter('.hm .td-report, .hm-kick', -8, 60)
  enter('.hm-day, .hm-word svg', -8, 120)
  enter('.hm-water', 14, 80)
  enter('.hm .dayview, .hm .hm-week', 14, 150)
  enter('.app > .tabs', 16, 200)
}
