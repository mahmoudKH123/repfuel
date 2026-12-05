import { TOILET_PATHS } from './toiletPaths'

/** Toilet mark for the weekly report's weigh-ins: green = weighed after the toilet, dark grey = not.
 *  The same paths are drawn into the exported report (ui/reportExport.ts). */
export function ToiletIcon({ on, size = 22 }: { on: boolean; size?: number }) {
  return (
    <svg className={`wc${on ? ' on' : ''}`} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <g className="wc-body">
        <path d={TOILET_PATHS.tank} />
        <path d={TOILET_PATHS.bowl} />
        <path className="wc-lid" d={TOILET_PATHS.lid} />
      </g>
      <g className="wc-drops">
        <circle cx="9" cy="9" r="1" /><circle cx="14" cy="7.5" r="1.1" /><circle cx="18" cy="9" r=".9" />
      </g>
    </svg>
  )
}
