/** Dates are stored as local-time strings (YYYY-MM-DD) so a day never shifts with time zones. */

const pad = (n: number) => String(n).padStart(2, '0')

export function toKey(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function fromKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, m - 1, d)
}

/** Minutes after midnight when a new day starts. */
let dayStart = 0
/** A day ends 2 hours before you get up, not at midnight: a late workout stays whole and a late dinner counts for the day you ate it. */
export function setWake(wake: number): void {
  dayStart = Math.max(0, wake - 120)
}
/** After midnight, and still the day before. */
export const isNight = (now: Date): boolean => now.getHours() * 60 + now.getMinutes() < dayStart

/** The day you're in, on every page. */
export function todayKey(now: Date = new Date()): string {
  return isNight(now) ? addDays(toKey(now), -1) : toKey(now)
}

/** The same clock time on the day `date`. After midnight still belongs to the day before, as everywhere. */
export function onDay(ms: number, date: string): number {
  const t = new Date(ms), d = fromKey(isNight(t) ? addDays(date, 1) : date)
  d.setHours(t.getHours(), t.getMinutes(), t.getSeconds(), t.getMilliseconds())
  return d.getTime()
}

export function addDays(key: string, n: number): string {
  const d = fromKey(key)
  d.setDate(d.getDate() + n)
  return toKey(d)
}

export function weekday(key: string): number {
  return fromKey(key).getDay()
}

/** Weeks run Saturday → Friday. */
export const WEEK_START_DAY = 6

export function weekStart(key: string): string {
  return addDays(key, -((weekday(key) - WEEK_START_DAY + 7) % 7))
}

export function weekDays(key: string): string[] {
  const start = weekStart(key)
  return Array.from({ length: 7 }, (_, i) => addDays(start, i))
}

export function formatDay(key: string, opts: Intl.DateTimeFormatOptions = { weekday: 'short', month: 'short', day: 'numeric' }): string {
  return fromKey(key).toLocaleDateString('en-GB', opts)
}
