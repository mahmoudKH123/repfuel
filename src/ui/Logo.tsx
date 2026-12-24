import type { CSSProperties } from 'react'
import { R_PATH } from './mark'

/** The app's original R and tile. The dumbbell (LogoDumbbell) sits in the slot at y=770.
 * The face, cut edge and moving reflection all follow the same compound path. */
export function Logo() {
  return (
    <svg width="100%" height="100%" viewBox="0 0 1024 1024" aria-hidden="true">
      <defs>
        <linearGradient id="rf-shell" x2=".6" y2="1">
          <stop stopColor="#303a38" /><stop offset=".44" stopColor="#151b1a" /><stop offset="1" stopColor="#080c0b" />
        </linearGradient>
        <linearGradient id="rf-rim" x2=".9" y2="1">
          <stop stopColor="#a7c1b9" /><stop offset=".33" stopColor="#38433e" />
          <stop offset=".64" stopColor="#0d1211" /><stop offset="1" stopColor="#708f81" />
        </linearGradient>
        <linearGradient id="rf-face" x1=".1" y1="0" x2=".75" y2="1">
          <stop stopColor="#fff" /><stop offset=".38" stopColor="#e3f3ed" />
          <stop offset=".68" stopColor="#a8c2b9" /><stop offset="1" stopColor="#f6fff9" />
        </linearGradient>
        <linearGradient id="rf-cut" x2=".8" y2=".35">
          <stop stopColor="#104238" /><stop offset=".36" stopColor="#37dd87" />
          <stop offset=".74" stopColor="#067952" /><stop offset="1" stopColor="#93ffbe" />
        </linearGradient>
        <linearGradient id="rf-glint">
          <stop stopColor="#fff" stopOpacity="0" /><stop offset=".48" stopColor="#fff" stopOpacity=".9" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <clipPath id="rf-letter"><path d={R_PATH} clipRule="evenodd" /></clipPath>
        <linearGradient id="rf-alloy" x2="1" y2=".08">
          <stop stopColor="#88ab9e" /><stop offset=".13" stopColor="#f1fff9" />
          <stop offset=".31" stopColor="#c8e6d9" /><stop offset=".73" stopColor="#69877e" />
          <stop offset=".91" stopColor="#b2d8cb" /><stop offset="1" stopColor="#4f7268" />
        </linearGradient>
      </defs>
      <g className="intro-shell">
        <rect x="6" y="6" width="1012" height="1012" rx="226" fill="url(#rf-shell)" stroke="url(#rf-rim)" strokeWidth="9" />
      </g>
      <g className="intro-camera">
        <g transform="translate(512 380) scale(1.02) translate(-516 -390)">
          <path d={R_PATH} fill="url(#rf-cut)" fillRule="evenodd" transform="translate(0 12)" />
          <path d={R_PATH} fill="url(#rf-face)" fillRule="evenodd" stroke="#f4fff9" strokeWidth="2" />
          <path className="intro-trace" d={R_PATH} pathLength="1" fill="none" stroke="#63f5a5" strokeWidth="5" />
          <g clipPath="url(#rf-letter)">
            <rect className="intro-glint" x="0" y="140" width="240" height="500" fill="url(#rf-glint)" />
          </g>
        </g>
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
      <defs><linearGradient id="rf-charge"><stop stopColor="#2fc463" /><stop offset="1" stopColor="#5cf08c" /></linearGradient></defs>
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
