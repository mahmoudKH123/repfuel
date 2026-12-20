import { useEffect, useRef } from 'react'
import { Logo } from './Logo'

const PEAK = 2010
const LAND = 2660
const ease = 'cubic-bezier(0.22, 1, 0.36, 1)'
const drive = 'cubic-bezier(0.38, 0, 0.22, 1)'

/** One Rep. The only dumbbell on screen is Today's live SVG. The tile is behind
 * the scroller, with its bottom slot open for the bar. Both lift about that slot. */
export function Intro({ onLand, onDone }: { onLand: () => void; onDone: () => void }) {
  const tile = useRef<HTMLDivElement>(null)
  const word = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const moves: Animation[] = []
    let frame = 0
    let observer: ResizeObserver | undefined
    const timeout = window.setTimeout(onDone, 4800)
    const run = (el: Element, frames: Keyframe[], duration: number, delay = 0) => {
      const move = el.animate(frames, { duration, delay, fill: 'both' })
      moves.push(move)
      return move
    }

    // Today mounts after the local database is ready. Measure the real destination,
    // including any report/backup reminders and the safe area, before exposing it.
    const start = () => {
      const bar = document.querySelector<SVGSVGElement>('.td .fb-handoff .fb-bar')
      if (!bar || !tile.current || !word.current || !bar.clientWidth) {
        frame = requestAnimationFrame(start)
        return
      }
      const slot = tile.current.parentElement!
      const target = bar.parentElement!
      // Measure stationary parents. A viewport change or a late reminder can
      // move the destination mid-press without restarting the animation.
      const layout = () => {
        const a = slot.getBoundingClientRect()
        const b = target.getBoundingClientRect()
        const height = b.width * 220 / 640 // exclude optional lift ticks below the SVG
        // Logo grid 1024², dumbbell centred at (512, 770), size 640 × 200.
        const unit = a.width / 1024
        const dx = a.left + a.width / 2 - (b.left + b.width / 2)
        const dy = a.top + 770 * unit - (b.top + height / 2)
        const sx = 640 * unit / b.width, sy = 200 * unit / height
        const rise = Math.min(a.height * 0.33, a.top * 0.55)
        const lift = (live: boolean): Keyframe[] => {
          const pose = (y: number, scale: number) => live
            ? `translate(${dx}px, ${dy + y}px) scale(${sx * scale}, ${sy * scale})`
            : `translateY(${y}px) scale(${scale})`
          // Core opens wide, two sets of plates seat with a short recoil,
          // then the assembled mark loads into a single press.
          const beat = (ms: number, y: number, scale: number, easing = drive) =>
            ({ transform: pose(y, scale), opacity: 1, offset: ms / LAND, easing })
          return [
            beat(0, 0, 1.24), beat(720, 0, 1.24, ease), beat(1070, 0, 1, 'ease-in'),
            beat(1140, 3, 0.988, ease), beat(1230, 0, 1, 'ease-in'),
            beat(1290, 4, 0.98, ease), beat(1430, 0, 1), beat(1530, 0, 1),
            beat(1680, 11, 0.99, 'cubic-bezier(0.45, 0, 0.18, 1)'),
            beat(PEAK, -rise, 1, 'cubic-bezier(0.42, 0, 0.16, 1)'),
            ...(live ? [] : [{ transform: pose(-rise - 24, 0.66), opacity: 0, offset: 2360 / LAND }]),
            { transform: live ? 'translate(0px, 0px) scale(1, 1)' : pose(-rise - 24, 0.66), opacity: live ? 1 : 0 },
          ]
        }
        // Look through the counter of the R before pulling back along its leg.
        const zoom = Math.max(innerWidth, innerHeight) / a.width
        const camera = [
          { transform: `translate(12%, 28%) rotate(-26deg) scale(${zoom * 3.15})`, easing: 'cubic-bezier(0.28, 0.04, 0.72, 0.45)' },
          { transform: `translate(-5%, 15%) rotate(-12deg) scale(${zoom * 1.33})`, offset: 0.4, easing: 'cubic-bezier(0.22, 0.62, 0.18, 1)' },
          { transform: 'translate(0%, 0%) rotate(0deg) scale(1)' },
        ]
        return { tile: lift(false), bar: lift(true), camera }
      }
      const frames = layout()
      const mark = run(tile.current, frames.tile, LAND)
      const camera = run(tile.current.querySelector('.intro-camera')!, frames.camera, 1010)
      run(word.current, [
        { opacity: 0, transform: 'translateY(36%) scale(0.92)', clipPath: 'inset(0 0 100% 0)', easing: ease },
        { opacity: 1, transform: 'none', clipPath: 'inset(0 0 0% 0)', offset: 0.38 },
        { opacity: 1, transform: 'none', clipPath: 'inset(0 0 0% 0)', offset: 0.73, easing: 'ease-in' },
        { opacity: 0, transform: 'translateY(-30%) scale(0.94)', clipPath: 'inset(100% 0 0% 0)' },
      ], 930, 1010)
      const press = run(bar, frames.bar, LAND)
      observer = new ResizeObserver(() => {
        const next = layout()
        if (camera.effect instanceof KeyframeEffect) camera.effect.setKeyframes(next.camera)
        if (mark.effect instanceof KeyframeEffect) mark.effect.setKeyframes(next.tile)
        if (press.effect instanceof KeyframeEffect) press.effect.setKeyframes(next.bar)
      })
      observer.observe(slot.parentElement!)
      observer.observe(target)
      observer.observe(bar.closest('.td')!)
      document.documentElement.dataset.intro = 'lift'
      let revealed = false
      // Use the animation's clock so a backgrounded tab cannot land out of sync.
      const sync = () => {
        const t = Number(press.currentTime)
        if (t >= PEAK && document.documentElement.dataset.intro === 'lift') {
          document.documentElement.dataset.intro = 'extend'
        }
        if (t >= 2320 && !revealed) {
          revealed = true
          revealToday()
          onLand()
        }
        if (t >= LAND) onDone()
        else frame = requestAnimationFrame(sync)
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
    }
  }, [onLand, onDone])

  return (
    <>
      <div className="intro" aria-hidden="true">
        <div className="intro-slot"><div className="intro-tile" ref={tile}><Logo /></div></div>
        <div className="intro-word" ref={word}>Rep<span>Fuel</span></div>
      </div>
      <div className="intro-skip" aria-hidden="true" onPointerDown={onDone} />
    </>
  )
}

/** The bar opens the space for the greeting above and the nutrition below.
 * Individual translate leaves the tab bar's centring transform intact. */
function revealToday() {
  const enter = (selector: string, y: number, delay: number) => {
    document.querySelectorAll(selector).forEach((el) => el.animate([
      { opacity: 0, translate: `0 ${y}px` }, { opacity: 1, translate: '0 0' },
    ], { duration: 460, delay, easing: ease, fill: 'backwards' }))
  }
  enter('.td .td-top', 10, 0)
  enter('.td .td-macros', -10, 60)
  enter('.td .wt, .td .td-report', 10, 115)
  enter('.td .dayview:last-child, .app > .tabs', 14, 180)
}
