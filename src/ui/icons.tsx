const base = { width: 24, height: 24, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true }

export const IconToday = () => (
  <svg {...base}><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></svg>
)
export const IconDay = () => (
  <svg {...base}><path d="M5 4.5v15M10 6h9M10 12h6M10 18h9" /><circle cx="5" cy="12" r="2.1" fill="currentColor" /></svg>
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
  <svg {...base}><circle cx="12" cy="12" r="3" /><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7" /></svg>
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
