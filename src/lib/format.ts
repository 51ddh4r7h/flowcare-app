/**
 * Indian English (en-IN) dates and numbers. Weeks are labelled "Week 7" with a short date range
 * beneath, for example "12 Oct–18 Oct" or "7–13 Sep".
 */
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function parseDateOnly(iso: string): Date {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number)
  return new Date(Date.UTC(y, (m ?? 1) - 1, d ?? 1))
}

export function toDateOnly(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function addDays(iso: string, days: number): string {
  const dt = parseDateOnly(iso)
  dt.setUTCDate(dt.getUTCDate() + days)
  return dt.toISOString().slice(0, 10)
}

/** Monday of the week that contains this timestamp, in local time, as YYYY-MM-DD. */
export function mondayOfWeek(timestamp: string | Date): string {
  const d = typeof timestamp === 'string' ? new Date(timestamp) : new Date(timestamp.getTime())
  const day = d.getDay() // 0 Sun .. 6 Sat
  const diff = day === 0 ? -6 : 1 - day
  const monday = new Date(d.getFullYear(), d.getMonth(), d.getDate() + diff)
  return toDateOnly(monday)
}

/** "12 Oct" in en-IN style. */
export function formatDayMonth(isoDate: string): string {
  const d = parseDateOnly(isoDate)
  return `${d.getUTCDate()} ${MONTHS_SHORT[d.getUTCMonth()]}`
}

/** "12–18 Oct" when in the same month, otherwise "28 Sep–4 Oct". */
export function formatDateRange(startIso: string, endIso: string): string {
  const a = parseDateOnly(startIso)
  const b = parseDateOnly(endIso)
  const sameMonth = a.getUTCMonth() === b.getUTCMonth() && a.getUTCFullYear() === b.getUTCFullYear()
  if (sameMonth) return `${a.getUTCDate()}–${b.getUTCDate()} ${MONTHS_SHORT[b.getUTCMonth()]}`
  return `${a.getUTCDate()} ${MONTHS_SHORT[a.getUTCMonth()]}–${b.getUTCDate()} ${MONTHS_SHORT[b.getUTCMonth()]}`
}

export function weekDateRange(weekOneStart: string, weekIndex: number): { start: string; end: string; label: string } {
  const start = addDays(weekOneStart, (weekIndex - 1) * 7)
  const end = addDays(start, 6)
  return { start, end, label: formatDateRange(start, end) }
}

const dateFmt = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })

/** "20 Dec 2026" */
export function formatFullDate(iso: string | Date): string {
  const d = typeof iso === 'string' ? new Date(iso) : iso
  return dateFmt.format(d)
}

const dateTimeFmt = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
})

export function formatDateTime(iso: string | Date): string {
  const d = typeof iso === 'string' ? new Date(iso) : iso
  return dateTimeFmt.format(d)
}

const numFmt = new Intl.NumberFormat('en-IN')

export function formatInt(n: number): string {
  return numFmt.format(Math.round(n))
}

export function formatFixed(n: number, digits = 2): string {
  const rounded = Number(n.toFixed(digits))
  return new Intl.NumberFormat('en-IN', { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(rounded)
}

/** Local calendar day key YYYY-MM-DD, used for "one nudge a day". */
export function dayKey(d: Date = new Date()): string {
  return toDateOnly(d)
}

export function daysBetween(fromIso: string, toDate: Date = new Date()): number {
  const from = new Date(fromIso).getTime()
  return (toDate.getTime() - from) / 86_400_000
}

/** "1 hour 20 minutes" style duration for the check-in estimate. Not used for clinical claims. */
export function hoursLabel(hours: number): string {
  const h = Math.floor(hours)
  const m = Math.round((hours - h) * 60)
  if (h <= 0) return `${m} min`
  return `${h} hr ${m} min`
}
