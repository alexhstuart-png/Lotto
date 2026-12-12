// Plan durations. Picking one fills in the end of a plan: an end time for
// timed plans ("Dinner 6pm" + 2 hours = 6pm to 8pm) or an end date for
// whole-day plans (3 days = Fri to Sun). The result is stored as the plain
// start_time / end_date / end_time columns, so nothing else needs to know
// a duration was used.
import { addDays, daysBetween, formatTime, shortDate } from './dates'

export type Duration = { unit: 'minutes'; amount: number } | { unit: 'days'; amount: number }

export interface DurationOption {
  key: string
  label: string
  duration: Duration
}

export const DURATION_OPTIONS: DurationOption[] = [
  { key: '30m', label: '30 minutes', duration: { unit: 'minutes', amount: 30 } },
  { key: '1h', label: '1 hour', duration: { unit: 'minutes', amount: 60 } },
  { key: '1h30', label: '1.5 hours', duration: { unit: 'minutes', amount: 90 } },
  { key: '2h', label: '2 hours', duration: { unit: 'minutes', amount: 120 } },
  { key: '3h', label: '3 hours', duration: { unit: 'minutes', amount: 180 } },
  { key: '4h', label: '4 hours', duration: { unit: 'minutes', amount: 240 } },
  { key: '6h', label: '6 hours', duration: { unit: 'minutes', amount: 360 } },
  { key: '8h', label: '8 hours', duration: { unit: 'minutes', amount: 480 } },
  { key: '1d', label: 'All day', duration: { unit: 'days', amount: 1 } },
  { key: '2d', label: '2 days', duration: { unit: 'days', amount: 2 } },
  { key: '3d', label: '3 days', duration: { unit: 'days', amount: 3 } },
  { key: '4d', label: '4 days', duration: { unit: 'days', amount: 4 } },
  { key: '5d', label: '5 days', duration: { unit: 'days', amount: 5 } },
  { key: '1w', label: '1 week', duration: { unit: 'days', amount: 7 } },
  { key: '2w', label: '2 weeks', duration: { unit: 'days', amount: 14 } },
]

/** Start time used when a timed duration is chosen but no time was given. */
export const DEFAULT_START = '09:00'

export interface Span {
  start_time: string | null
  end_date: string | null
  end_time: string | null
}

export interface SpanLike extends Span {
  date: string
}

const MINUTES_IN_DAY = 24 * 60

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number)
  return h * 60 + m
}

function fromMinutes(total: number): string {
  const h = Math.floor(total / 60)
  const m = total % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

export function isTimedDuration(key: string): boolean {
  return DURATION_OPTIONS.find((o) => o.key === key)?.duration.unit === 'minutes'
}

/**
 * Fill in the end of a plan from its start and a duration key. An unknown or
 * empty key leaves the plan open ended. A timed duration with no start time
 * starts at DEFAULT_START. Timed plans that run past midnight end on a later
 * date; whole-day plans keep whatever start time was given.
 */
export function applyDuration(date: string, startTime: string | null, key: string): Span {
  const option = DURATION_OPTIONS.find((o) => o.key === key)
  if (!option) return { start_time: startTime, end_date: null, end_time: null }
  const { unit, amount } = option.duration
  if (unit === 'days') {
    // "All day" drops the time; longer stays keep it as the time things start.
    if (amount <= 1) return { start_time: null, end_date: null, end_time: null }
    return { start_time: startTime, end_date: addDays(date, amount - 1), end_time: null }
  }
  const start = startTime ?? DEFAULT_START
  const total = toMinutes(start) + amount
  const dayOffset = Math.floor(total / MINUTES_IN_DAY)
  return {
    start_time: start,
    end_date: dayOffset > 0 ? addDays(date, dayOffset) : null,
    end_time: fromMinutes(total % MINUTES_IN_DAY),
  }
}

/** The duration key that produces this plan's span exactly, or '' when none does. */
export function durationKeyOf(plan: SpanLike): string {
  const end = plan.end_date ?? plan.date
  if (plan.end_time && plan.start_time) {
    const minutes = daysBetween(plan.date, end) * MINUTES_IN_DAY + toMinutes(plan.end_time) - toMinutes(plan.start_time)
    return DURATION_OPTIONS.find((o) => o.duration.unit === 'minutes' && o.duration.amount === minutes)?.key ?? ''
  }
  if (end !== plan.date) {
    const days = daysBetween(plan.date, end) + 1
    return DURATION_OPTIONS.find((o) => o.duration.unit === 'days' && o.duration.amount === days)?.key ?? ''
  }
  return ''
}

/** True when the end time is wrong for the dates: before or at the start on the same day. */
export function endTimeInvalid(plan: SpanLike): boolean {
  if (!plan.end_time) return false
  if (!plan.start_time) return true
  const end = plan.end_date ?? plan.date
  return end === plan.date && plan.end_time <= plan.start_time
}

/**
 * One line that says when a plan runs: "6pm to 8pm", "10pm to 2am Sat 24 Apr",
 * "Fri 23 Apr to Sun 25 Apr", "6pm" or "All day".
 */
export function describeSpan(plan: SpanLike): string {
  const end = plan.end_date ?? plan.date
  if (plan.start_time && plan.end_time) {
    const later = end !== plan.date ? ` ${shortDate(end)}` : ''
    return `${formatTime(plan.start_time)} to ${formatTime(plan.end_time)}${later}`
  }
  if (end !== plan.date) return `${shortDate(plan.date)} to ${shortDate(end)}`
  return plan.start_time ? formatTime(plan.start_time) : 'All day'
}

/** Just the clock part for a list: "7:30am to 2:30pm", "6pm" or "All day". */
export function describeTimes(plan: Pick<SpanLike, 'start_time' | 'end_time'>): string {
  if (!plan.start_time) return 'All day'
  return plan.end_time ? `${formatTime(plan.start_time)} to ${formatTime(plan.end_time)}` : formatTime(plan.start_time)
}
