import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { Macros, Unit } from '../db/types'
import { GROUPS, PICS, picFor } from '../logic/foodArt'
import { foodPhoto } from './photo'
import { GlyphX } from './icons'
import { smallPic } from './smallPics'

export const picUrl = (key: string) => `${import.meta.env.BASE_URL}food/${key}.webp`
/** The pictures of the two ways to add a meal: the clipboard and the macro plate. Not foods, so they live apart. */
export const wayUrl = (key: 'describe' | 'macros') => `${import.meta.env.BASE_URL}ways/${key}.webp`

/** What a picture needs to know about a food (a saved one, or one being made). */
export interface Look extends Macros {
  name: string
  pic?: string
  photo?: string
  category?: string
  unit?: Unit
  servingLabel?: string
}

/** The ready picture on a food's row: the small copy when there is one (ui/smallPics.ts). */
export function RowPic({ food: f }: { food: Look }) {
  const url = rowPic(f)
  // The one it came with: swapping it while you look would blink.
  const [first, setFirst] = useState(() => ({ url, small: url ? smallPic(url) : undefined }))
  if (first.url !== url) setFirst({ url, small: url ? smallPic(url) : undefined })
  const small = first.url === url ? first.small : undefined
  return url && small ? <img className="fp fp-small" src={small} data-full={url} alt="" draggable={false} /> : <FoodPic food={f} />
}

/** The picture of a way to add a meal, small too when it has been made. */
export function WayPic({ of }: { of: 'describe' | 'macros' }) {
  const url = wayUrl(of), small = smallPic(url)
  return <img className={`fp ${small ? 'fp-small' : 'fp-dish'}`} src={small ?? url} alt="" />
}

/** What every food without a picture of its own shows: a dish under a silver dome. */
const COVERED = 'dome'

/** The ready picture a food shows, or null (own photo, plain pack, or no sure match). */
export const shownPic = (f: Pick<Look, 'name' | 'pic' | 'photo'>): string | null =>
  f.photo || f.pic === 'pack' ? null : f.pic && PICS[f.pic] ? f.pic : picFor(f.name)

/** The file a food's row shows, or null for your own photo and the plain pack. */
export const rowPic = (f: Look): string | null => (f.photo || f.pic === 'pack' ? null : picUrl(shownPic(f) ?? COVERED))

const PACK = { serving: 'tub', g: 'pouch', ml: 'carton' } as const
/** The macros as printed stripes on a pack: each one's share of the calories, from the bottom up. */
export function PackPrint({ pack, macros: m, bottom = 4 }: { pack: string; macros: Omit<Macros, 'kcal'>; bottom?: number }) {
  const v = [m.protein * 4, m.carbs * 4, m.fat * 9]
  const total = v[0] + v[1] + v[2]
  let y = 100 - bottom
  const at = [2, 1, 0].map((k) => { const h = total ? (v[k] / total) * 24 : 0; y -= h; return { k, y, h } })
  return (
    <span className="fp-print" style={{ '--m': `url(${picUrl(pack)})` } as CSSProperties} aria-hidden="true">
      {at.map(({ k, y: top, h }) => <i key={k} className={'pcf'[k]} style={{ top: `${top}%`, height: `${h}%` }} />)}
    </span>
  )
}

/**
 * A food's picture: your own photo, then the one you picked, then a sure match from its name. With none of those it is
 * the covered dish. Never a wrong food, never an empty space.
 */
export function FoodPic({ food: f, now }: { food: Look; /** Drawn at once, never a moment later: on the plate. */ now?: boolean }) {
  if (f.photo) return <span className="fp fp-shot"><img src={f.photo} alt="" draggable={false} /></span>
  const pic = shownPic(f)
  if (pic) return <img className="fp fp-dish" src={picUrl(pic)} alt="" loading={now ? 'eager' : 'lazy'} decoding={now ? 'sync' : 'async'} draggable={false} />
  if (f.pic !== 'pack') return <img className="fp fp-dish" src={picUrl(COVERED)} alt="" draggable={false} />
  const drink = f.unit === 'ml' || /\d ?ml\b/i.test(f.servingLabel ?? '')
  const pack = drink ? 'carton' : PACK[f.unit === 'g' ? 'g' : 'serving']
  return <span className="fp fp-pack"><img src={picUrl(pack)} alt="" draggable={false} /><PackPrint pack={pack} macros={f} /></span>
}

/** Change a food's picture: take or pick a photo, choose a ready one, or the plain pack. Everything stays on the phone. */
export function PicSheet({ food, onPick, onClose, children }: {
  food: Look
  onPick: (look: { pic?: string; photo?: string }) => void
  onClose: () => void
  /** Extra buttons under the title (a saved food's amount and edit). */
  children?: ReactNode
}) {
  const [error, setError] = useState('')
  const now = food.photo ? 'photo' : food.pic === 'pack' ? 'pack' : shownPic(food)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const before = document.activeElement
    box.current?.focus({ preventScroll: true })
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', key)
    return () => { window.removeEventListener('keydown', key); if (before instanceof HTMLElement && before.isConnected && !before.matches('input, textarea')) before.focus({ preventScroll: true }) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const own = async (file?: File) => {
    if (!file) return
    const url = URL.createObjectURL(file)
    try { onPick({ photo: await foodPhoto(url) }) } catch { setError('Could not open that photo. Try another one.') } finally { URL.revokeObjectURL(url) }
  }
  return createPortal(
    <div className="wd-backdrop fs-back" onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div ref={box} className="wd-sheet fs" role="dialog" aria-modal="true" aria-label={`Picture of ${food.name || 'this food'}`} tabIndex={-1}>
        <div className="fs-head">
          <span className="fs-now"><FoodPic food={food} /></span>
          <h2>{food.name || 'New food'}</h2>
          <button type="button" className="fs-x" onClick={onClose} aria-label="Close"><GlyphX /></button>
        </div>
        {children}
        <div className="fs-opts">
          <label className="fs-own">Use a photo<input className="visually-hidden" type="file" accept="image/*" onChange={(e) => { void own(e.target.files?.[0]); e.target.value = '' }} /></label>
          <button type="button" aria-pressed={now === 'pack'} onClick={() => onPick({ pic: 'pack' })}>Plain pack</button>
        </div>
        {error && <p className="warn">{error}</p>}
        {GROUPS.map((g) => (
          <section key={g.id} className="fs-group">
            <h3>{g.name}</h3>
            <div>
              {g.pics.map((p) => (
                <button type="button" key={p} aria-pressed={now === p} onClick={() => onPick({ pic: p })}>
                  <img src={picUrl(p)} alt="" loading="lazy" decoding="async" />{PICS[p].name}
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>,
    document.body,
  )
}
