import { type CSSProperties } from 'react'
import { greetingFor, skyAt } from '../logic/sun'
import { LAUNCH_SLOGAN } from '../logic/slogans'
import { useNow } from './hooks'

const d = (s: number) => ({ animationDelay: `${s.toFixed(2)}s` }) as CSSProperties

/**
 * Top of every tab, one lockup: "Good evening, Mahmoud" on one line, then the motivation line (new every full open).
 * Everything rises out of an invisible baseline in reading order, then a light passes over the line once.
 */
export function Greeting({ name }: { name: string }) {
  const now = useNow()
  const sky = skyAt(now)
  const hello = `${greetingFor(now.getHours())},`.split(' ')
  const words = LAUNCH_SLOGAN.split(' ')
  const nameAt = 0.05 + hello.length * 0.07 + 0.04
  const barAt = nameAt + name.length * 0.03 + 0.12
  const lineAt = barAt + 0.14
  const shineAt = lineAt + words.length * 0.06 + 0.45
  return (
    <div className="gr" data-phase={sky.phase}>
      <div className="gr-text">
        <div className="gr-top" aria-label={`${hello.join(' ')} ${name}`}>
          <span className="gr-hello" aria-hidden="true">
            {hello.map((w, i) => <span key={i} className="gr-m"><span className="gr-r" style={d(0.05 + i * 0.07)}>{w}</span></span>)}
          </span>
          <strong className="gr-name" aria-hidden="true">
            {[...name].map((ch, i) => <span key={i} className="gr-r" style={d(nameAt + i * 0.03)}>{ch}</span>)}
          </strong>
        </div>
        <p className="gr-line" aria-label={LAUNCH_SLOGAN}>
          <i className="gr-bar" aria-hidden="true" style={d(barAt)} />
          <span aria-hidden="true">
            {words.map((w, i) => (
              <span key={i} className="gr-m">
                <span className="gr-r gr-w" style={{ animationDelay: `${(lineAt + i * 0.06).toFixed(2)}s, ${(shineAt + i * 0.06).toFixed(2)}s` }}>{w}</span>
                {i < words.length - 1 ? ' ' : ''}
              </span>
            ))}
          </span>
        </p>
      </div>
    </div>
  )
}
