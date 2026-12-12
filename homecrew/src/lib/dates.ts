/**
 * Pure date helpers. All dates are handled as local calendar dates in
 * ISO form (YYYY-MM-DD) so that a roster never shifts across time zones.
 */

export const DAY_MS = 86_400_000

export const WEEKDAYS_MON = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
export const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]
export const MONTHS_SHORT = MONTHS.map((m) => m.slice(0, 3))

const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})$/

export function isISODate(s: unknown): s is string {
  if (typeof s !== 'string') return false
  const m = ISO_RE.exec(s)
  if (!m) return false
  const d = parseISO(s)
  return toISO(d) === s
}

/** Parse YYYY-MM-DD into a local Date at midnight. */
export function parseISO(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d)
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n)
}

/** Format a local Date as YYYY-MM-DD. */
export function toISO(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
}

export function todayISO(now: Date = new Date()): string {
  return toISO(now)
}

export function addDays(iso: string, n: number): string {
  const d = parseISO(iso)
  d.setDate(d.getDate() + n)
  return toISO(d)
}

/** Whole days from a to b (b - a). Negative when b is before a. DST safe. */
export function daysBetween(a: string, b: string): number {
  const da = parseISO(a)
  const db = parseISO(b)
  const ua = Date.UTC(da.getFullYear(), da.getMonth(), da.getDate())
  const ub = Date.UTC(db.getFullYear(), db.getMonth(), db.getDate())
  return Math.round((ub - ua) / DAY_MS)
}

/** YYYY-MM for a date. */
export function ymOf(iso: string): string {
  return iso.slice(0, 7)
}

export function ymFrom(year: number, month0: number): string {
  return `${year}-${pad2(month0 + 1)}`
}

export function daysInMonth(year: number, month0: number): number {
  return new Date(year, month0 + 1, 0).getDate()
}

export function firstOfMonth(year: number, month0: number): string {
  return `${year}-${pad2(month0 + 1)}-01`
}

export function lastOfMonth(year: number, month0: number): string {
  return `${year}-${pad2(month0 + 1)}-${pad2(daysInMonth(year, month0))}`
}

/** Monday = 0 ... Sunday = 6 */
export function weekdayMon(iso: string): number {
  return (parseISO(iso).getDay() + 6) % 7
}

export interface GridCell {
  iso: string
  /** true when the cell belongs to the month being viewed */
  inMonth: boolean
  day: number
}

/**
 * Month grid, Monday start. Returns whole weeks (5 or 6 rows) covering the
 * month, including the leading and trailing days of neighbouring months.
 */
export function monthGrid(year: number, month0: number): GridCell[][] {
  const first = firstOfMonth(year, month0)
  const lead = weekdayMon(first)
  const total = daysInMonth(year, month0)
  const rows = Math.ceil((lead + total) / 7)
  const start = addDays(first, -lead)
  const grid: GridCell[][] = []
  let cursor = start
  for (let r = 0; r < rows; r++) {
    const row: GridCell[] = []
    for (let c = 0; c < 7; c++) {
      const d = parseISO(cursor)
      row.push({ iso: cursor, inMonth: d.getMonth() === month0, day: d.getDate() })
      cursor = addDays(cursor, 1)
    }
    grid.push(row)
  }
  return grid
}

export function monthLabel(year: number, month0: number): string {
  return `${MONTHS[month0]} ${year}`
}

/** e.g. "Thursday 12 December 2026" */
export function longDate(iso: string): string {
  const d = parseISO(iso)
  const wd = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][d.getDay()]
  return `${wd} ${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`
}

/** e.g. "Thu 12 Dec" */
export function shortDate(iso: string): string {
  const d = parseISO(iso)
  return `${WEEKDAYS_MON[weekdayMon(iso)]} ${d.getDate()} ${MONTHS_SHORT[d.getMonth()]}`
}

/**
 * Range of dates to load for a viewed year: the year plus two months either
 * side, so that flipping into the neighbouring year never shows a gap.
 */
export function loadRangeForYear(year: number): { from: string; to: string } {
  return { from: `${year - 1}-11-01`, to: `${year + 1}-02-${pad2(daysInMonth(year + 1, 1))}` }
}

export function inRange(iso: string, from: string, to: string): boolean {
  return iso >= from && iso <= to
}

/** All ISO dates from a to b inclusive, capped to avoid runaway loops. */
export function eachDay(from: string, to: string, cap = 400): string[] {
  const out: string[] = []
  let cur = from
  while (cur <= to && out.length < cap) {
    out.push(cur)
    cur = addDays(cur, 1)
  }
  return out
}

const TIME_RE =
  /(?:^|\s)(?:at\s+)?(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?(?=\s|$)/i
// A range: "7.30am-2.30pm", "9-11am", "6pm to 8pm", "07:30 - 14:30", "from 1pm until 3pm".
const RANGE_RE =
  /(?:^|\s)(?:at\s+|from\s+)?(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?\s*(?:-|–|—|to|until|till)\s*(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?(?=\s|$)/i

type Meridiem = 'am' | 'pm' | null

function meridiemOf(raw: string | undefined): Meridiem {
  if (!raw) return null
  const m = raw.toLowerCase().replace(/\./g, '')
  return m === 'am' || m === 'pm' ? m : null
}

/** HH:MM from the pieces of a clock time, or null when they do not make one. */
function clock(hourRaw: number, minutes: number, mer: Meridiem): string | null {
  if (minutes > 59) return null
  let hour = hourRaw
  if (mer) {
    if (hour < 1 || hour > 12) return null
    if (mer === 'pm' && hour !== 12) hour += 12
    if (mer === 'am' && hour === 12) hour = 0
  } else if (hour > 23) {
    return null
  }
  return `${pad2(hour)}:${pad2(minutes)}`
}

function stripMatch(src: string, m: RegExpExecArray): string {
  const title = (src.slice(0, m.index) + ' ' + src.slice(m.index + m[0].length))
    .replace(/\s+/g, ' ')
    .replace(/\s+(at|from|@)$/i, '')
    .trim()
  return title || src
}

/**
 * Like parseTimeFromText but also understands a range such as
 * "Training 7.30am-2.30pm" or "Shift 6pm to 2am". A start with no am/pm
 * borrows it from the end ("9-11am"), flipping to the morning when that
 * would put the start after the end ("7.30-2.30pm"). Two bare numbers only
 * count as a range when both carry minutes ("07:30-14:30").
 */
export function parseTimesFromText(text: string): { title: string; time: string | null; endTime: string | null } {
  const src = text.trim().replace(/\s+/g, ' ')
  const r = RANGE_RE.exec(src)
  if (r) {
    const endMer = meridiemOf(r[6])
    const startMerGiven = meridiemOf(r[3])
    const looksLikeTimes = (endMer !== null || r[5] !== undefined) && (startMerGiven !== null || endMer !== null || r[2] !== undefined)
    if (looksLikeTimes) {
      const end = clock(Number(r[4]), r[5] ? Number(r[5]) : 0, endMer)
      let start = clock(Number(r[1]), r[2] ? Number(r[2]) : 0, startMerGiven ?? endMer)
      if (start && end && !startMerGiven && endMer === 'pm' && start >= end) {
        start = clock(Number(r[1]), r[2] ? Number(r[2]) : 0, 'am')
      }
      if (start && end && start !== end) {
        return { title: stripMatch(src, r), time: start, endTime: end }
      }
    }
  }
  const single = parseTimeFromText(src)
  return { ...single, endTime: null }
}

/**
 * Pull a start time out of free text such as "Dinner 6pm", "Dentist 9:30am"
 * or "Flight at 18:45". Returns the remaining title and HH:MM, or null time
 * when nothing that looks like a time is present.
 */
export function parseTimeFromText(text: string): { title: string; time: string | null } {
  const src = text.trim().replace(/\s+/g, ' ')
  const m = TIME_RE.exec(src)
  if (!m) return { title: src, time: null }
  const hourRaw = Number(m[1])
  const minutes = m[2] ? Number(m[2]) : 0
  const mer = m[3] ? m[3].toLowerCase().replace(/\./g, '') : null
  // A bare number with no meridiem and no minutes is probably not a time
  // ("Buy 2 tickets"), so only accept it when it has minutes like "18:45".
  if (!mer && !m[2]) return { title: src, time: null }
  if (minutes > 59) return { title: src, time: null }
  let hour = hourRaw
  if (mer) {
    if (hour < 1 || hour > 12) return { title: src, time: null }
    if (mer === 'pm' && hour !== 12) hour += 12
    if (mer === 'am' && hour === 12) hour = 0
  } else if (hour > 23) {
    return { title: src, time: null }
  }
  const title = (src.slice(0, m.index) + ' ' + src.slice(m.index + m[0].length))
    .replace(/\s+/g, ' ')
    .replace(/\s+(at|@)$/i, '')
    .trim()
  return { title: title || src, time: `${pad2(hour)}:${pad2(minutes)}` }
}

/** "18:00" -> "6pm", "18:30" -> "6:30pm", "00:15" -> "12:15am" */
export function formatTime(hhmm: string | null | undefined): string {
  if (!hhmm) return ''
  const [h, m] = hhmm.split(':').map(Number)
  if (Number.isNaN(h) || Number.isNaN(m)) return ''
  const mer = h >= 12 ? 'pm' : 'am'
  const h12 = h % 12 === 0 ? 12 : h % 12
  return m === 0 ? `${h12}${mer}` : `${h12}:${pad2(m)}${mer}`
}
