import { type CSSProperties, type ReactNode } from 'react'

/**
 * Every page opens with the same masthead: a small-caps line (the page's context: hello, dates, the day's line),
 * the big rounded word under it, and the page's one button on the right at the word's height.
 * Today, Week, Train and Settings all use this, so the top of every tab reads as one app.
 */
export function PageTitle({ label, kicker, kickerExtra, word, wordEl, action, outlined = false }: {
  /** What a screen reader hears as the page heading. */
  label: string
  kicker: ReactNode
  /** A small button that sits on the kicker line without making it taller (Week's "This week"). */
  kickerExtra?: ReactNode
  /** The big word, dropped in letter by letter... */
  word?: string
  /** ...or a drawn one instead (Train's filling word). */
  wordEl?: ReactNode
  action?: ReactNode
  /** Rest days: the word as an outline. */
  outlined?: boolean
}) {
  return (
    <div className={`td-tag wk-head pt${outlined ? ' rest' : ''}`}>
      <h1 className="visually-hidden">{label}</h1>
      <small className="wk-kick">
        <span>{kicker}</span>
        {kickerExtra}
      </small>
      {wordEl ?? (
        <b aria-hidden="true">
          {[...(word ?? '')].map((ch, i) => <span key={i} style={{ '--i': i } as CSSProperties}>{ch === ' ' ? ' ' : ch}</span>)}
        </b>
      )}
      {action && <div className="wk-nav">{action}</div>}
    </div>
  )
}

/** The page's word size, as the CSS clamp gives it (for drawn words that need a number). */
export function titleSize(): number {
  const w = typeof window === 'undefined' ? 390 : window.innerWidth
  return Math.round(Math.min(52, Math.max(40, w * 0.134)))
}
