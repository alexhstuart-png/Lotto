/**
 * Countdown maths on local calendar dates (YYYY-MM-DD strings), never
 * timestamps, so a count is the same at 1am and 11pm in any time zone.
 */
import { addDays, daysBetween, parseISO, toISO } from './dates'
import { effectiveShift, type OverrideMap, type RosteredPerson } from './roster'

export interface TimeLeft {
  /** headline wording: "Today", "Tomorrow", "9 days", "3 weeks 2 days", "4 months 1 week" */
  label: string
  /** exact whole days from today to the start date (negative while under way) */
  days: number
  /** exact day count wording: "128 days" */
  daysLabel: string
  /** set while a multi day plan is under way */
  onNow: { day: number; of: number } | null
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`
}

/** Add calendar months, clamping the day to the end of the target month. */
export function addMonths(iso: string, n: number): string {
  const d = parseISO(iso)
  const day = d.getDate()
  const t = new Date(d.getFullYear(), d.getMonth() + n, 1)
  const last = new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate()
  t.setDate(Math.min(day, last))
  return toISO(t)
}

/**
 * Time left until a plan starts. Returns null once it is over (past its
 * start date, or past its end date for a multi day plan).
 */
export function timeLeft(today: string, date: string, endDate: string | null = null): TimeLeft | null {
  const days = daysBetween(today, date)
  const end = endDate && endDate > date ? endDate : date
  if (days < 0) {
    if (today > end) return null
    const of = daysBetween(date, end) + 1
    const day = daysBetween(date, today) + 1
    return { label: `On now, day ${day} of ${of}`, days, daysLabel: '', onNow: { day, of } }
  }
  const daysLabel = plural(days, 'day')
  let label: string
  if (days === 0) label = 'Today'
  else if (days === 1) label = 'Tomorrow'
  else if (days <= 13) label = plural(days, 'day')
  else if (days <= 56) {
    const w = Math.floor(days / 7)
    const d = days % 7
    label = d === 0 ? plural(w, 'week') : `${plural(w, 'week')} ${plural(d, 'day')}`
  } else {
    let m = 0
    while (addMonths(today, m + 1) <= date) m++
    const rem = daysBetween(addMonths(today, m), date)
    const w = Math.floor(rem / 7)
    label = w === 0 ? plural(m, 'month') : `${plural(m, 'month')} ${plural(w, 'week')}`
  }
  return { label, days, daysLabel, onNow: null }
}

/**
 * Day or night shifts on the person's roster strictly between today and the
 * plan date (tomorrow up to the day before), overrides included, leave and
 * days off excluded. Null when the person has no roster.
 */
export function shiftsToGo(person: RosteredPerson | null, overrides: OverrideMap, today: string, date: string): number | null {
  if (!person || !person.roster) return null
  let n = 0
  let cur = addDays(today, 1)
  let guard = 0
  while (cur < date && guard++ < 4000) {
    const s = effectiveShift(person, cur, overrides)
    if (s === 'D' || s === 'N') n++
    cur = addDays(cur, 1)
  }
  return n
}

export interface RosterChange {
  /** 'off' = currently working, counting to the next day off; 'work' = currently off, counting to the next shift */
  kind: 'off' | 'work'
  date: string
  days: number
  /** shifts between tomorrow and the day before the change (only meaningful for 'off') */
  shiftsToGo: number
}

function isWorking(s: ReturnType<typeof effectiveShift>): boolean {
  return s === 'D' || s === 'N'
}

/**
 * The next change in the viewer's roster: while on a swing, the next day off
 * (leave counts as off); while off, the next shift. Null with no roster or
 * when nothing changes within 400 days.
 */
export function nextRosterChange(person: RosteredPerson | null, overrides: OverrideMap, today: string): RosterChange | null {
  if (!person || !person.roster) return null
  const working = isWorking(effectiveShift(person, today, overrides))
  let cur = addDays(today, 1)
  for (let i = 1; i <= 400; i++) {
    const w = isWorking(effectiveShift(person, cur, overrides))
    if (w !== working) {
      return {
        kind: working ? 'off' : 'work',
        date: cur,
        days: i,
        shiftsToGo: shiftsToGo(person, overrides, today, cur) ?? 0,
      }
    }
    cur = addDays(cur, 1)
  }
  return null
}

export function rosterChangeLabel(c: RosterChange): string {
  const when = c.days === 1 ? 'tomorrow' : `in ${plural(c.days, 'day')}`
  return c.kind === 'off' ? `Days off ${when}` : `Back to work ${when}`
}

export function shiftsToGoLabel(n: number): string {
  return `${plural(n, 'shift')} to go`
}
