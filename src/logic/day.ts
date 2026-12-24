/* My day: turns anyone's answers (work, sleep, gym, meals) into one day's plan, and re-plans it when the day changes.
   Times are minutes after midnight; a day runs from waking up to waking up again, so a time past 1440 is after midnight. */

export type Kind = 'office' | 'home' | 'off'
export interface Life {
  /** Sat..Fri */
  week: Kind[]
  office: { from: number; to: number }
  home: { from: number; to: number }
  /** One way, minutes. */
  commute: number
  wake: number
  /** Minutes of sleep a night. */
  sleep: number
  gym: 'before' | 'after' | 'either'
  gymLen: number
  gymTrip: number
  meals: number
}
/** Where a new person starts: the setup shows these and every one can be changed. */
export const START: Life = {
  week: ['off', 'office', 'office', 'office', 'office', 'office', 'off'],
  office: { from: 540, to: 1020 }, home: { from: 540, to: 1020 }, commute: 30, wake: 420, sleep: 450, gym: 'after', gymLen: 75, gymTrip: 10, meals: 4,
}
export type BlockId = 'wake' | 'leave' | 'work' | 'gym' | 'sleep' | `meal${number}`
export interface Block {
  id: BlockId; start: number; end: number; name: string; kcal?: number; protein?: number
  /** Eaten (something is logged for it) or trained. */
  done?: boolean
  /** Its time is over and nothing was logged. */
  missed?: boolean
}
export interface Change {
  /** Woke up at this time instead. */
  woke?: number
  /** Work ends at this time instead. */
  workEnd?: number
  noGym?: boolean
  kind?: Kind
  /** Keep this many calories for the last meal. */
  saved?: number
}
/** What was changed about one day, saved in the database. The plan is worked out again from it, so it always follows the
 *  day's real workout and calories. `before`: the day as it stood at `at`; what had happened by then stays. */
export interface DayChange {
  date: string; change: Change; at: number; before: Block[]
  /** The workout (plan day id) you couldn't do today, to say where it went. */
  moved?: string
}
export interface Plan {
  blocks: Block[]
  bed: number
  /** Which side of work the gym landed on; 'none' = it doesn't fit (or there is none). */
  side: 'before' | 'after' | 'free' | 'none'
  /** You asked for one side and it only fits on the other, or on neither. */
  clash?: 'moved' | 'nofit'
  /** Waking up at this time would make the gym fit before work. */
  earlyWake?: number
}

const READY = 45 // shower, clothes and breakfast between the gym and work
const near = (t: number, step = 15) => Math.round(t / step) * step
const up = (t: number, step = 15) => Math.ceil(t / step) * step
/** Clock time, e.g. "8:05 AM". */
export const clock = (t: number): [string, string] => {
  const m = ((Math.round(t) % 1440) + 1440) % 1440, h = Math.floor(m / 60)
  return [`${h % 12 || 12}:${String(m % 60).padStart(2, '0')}`, h < 12 ? 'AM' : 'PM']
}
export const say = (t: number) => clock(t).join(' ')
export const long = (min: number) => (min < 60 ? `${min} min` : min % 60 ? `${Math.floor(min / 60)} h ${min % 60}` : `${min / 60} h`)

const NAMES: Record<number, string[]> = {
  2: ['Breakfast', 'Dinner'], 3: ['Breakfast', 'Lunch', 'Dinner'], 4: ['Breakfast', 'Lunch', 'Snack', 'Dinner'], 5: ['Breakfast', 'Snack', 'Lunch', 'Snack', 'Dinner'],
}
const WEIGHT: Record<string, number> = { Breakfast: 1, Lunch: 1.25, Snack: 0.5, Dinner: 1.25 }

export function planDay(l: Life, normal: Kind, workout: string | null, target: { kcal: number; protein: number }, c: Change = {}, old?: { blocks: Block[]; now: number }): Plan {
  const kind = c.kind ?? normal, wake = c.woke ?? l.wake, bed = l.wake + 1440 - l.sleep, now = old?.now ?? -1e4
  const later = (t: number) => (t < l.wake ? t + 1440 : t)
  const hours = kind === 'home' ? l.home : l.office, trip = kind === 'office' ? l.commute : 0
  const from = later(hours.from), to = c.workEnd !== undefined ? Math.max(from + 15, later(c.workEnd)) : from + ((hours.to - hours.from + 1440) % 1440)
  const busy = kind === 'off' ? null : { a: from - trip, b: to + trip }

  /* ---------- the gym: the side you like, else the other one, else not today ---------- */
  const len = l.gymLen, out = l.gymTrip
  const ready = Math.max(wake + 30 + out, now + 10 + out)
  const latest = busy ? busy.a - READY - out - len : bed - 90 - out - len
  const before = () => { const s = Math.min(Math.max(up(wake + 60, 5), up(ready, 5)), Math.floor(latest / 5) * 5); return s >= ready ? s : null }
  const after = () => {
    const s = up(Math.max(ready, busy ? busy.b + out + (trip ? 0 : 20) : wake + 600))
    return s + len + out + 75 <= bed ? s : null
  }
  let start: number | null = null, side: Plan['side'] = 'none', clash: Plan['clash']
  const did = old?.blocks.find((b) => b.id === 'gym' && b.start <= now)
  if (did) { start = did.start; side = 'free' } else if (workout && !c.noGym) {
    if (!busy) { start = l.gym === 'after' ? after() ?? before() : before(); side = start === null ? 'none' : 'free' } else {
      const a = before(), b = after()
      const order: ['before' | 'after', number | null][] = l.gym === 'before' ? [['before', a], ['after', b]] : [['after', b], ['before', a]]
      const hit = order.find(([, s]) => s !== null)
      if (hit) { side = hit[0]; start = hit[1] }
      if (l.gym !== 'either' && side !== l.gym) clash = hit ? 'moved' : 'nofit'
      else if (!hit) clash = 'nofit'
    }
  }
  const gym = start === null ? null : { start, end: start + len }
  const earlyWake = busy && latest - 30 - out < wake ? Math.floor((latest - 30 - out) / 5) * 5 : undefined

  /* ---------- meals: the first after you're up (or after an early gym), the last after work or the gym, the rest spread evenly ---------- */
  const names = NAMES[l.meals] ?? NAMES[4], n = names.length
  const early = gym && gym.start - wake <= 150
  let first = early ? gym.end + out + 15 : wake + 45
  if (busy && !early && wake < busy.a) first = Math.min(first, Math.max(wake + 10, busy.a - 30))
  let last = busy ? Math.max(busy.b + 30, Math.min(wake + 750, bed - 210)) : Math.min(l.wake + 780, bed - 150)
  if (gym && !early) last = gym.end + out + 15 > last - 90 && gym.start < last + 60 ? gym.end + out + 15 : last
  last = Math.min(last, bed - 45)
  first = Math.min(first, last - 90 * (n - 1))
  const spread = (a: number, b: number, k: number) => Array.from({ length: k }, (_, i) => a + ((b - a) * i) / Math.max(1, k - 1))
  let times = spread(first, last, n)
  // Not on a full stomach, and not while you train: that meal moves to before or after the gym, and the others make room.
  // A snack in the hours before it becomes the one you train on.
  const mid = (i: number) => i > 0 && i < n - 1
  const hit = !gym || early ? -1 : Math.max(times.findIndex((t, i) => mid(i) && t > gym.start - 60 && t < gym.end + out + 15), times.findLastIndex((t, i) => mid(i) && names[i] === 'Snack' && t < gym.start && t > gym.start - 200))
  if (gym && hit > 0) {
    const a = gym.start - 75, b = gym.end + out + 15, fits = (x: number) => x - first >= 45 * hit && last - x >= 45 * (n - 1 - hit)
    const x = [a, b].sort((p, q) => Math.abs(times[hit] - p) - Math.abs(times[hit] - q)).find(fits) ?? (a - first > last - b ? a : b)
    times = [...spread(first, x, hit + 1), ...spread(x, last, n - hit).slice(1)]
    // A second one can still land in it.
    times = times.map((t, i) => (i !== hit && i > 0 && i < n - 1 && t > gym.start - 45 && t < gym.end + out ? (x === a ? b : a) : t)).sort((p, q) => p - q)
    for (let i = 1; i < n - 1; i++) if (times[i] - times[i - 1] < 45) times[i] = times[i - 1] + 45
    if (n > 2 && times[n - 1] - times[n - 2] < 45) times[n - 1] = times[n - 2] + 45
  }
  let meals: Block[] = times.map((t, i) => ({ id: `meal${i}`, start: near(t), end: near(t) + 30, name: names[i] }))

  /* ---------- the rest of the day ---------- */
  let blocks: Block[] = [{ id: 'wake', start: wake, end: wake, name: 'Wake up' }]
  if (trip) blocks.push({ id: 'leave', start: busy!.a, end: from, name: 'Leave for work' })
  if (busy) blocks.push({ id: 'work', start: from, end: to, name: 'Work' })
  if (gym) blocks.push({ id: 'gym', ...gym, name: workout ?? did!.name })
  blocks.push({ id: 'sleep', start: bed, end: bed + l.sleep, name: 'Sleep' })

  /* ---------- what already happened stays as it was ---------- */
  let left = target.kcal, leftP = target.protein
  if (old) {
    const past = old.blocks.filter((b) => b.start <= now && b.id !== 'sleep'), had = new Set(past.map((b) => b.id))
    for (const m of past) { left -= m.kcal ?? 0; leftP -= m.protein ?? 0 }
    blocks = [...past.filter((b) => !b.id.startsWith('meal')).map((b) => (b.id === 'work' && kind !== 'off' ? { ...b, end: to } : b)), ...blocks.filter((b) => !had.has(b.id) && (b.start > now || b.id === 'work'))]
    let floor = up(Math.max(now + 10, ...past.filter((b) => b.id.startsWith('meal')).map((b) => b.start + 45)))
    meals = [...past.filter((b) => b.id.startsWith('meal')), ...meals.filter((b) => !had.has(b.id)).map((m) => { let s = Math.max(m.start, floor); if (gym && s > gym.start - 30 && s < gym.end + out) s = up(gym.end + out + 10); floor = s + 60; return { ...m, start: s, end: s + 30 } })]
  }

  const open = meals.filter((m) => m.start > now)
  shareOut(open, gym ? open.find((m) => m.start >= gym.end) : undefined, left, leftP, c.saved)

  return { blocks: [...blocks, ...meals].sort((a, b) => a.start - b.start || a.end - b.end), bed, side, clash, earlyWake: clash ? earlyWake : undefined }
}

/** Shares calories and protein between the meals still to come, a little more for the one after the gym. */
function shareOut(open: Block[], fed: Block | undefined, left: number, leftP: number, keep?: number) {
  const saved = keep !== undefined && open.length > 1 ? Math.min(keep, Math.max(0, left)) : undefined
  const share = saved === undefined ? open : open.slice(0, -1), big = open.at(-1)
  const w = (m: Block) => WEIGHT[m.name] + (m === fed ? 0.25 : 0), all = share.reduce((s, m) => s + w(m), 0)
  const deal = (total: number, step: number, key: 'kcal' | 'protein') => {
    let rest = Math.max(0, total)
    share.forEach((m, i) => { const v = i === share.length - 1 ? rest : Math.min(rest, Math.round((Math.max(0, total) * w(m)) / all / step) * step); m[key] = v; rest -= v })
  }
  if (saved !== undefined && big) { big.kcal = saved; big.protein = Math.max(0, near(leftP * 0.35, 5)) }
  deal(left - (saved ?? 0), 10, 'kcal')
  deal(leftP - (saved === undefined ? 0 : big!.protein!), 1, 'protein')
}

export interface Real {
  now: number
  target: { kcal: number; protein: number }
  /** Everything logged for the day. */
  ate: { at: number; kcal: number; protein: number }[]
  /** The workout: when it was finished, or true when some of it is done. */
  trained?: number | true
  trip: number
  gymLen: number
  workout: string
  saved?: number
}
/** The plan with what really happened in it: meals are ticked by what you logged around their time, the gym by the workout
 *  you finished, and the calories you really have left are shared between the meals still to come. */
export function live(p: Plan, r: Real): Plan {
  let blocks = p.blocks.map((b): Block => ({ ...b, done: undefined, missed: undefined }))
  if (typeof r.trained === 'number') {
    const at = { start: r.trained - r.gymLen, end: r.trained, done: true }, gym = blocks.find((b) => b.id === 'gym')
    if (gym) Object.assign(gym, at); else blocks.push({ id: 'gym', name: r.workout, ...at })
  }
  const meals = blocks.filter((b) => b.id.startsWith('meal')), gym = blocks.find((b) => b.id === 'gym')
  // Each thing you logged goes to the meal nearest to it in time.
  const got = meals.map(() => ({ n: 0, kcal: 0, protein: 0 }))
  const till = (i: number) => (i === meals.length - 1 ? p.bed : (meals[i].start + meals[i + 1].start) / 2)
  for (const e of r.ate) {
    const g = got[Math.max(0, meals.findIndex((_, i) => e.at < till(i) || i === meals.length - 1))]
    g.n++; g.kcal += e.kcal; g.protein += e.protein
  }
  const lastEaten = got.findLastIndex((g) => g.n > 0)
  let floor = 0
  meals.forEach((m, i) => {
    m.kcal = m.protein = undefined
    if (got[i].n) { m.done = true; m.kcal = Math.round(got[i].kcal); m.protein = Math.round(got[i].protein); return }
    if (i < lastEaten || r.now >= till(i)) { m.missed = true; return }
    // You trained later than planned: this meal waits for you.
    if (gym?.done && m.start > gym.start - 30 && m.start < gym.end + r.trip) floor = up(gym.end + r.trip + 10)
    if (floor > m.start) { const long = m.end - m.start; m.start = floor; m.end = floor + long }
    if (floor) floor = m.start + 60
  })
  const open = meals.filter((m) => !m.done && !m.missed), sum = (k: 'kcal' | 'protein') => r.ate.reduce((s, e) => s + e[k], 0)
  shareOut(open, gym ? open.find((m) => m.start >= gym.end) : undefined, Math.round(r.target.kcal - sum('kcal')), Math.round(r.target.protein - sum('protein')), r.saved)
  blocks = blocks.sort((a, b) => a.start - b.start || a.end - b.end)
  return { ...p, blocks }
}
