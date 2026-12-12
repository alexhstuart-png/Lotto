// Plan spans: how a plan's start time, end time and end date are described
// and checked. The columns are plain start_time / end_date / end_time on
// cal_events, so nothing else needs to know about this module.
import { formatTime, shortDate } from './dates'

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
