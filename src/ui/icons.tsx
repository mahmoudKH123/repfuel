const base = { width: 24, height: 24, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true }

/** Home: a house with the plate's hub in it. */
export const IconToday = () => (
  <svg {...base}><path d="M3.8 11.2 10.7 4.6a1.9 1.9 0 0 1 2.6 0l6.9 6.6V18a2.4 2.4 0 0 1-2.4 2.4H6.2A2.4 2.4 0 0 1 3.8 18z" /><circle cx="12" cy="13.4" r="2.5" /></svg>
)
/** My day: its day plate, small. The pointer on top, the ring split into work, gym and sleep.
 *  The toolbar (tabBubble.ts) only strokes, so the pointer is small enough for its own line to fill it. */
export const IconDay = () => (
  <svg {...base}><DayGlyph /></svg>
)
/** Its lines alone, for the My day row in Settings. The fill closes the pointer there, where the line is thinner. */
export const DayGlyph = () => (
  <><path d="M17.29 5.22A8.6 8.6 0 0 1 18.78 17.29M14.94 20.08A8.6 8.6 0 0 1 7.07 19.04M4.08 15.36A8.6 8.6 0 0 1 6.71 5.22" /><path d="M10.2 2.9h3.6L12 5.6z" fill="currentColor" /><path d="M12 10.2V13l2.2 1.5" /></>
)
export const IconFoods = () => (
  <svg {...base}><path d="M5 6h14M5 12h14M5 18h9" /></svg>
)
export const IconMore = () => (
  <svg {...base}><circle cx="5.5" cy="12" r="1.2" /><circle cx="12" cy="12" r="1.2" /><circle cx="18.5" cy="12" r="1.2" /></svg>
)
export const IconPlus = () => (
  <svg {...base} strokeWidth={2.6}><path d="M12 5v14M5 12h14" /></svg>
)
export const IconTrain = () => (
  <svg {...base}><path d="M6.5 7v10M17.5 7v10M3.5 9.5v5M20.5 9.5v5M6.5 12h11" /></svg>
)
export const IconSettings = () => (
  <svg {...base}><circle cx="12" cy="12" r="2.8" /><path d="M10 5.2L10.2 2.8A9.4 9.4 0 0 1 13.8 2.8L14 5.2A7.1 7.1 0 0 1 16.9 6.9L19.1 5.9A9.4 9.4 0 0 1 20.9 8.9L18.9 10.3A7.1 7.1 0 0 1 18.9 13.7L20.9 15.1A9.4 9.4 0 0 1 19.1 18.1L16.9 17.1A7.1 7.1 0 0 1 14 18.8L13.8 21.2A9.4 9.4 0 0 1 10.2 21.2L10 18.8A7.1 7.1 0 0 1 7.1 17.1L4.9 18.1A9.4 9.4 0 0 1 3.1 15.1L5.1 13.7A7.1 7.1 0 0 1 5.1 10.3L3.1 8.9A9.4 9.4 0 0 1 4.9 5.9L7.1 6.9A7.1 7.1 0 0 1 10 5.2z" /></svg>
)

/** RepFuel AI mark: a food bowl with a sparkle rising from it. */
export const IconAi = ({ size = 24 }: { size?: number }) => (
  <svg {...base} width={size} height={size}>
    <path d="M3.5 13.5h17a8.5 6.5 0 0 1-17 0z" />
    <path d="M9.5 21h5" />
    <path d="M11 2.8c.35 1.9 1 2.55 2.9 2.9-1.9.35-2.55 1-2.9 2.9-.35-1.9-1-2.55-2.9-2.9 1.9-.35 2.55-1 2.9-2.9z" fill="currentColor" strokeWidth={1.2} />
    <path d="M16.6 6.6c.2.95.55 1.3 1.5 1.5-.95.2-1.3.55-1.5 1.5-.2-.95-.55-1.3-1.5-1.5.95-.2 1.3-.55 1.5-1.5z" fill="currentColor" strokeWidth={1} />
  </svg>
)

/** Small stroke glyphs for round − / + / × buttons. Drawn, not typed: a text "−" sits low in most fonts, so it never
 *  looks centred in a circle. Size follows the button (1em by default), colour follows the text. */
type GlyphProps = { size?: number | string; weight?: number }
function Glyph({ d, size = '1em', weight = 2.6 }: GlyphProps & { d: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={weight} strokeLinecap="round" aria-hidden="true" style={{ display: 'block', margin: '0 auto' }}>
      <path d={d} />
    </svg>
  )
}
export const GlyphMinus = (p: GlyphProps) => <Glyph d="M5 12h14" {...p} />
export const GlyphPlus = (p: GlyphProps) => <Glyph d="M12 5v14M5 12h14" {...p} />
export const GlyphX = (p: GlyphProps) => <Glyph d="M6 6l12 12M18 6L6 18" {...p} />

export const Check = ({ size = 17 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
)
