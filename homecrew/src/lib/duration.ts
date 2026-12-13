// Plan spans: how a plan's start time, end time and end date are described
// and checked. The columns are plain start_time / end_date / end_time on
// cal_events, so nothing else needs to know about this module.
import { daysBetween, formatTime, shortDate } from './dates'

export interface Span {
  start_time: string | null
  end_date: string | null
  end_time: string | null
}

export interface SpanLike extends Span {
  date: string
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

/** How long a plan runs, for the right edge of a list row: "8h", "1h 30m", "45m", "3 days" or "" when there is nothing to say. */
export function durationLabel(plan: SpanLike): string {
  const end = plan.end_date ?? plan.date
  const days = Math.max(0, daysBetween(plan.date, end))
  if (plan.start_time && plan.end_time) {
    const [sh, sm] = plan.start_time.split(':').map(Number)
    const [eh, em] = plan.end_time.split(':').map(Number)
    const mins = days * 1440 + (eh * 60 + em) - (sh * 60 + sm)
    if (mins <= 0) return ''
    const h = Math.floor(mins / 60)
    const m = mins % 60
    return h === 0 ? `${m}m` : m === 0 ? `${h}h` : `${h}h ${m}m`
  }
  if (days > 0) return `${days + 1} days`
  return ''
}
