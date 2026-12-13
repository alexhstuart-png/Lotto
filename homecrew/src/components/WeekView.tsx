import { useMemo } from 'react'
import { addDays, longDate, parseISO, todayISO, WEEKDAYS_MON, weekdayMon } from '../lib/dates'
import { mondayOf, weekLabel } from '../lib/week'
import { describeTimes } from '../lib/duration'
import { effectiveShift, type Shift } from '../lib/roster'
import type { CalEvent, Person } from '../lib/types'
import { visibleEvent, type VisibleEvent } from '../lib/visibility'
import { eventsOn, type AppState } from '../state/store'
import { Chevron } from './MonthView'
import { ShiftTag } from './ShiftTag'

interface Props {
  state: AppState
  /** Monday of the week shown, YYYY-MM-DD */
  weekStart: string
  onWeek: (monday: string) => void
  onOpenDay: (iso: string) => void
}

/** One week as a calendar: three boxes across, Monday to Wednesday, Thursday to Saturday, then Sunday. */
export function WeekView({ state, weekStart, onWeek, onOpenDay }: Props) {
  const today = todayISO()
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)), [weekStart])
  const overrides = useMemo(() => new Map(Object.entries(state.overrides)), [state.overrides])
  const viewerId = state.user?.id ?? null
  const peopleById = useMemo(() => new Map(state.people.map((p) => [p.id, p])), [state.people])
  const peopleByUser = useMemo(() => new Map(state.people.filter((p) => p.user_id).map((p) => [p.user_id as string, p])), [state.people])
  const whoFor = (e: CalEvent & VisibleEvent): Person | undefined =>
    (e.person_id ? peopleById.get(e.person_id) : undefined) ?? (e.owner_id ? peopleByUser.get(e.owner_id) : undefined)

  return (
    <div>
      <div className="month-head">
        <button type="button" className="btn btn-ghost btn-icon" onClick={() => onWeek(addDays(weekStart, -7))} aria-label="Previous week">
          <Chevron dir="left" />
        </button>
        <h2 aria-live="polite">{weekLabel(weekStart)}</h2>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => onWeek(mondayOf(today))}>
          This week
        </button>
        <button type="button" className="btn btn-ghost btn-icon" onClick={() => onWeek(addDays(weekStart, 7))} aria-label="Next week">
          <Chevron dir="right" />
        </button>
      </div>
      <div className="week-grid" role="grid" aria-label="Days this week">
        {days.map((iso) => {
          const d = parseISO(iso)
          const shifts = state.people
            .map((p) => ({ person: p, shift: effectiveShift(p, iso, overrides) }))
            .filter((x): x is { person: Person; shift: Shift } => x.shift !== null)
          const plans = eventsOn(state.events, iso)
            .map((e) => visibleEvent(e, viewerId))
            .filter((e): e is CalEvent & VisibleEvent => e !== null)
          const note = state.dayNotes[iso] ?? ''
          const tint = shifts[0]?.shift
          return (
            <button
              type="button"
              role="gridcell"
              key={iso}
              className={`cell wcell${iso === today ? ' today' : ''}${tint ? ` tint-${tint}` : ''}`}
              onClick={() => onOpenDay(iso)}
              aria-label={`${longDate(iso)}${plans.length ? `, ${plans.length} plan${plans.length === 1 ? '' : 's'}` : ''}${note ? ', has a note' : ''}`}
            >
              <div className="daynum">
                <span>{d.getDate()}</span>
                <span className="dow">{WEEKDAYS_MON[weekdayMon(iso)]}</span>
              </div>
              {shifts.length > 0 && (
                <div className="tags">
                  {shifts.map(({ person, shift }) => (
                    <ShiftTag key={person.id} shift={shift} color={person.color} personName={person.name} />
                  ))}
                </div>
              )}
              {plans.length > 0 && (
                <div className="chips">
                  {plans.map((e) => (
                    <span key={e.id} className={`chip${e.busy ? ' busy' : ''}${e.countdown ? ' cd' : ''}`} style={{ '--person': whoFor(e)?.color } as React.CSSProperties}>
                      {e.start_time ? <span className="chip-time">{describeTimes(e)}</span> : null}
                      {e.title}
                    </span>
                  ))}
                </div>
              )}
              {note && <div className="wnote">{note}</div>}
            </button>
          )
        })}
      </div>
    </div>
  )
}
