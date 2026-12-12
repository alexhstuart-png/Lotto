/**
 * Pure helpers for the gratitude feature: local time in a time zone,
 * which summary is due, streaks and word counts. No React, no network.
 */
import { addDays } from './dates'

export interface GratitudeEntry {
  id: string
  user_id: string
  household_id: string
  date: string
  item1: string
  item2: string
  created_at: string
  updated_at: string
}

export interface LocalNow {
  /** YYYY-MM-DD in the zone */
  date: string
  /** HH:MM in the zone */
  time: string
}

/** The wall clock date and time of `now` in an IANA time zone. Falls back to the device zone on a bad name. */
export function localNow(now: Date, timeZone: string): LocalNow {
  let parts: Intl.DateTimeFormatPart[]
  const opts: Intl.DateTimeFormatOptions = {
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
  }
  try {
    parts = new Intl.DateTimeFormat('en-GB', { ...opts, timeZone }).formatToParts(now)
  } catch {
    parts = new Intl.DateTimeFormat('en-GB', opts).formatToParts(now)
  }
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '00'
  const hour = get('hour') === '24' ? '00' : get('hour')
  return { date: `${get('year')}-${get('month')}-${get('day')}`, time: `${hour}:${get('minute')}` }
}

export function deviceTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Australia/Perth'
  } catch {
    return 'Australia/Perth'
  }
}

export function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone: tz })
    return true
  } catch {
    return false
  }
}

/** True once the local clock has reached the reminder time today. */
export function reminderHasPassed(local: LocalNow, reminderTime: string): boolean {
  return local.time >= reminderTime
}

/** Should the in-app backup card show? Reminders on, time passed, nothing written today. */
export function backupPromptDue(local: LocalNow, remindersOn: boolean, reminderTime: string, hasEntryToday: boolean): boolean {
  return remindersOn && !hasEntryToday && reminderHasPassed(local, reminderTime)
}

export function previousMonth(ym: string): string {
  const [y, m] = ym.split('-').map(Number)
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`
}

export function ymOfDate(iso: string): string {
  return iso.slice(0, 7)
}

export type DueSummary = { kind: 'year'; year: number } | { kind: 'month'; ym: string } | null

/**
 * Which summary should greet the user, if any. The year memory for the
 * previous year wins over December's monthly summary so they never stack.
 *
 * - month: due when last_month_summary_seen is older than the previous
 *   month (or unset) and that month has at least one entry.
 * - year: due when it is a new year, last_year_memory_seen is older than
 *   the previous year (or unset) and that year has at least one entry.
 */
export function whichSummaryIsDue(args: {
  todayLocal: string
  lastMonthSeen: string | null
  lastYearSeen: number | null
  monthHasEntries: (ym: string) => boolean
  yearHasEntries: (year: number) => boolean
}): DueSummary {
  const thisYm = ymOfDate(args.todayLocal)
  const prevYm = previousMonth(thisYm)
  const thisYear = Number(thisYm.slice(0, 4))
  const prevYear = thisYear - 1

  const yearDue = (args.lastYearSeen === null || args.lastYearSeen < prevYear) && args.yearHasEntries(prevYear)
  if (yearDue) return { kind: 'year', year: prevYear }

  const monthDue = (args.lastMonthSeen === null || args.lastMonthSeen < prevYm) && args.monthHasEntries(prevYm)
  if (monthDue) return { kind: 'month', ym: prevYm }
  return null
}

/** Longest run of consecutive dates. */
export function longestStreak(dates: string[]): number {
  const uniq = Array.from(new Set(dates)).sort()
  let best = 0
  let run = 0
  let prev: string | null = null
  for (const d of uniq) {
    run = prev && addDays(prev, 1) === d ? run + 1 : 1
    if (run > best) best = run
    prev = d
  }
  return best
}

/** Current streak ending on `today` (0 when nothing today). */
export function currentStreak(dates: string[], today: string): number {
  const set = new Set(dates)
  let n = 0
  let cur = today
  while (set.has(cur)) {
    n++
    cur = addDays(cur, -1)
  }
  return n
}

const STOP_WORDS = new Set(
  (
    'a an and are as at be been being but by did do does for from had has have he her hers him his how i if in into is it its ' +
    'just me mine my myself no not of on or our ours out over she so that the their theirs them then there these they this those ' +
    'to too up us very was we were what when where which who whom why will with would you your yours yourself am also about after ' +
    'again all any because before can could get got going good great had having here im ive its lot lots more most much new now ' +
    'off one only other really same some something still such than thats today tonight was way well went what while yes yet'
  ).split(' '),
)

export interface WordCount {
  word: string
  count: number
}

/** Most common words across entries, with short and common words removed. */
export function topWords(texts: string[], limit = 12): WordCount[] {
  const counts = new Map<string, number>()
  for (const t of texts) {
    const words = t
      .toLowerCase()
      .replace(/[’']/g, '')
      .split(/[^a-z0-9À-ɏ]+/)
      .filter((w) => w.length >= 3 && !STOP_WORDS.has(w) && !/^\d+$/.test(w))
    for (const w of words) counts.set(w, (counts.get(w) ?? 0) + 1)
  }
  return Array.from(counts, ([word, count]) => ({ word, count }))
    .sort((a, b) => b.count - a.count || a.word.localeCompare(b.word))
    .slice(0, limit)
}

/** Entries grouped by YYYY-MM, oldest month first, each month sorted by date. */
export function groupByMonth(entries: GratitudeEntry[]): { ym: string; entries: GratitudeEntry[] }[] {
  const map = new Map<string, GratitudeEntry[]>()
  for (const e of [...entries].sort((a, b) => a.date.localeCompare(b.date))) {
    const ym = ymOfDate(e.date)
    if (!map.has(ym)) map.set(ym, [])
    map.get(ym)!.push(e)
  }
  return Array.from(map, ([ym, list]) => ({ ym, entries: list })).sort((a, b) => a.ym.localeCompare(b.ym))
}

export interface YearStats {
  days: number
  longestStreak: number
  words: WordCount[]
}

export function yearStats(entries: GratitudeEntry[]): YearStats {
  return {
    days: new Set(entries.map((e) => e.date)).size,
    longestStreak: longestStreak(entries.map((e) => e.date)),
    words: topWords(entries.flatMap((e) => [e.item1, e.item2])),
  }
}
