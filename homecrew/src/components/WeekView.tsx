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

/** One week as a list of days: shifts, plans and the day note, one tap opens the day. */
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
      <ol className="week" aria-label="Days this week">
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
          const empty = shifts.length === 0 && plans.length === 0 && !note
          return (
            <li key={iso} className={`${iso === today ? 'today' : ''}${tint ? ` tint-${tint}` : ''}`}>
              <button type="button" onClick={() => onOpenDay(iso)} aria-label={`Open ${longDate(iso)}`}>
                <span className="wday" aria-hidden="true">
                  <span className="dn">{WEEKDAYS_MON[weekdayMon(iso)]}</span>
                  <span className="num">{d.getDate()}</span>
                </span>
                <span className="wbody">
                  {shifts.length > 0 && (
                    <span className="wshifts">
                      {shifts.map(({ person, shift }) => (
                        <span key={person.id} className="who">
                          <ShiftTag shift={shift} color={person.color} personName={person.name} large />
                          {person.name}
                        </span>
                      ))}
                    </span>
                  )}
                  {plans.map((e) => {
                    const person = whoFor(e)
                    return (
                      <span key={e.id} className="wplan">
                        <span className="wtime">{describeTimes(e)}</span>
                        <span className={`wtitle${e.busy ? ' busy-label' : ''}`}>{e.title}</span>
                        <span className="who">
                          <span className="dot" style={{ '--person': person?.color ?? 'var(--muted)' } as React.CSSProperties} aria-hidden="true" />
                          {person ? person.name : 'Everyone'}
                        </span>
                      </span>
                    )
                  })}
                  {note && <span className="wnote">{note}</span>}
                  {empty && <span className="wempty">Nothing on</span>}
                </span>
              </button>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
