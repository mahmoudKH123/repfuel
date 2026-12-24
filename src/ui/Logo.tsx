import type { CSSProperties } from 'react'
import { PLATE_URL } from './mark'

/** The logo's plate, seen face-on. The launch intro (Intro.tsx) starts up close on its steel and pulls back; then it turns
 *  edge-on and leaves the dumbbell (LogoDumbbell) standing in its place, centred at (512, 770). */
export function Logo() {
  return (
    <svg width="100%" height="100%" viewBox="0 0 1024 1024" aria-hidden="true">
      <g className="intro-camera">
        <image className="intro-disc" href={PLATE_URL} x="256" y="514" width="512" height="512" />
      </g>
    </svg>
  )
}

/** The logo's dumbbell on its own 640 x 220 grid, stretched to the logo's slot: plates, collars and the charged cell. */
export function LogoDumbbell() {
  const plate = (x: number, small: boolean, side: number) => (
    <rect className={`intro-plate${small ? ' small' : ''}`} style={{ '--side': side } as CSSProperties} x={x} y={small ? 37 : 0} width={small ? 36 : 56} height={small ? 146 : 220} rx={small ? 13 : 14} />
  )
  return (
    <svg width="100%" height="100%" viewBox="0 0 640 220" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id="rf-charge"><stop stopColor="#2fc463" /><stop offset="1" stopColor="#5cf08c" /></linearGradient>
        <linearGradient id="rf-alloy" x2="1" y2=".08">
          <stop stopColor="#88ab9e" /><stop offset=".13" stopColor="#f1fff9" />
          <stop offset=".31" stopColor="#c8e6d9" /><stop offset=".73" stopColor="#69877e" />
          <stop offset=".91" stopColor="#b2d8cb" /><stop offset="1" stopColor="#4f7268" />
        </linearGradient>
      </defs>
      <g fill="url(#rf-alloy)">
        {plate(0, true, -1)}{plate(44, false, -1)}{plate(540, false, 1)}{plate(604, true, 1)}
        <rect className="intro-collar" x="100" y="83" width="42" height="54" rx="8" />
        <rect className="intro-collar" x="498" y="83" width="42" height="54" rx="8" />
      </g>
      <g className="intro-core">
        <rect x="146" y="54" width="348" height="112" rx="56" fill="#082414" stroke="url(#rf-alloy)" strokeWidth="13" />
        <path d="M160 110a50 43 0 0 1 50-43H330V153H210a50 43 0 0 1-50-43z" fill="url(#rf-charge)" />
      </g>
    </svg>
  )
}
