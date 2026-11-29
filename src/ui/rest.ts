/** A running rest between sets: when it ends, how long it was, and what's next. */
export type Rest = { endsAt: number; total: number; next: string }

const KEY = 'rf-rest'

/** The running rest survives tab switches, reloads and a locked screen (it's just an end time). */
export function loadRest(): Rest | null {
  try {
    const r = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Rest | null
    return r && r.endsAt > Date.now() - 30_000 ? r : null
  } catch { return null }
}
export function storeRest(r: Rest | null) {
  try { if (r) localStorage.setItem(KEY, JSON.stringify(r)); else localStorage.removeItem(KEY) } catch { /* private mode */ }
}
