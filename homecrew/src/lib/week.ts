// Week view helpers: which Monday a day belongs to, and how a week is named.
import { addDays, MONTHS_SHORT, parseISO, weekdayMon } from './dates'

/** Monday of the week that holds `iso`. */
export function mondayOf(iso: string): string {
  return addDays(iso, -weekdayMon(iso))
}

/** "Mon 14 to Sun 20 Dec", or "Mon 28 Dec to Sun 3 Jan" across a month end. */
export function weekLabel(monday: string): string {
  const a = parseISO(monday)
  const b = parseISO(addDays(monday, 6))
  const sameMonth = a.getMonth() === b.getMonth()
  const year = a.getFullYear() === b.getFullYear() ? ` ${b.getFullYear()}` : ` ${a.getFullYear()} to ${b.getFullYear()}`
  if (sameMonth) return `Mon ${a.getDate()} to Sun ${b.getDate()} ${MONTHS_SHORT[a.getMonth()]}${year}`
  return `Mon ${a.getDate()} ${MONTHS_SHORT[a.getMonth()]} to Sun ${b.getDate()} ${MONTHS_SHORT[b.getMonth()]}${year}`
}
