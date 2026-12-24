import type { CSSProperties, ReactNode } from 'react'

/** Built-in avatars: a flat glyph on black, like the plate. Stored in Settings.avatar by id. */
export const AVATARS: { id: string; label: string; glyph: ReactNode }[] = [
  { id: 'dumbbell', label: 'Dumbbell', glyph: <path d="M6.5 7v10M17.5 7v10M3.5 9.5v5M20.5 9.5v5M6.5 12h11" /> },
  { id: 'kettlebell', label: 'Kettlebell', glyph: <><circle cx="12" cy="14.5" r="5.5" /><path d="M9.2 9.8 8.8 7a3.2 3.2 0 0 1 6.4 0l-.4 2.8" /></> },
  { id: 'flame', label: 'Flame', glyph: <path d="M12 21a6 6 0 0 0 6-6c0-4-3-5.5-4-9-2.5 1.5-3.5 4-3 6.5-1-.5-2-1.5-2.2-3C7 11 6 13 6 15a6 6 0 0 0 6 6z" /> },
  { id: 'bolt', label: 'Bolt', glyph: <path d="M13 3 5 13.5h6L10 21l8-10.5h-6z" /> },
  { id: 'plate', label: 'Plate', glyph: <><circle cx="12" cy="12" r="8.5" /><circle cx="12" cy="12" r="2.5" /></> },
  { id: 'leaf', label: 'Leaf', glyph: <path d="M5 19C5 11 10 5 20 5c0 10-6 15-14 15M5 19l8-8" /> },
  { id: 'heart', label: 'Heart', glyph: <path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.6 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z" /> },
  { id: 'peak', label: 'Peak', glyph: <path d="M3 19 9.5 8l4 6.5 2-3L21 19z" /> },
]

export const isPhoto = (a?: string) => !!a && a.startsWith('data:image/')

/** The profile picture: your photo, a built-in avatar, or your initial on green when neither is set. */
export function Avatar({ value, name, size }: { value?: string; name: string; size: number }) {
  const icon = AVATARS.find((a) => a.id === value)
  const style: CSSProperties = { width: size, height: size }
  if (isPhoto(value)) return <img className="av" src={value} alt="" style={style} />
  if (icon) {
    return (
      <span className="av av-icon" style={style}>
        <svg viewBox="0 0 24 24" width={size * 0.5} height={size * 0.5} aria-hidden>{icon.glyph}</svg>
      </span>
    )
  }
  return <span className="av av-letter" style={{ ...style, fontSize: size * 0.4 }}>{name.trim()[0]?.toUpperCase() ?? 'M'}</span>
}
