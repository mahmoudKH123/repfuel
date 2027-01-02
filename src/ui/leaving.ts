import { useEffect, useLayoutEffect, useRef, useState } from 'react'

export interface Kept<T> { item: T; gone: boolean }

/** `list` with what was just taken out of it still in its old place: each one after the one it followed. */
export function withGone<T>(list: T[], gone: { item: T; after?: string }[], id: (t: T) => string): Kept<T>[] {
  const all: Kept<T>[] = list.map((item) => ({ item, gone: false }))
  for (const g of gone) all.splice(g.after === undefined ? 0 : all.findIndex((x) => id(x.item) === g.after) + 1, 0, { item: g.item, gone: true })
  return all
}

/** Keeps what was taken out of a list for `ms` more, marked `gone`, so it can leave instead of blinking away. It stays the
 *  same element on the page. `before`: what was there when this took over from another place. */
export function useLeaving<T>(list: T[], id: (t: T) => string, ms: number, before: T[] = []): Kept<T>[] {
  const ids = list.map(id).join('|')
  const [now, setNow] = useState(() => ({ ids: ms ? before.map(id).join('|') : ids, gone: [] as { item: T; after?: string }[] }))
  const last = useRef(before)
  if (now.ids !== ids) {
    const live = new Set(list.map(id))
    // eslint-disable-next-line react-hooks/refs
    const was = last.current
    const off = ms ? was.flatMap((item, i) => (live.has(id(item)) ? [] : [{ item, after: i ? id(was[i - 1]) : undefined }])) : []
    setNow({ ids, gone: [...now.gone.filter((g) => !live.has(id(g.item))), ...off] })
  }
  useLayoutEffect(() => { last.current = list })
  useEffect(() => {
    if (!now.gone.length) return
    const t = window.setTimeout(() => setNow((n) => ({ ...n, gone: [] })), ms)
    return () => window.clearTimeout(t)
  }, [now.gone, ms])
  return withGone(list, now.gone, id)
}
