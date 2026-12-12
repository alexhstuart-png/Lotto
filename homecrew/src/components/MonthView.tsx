import { useCallback, useMemo } from 'react'
import { formatTime, longDate, monthGrid, monthLabel, shortDate, todayISO, WEEKDAYS_MON, ymFrom } from '../lib/dates'
import { effectiveShift, type Shift } from '../lib/roster'
import { visibleEvent, type VisibleEvent } from '../lib/visibility'
import type { CalEvent, Person } from '../lib/types'
import { LOCKED_MESSAGE } from '../lib/billing'
import { canWrite, householdCopy, saveMonthNote, showWhosHome, type AppState } from '../state/store'
import { WhosHome } from './WhosHome'
import { CountdownStrip } from './CountdownStrip'
import { GratitudeCard } from './GratitudeCard'
import { ShiftTag } from './ShiftTag'
import { useAutosaveText } from './useAutosave'

interface Props {
  state: AppState
  year: number
  month0: number
  onMove: (year: number, month0: number) => void
  onOpenDay: (iso: string) => void
  /** dates (mine) that have a gratitude entry */
  gratitudeDates: ReadonlySet<string>
  /** when set, show the backup prompt card for this local date */
  promptDate: string | null
  onWriteGratitude: (date: string) => void
}

const MAX_CHIPS = 2

export function MonthView({ state, year, month0, onMove, onOpenDay, gratitudeDates, promptDate, onWriteGratitude }: Props) {
  const grid = useMemo(() => monthGrid(year, month0), [year, month0])
  const today = todayISO()
  const overrides = useMemo(() => new Map(Object.entries(state.overrides)), [state.overrides])
  const peopleById = useMemo(() => new Map(state.people.map((p) => [p.id, p])), [state.people])
  const ym = ymFrom(year, month0)
  const copy = householdCopy(state)
  const viewerId = state.user?.id ?? null
  const peopleByUser = useMemo(() => new Map(state.people.filter((p) => p.user_id).map((p) => [p.user_id as string, p])), [state.people])
  // Only what this viewer may see; busy plans become "Busy", private ones vanish.
  const visible = useMemo(
    () => state.events.map((e) => visibleEvent(e, viewerId)).filter((e): e is CalEvent & VisibleEvent => e !== null),
    [state.events, viewerId],
  )

  const eventsByDay = useMemo(() => {
    const first = grid[0][0].iso
    const last = grid[grid.length - 1][6].iso
    const map = new Map<string, (CalEvent & VisibleEvent)[]>()
    for (const row of grid) for (const c of row) map.set(c.iso, [])
    for (const e of visible) {
      const end = e.end_date ?? e.date
      if (end < first || e.date > last) continue
      for (const row of grid) {
        for (const c of row) {
          if (c.iso >= e.date && c.iso <= end) map.get(c.iso)!.push(e)
        }
      }
    }
    return map
  }, [grid, visible])

  const prev = () => (month0 === 0 ? onMove(year - 1, 11) : onMove(year, month0 - 1))
  const next = () => (month0 === 11 ? onMove(year + 1, 0) : onMove(year, month0 + 1))
  const goToday = () => {
    const d = new Date()
    onMove(d.getFullYear(), d.getMonth())
  }

  const monthEvents = useMemo(
    () => visible.filter((e) => (e.end_date ?? e.date) >= `${ym}-01` && e.date <= `${ym}-31`),
    [visible, ym],
  )
  /** The person a plan is about: its person, else its owner's own entry, else nobody. */
  const whoFor = (e: CalEvent & VisibleEvent): Person | undefined =>
    (e.person_id ? peopleById.get(e.person_id) : undefined) ?? (e.owner_id ? peopleByUser.get(e.owner_id) : undefined)

  return (
    <div>
      {promptDate && canWrite(state) && <GratitudeCard date={promptDate} onWrite={() => onWriteGratitude(promptDate)} />}
      <CountdownStrip state={state} onOpenDay={onOpenDay} />
      {showWhosHome(state) && <WhosHome state={state} onOpenDay={onOpenDay} />}
      <div className="month-head">
        <button type="button" className="btn btn-ghost btn-icon" onClick={prev} aria-label="Previous month">
          <Chevron dir="left" />
        </button>
        <h2 aria-live="polite">{monthLabel(year, month0)}</h2>
        <button type="button" className="btn btn-ghost btn-sm" onClick={goToday}>
          Today
        </button>
        <button type="button" className="btn btn-ghost btn-icon" onClick={next} aria-label="Next month">
          <Chevron dir="right" />
        </button>
      </div>
      <div className="weekdays" aria-hidden="true">
        {WEEKDAYS_MON.map((d) => (
          <div key={d}>{d}</div>
        ))}
      </div>
      <div className="grid" role="grid" aria-label={monthLabel(year, month0)}>
        {grid.map((row, ri) => (
          <div key={ri} role="row" style={{ display: 'contents' }}>
            {row.map((cell) => {
              const dayEvents = eventsByDay.get(cell.iso) ?? []
              const shifts = state.people
                .map((p) => ({ person: p, shift: effectiveShift(p, cell.iso, overrides) }))
                .filter((x): x is { person: Person; shift: Shift } => x.shift !== null)
              const tint = shifts[0]?.shift
              const hasNote = Boolean(state.dayNotes[cell.iso])
              const hasGratitude = gratitudeDates.has(cell.iso)
              const more = dayEvents.length - MAX_CHIPS
              return (
                <button
                  type="button"
                  role="gridcell"
                  key={cell.iso}
                  className={`cell${cell.inMonth ? '' : ' out'}${cell.iso === today ? ' today' : ''}${tint ? ` tint-${tint}` : ''}`}
                  onClick={() => onOpenDay(cell.iso)}
                  aria-label={`${longDate(cell.iso)}${dayEvents.length ? `, ${dayEvents.length} plan${dayEvents.length === 1 ? '' : 's'}` : ''}${hasNote ? ', has a note' : ''}${hasGratitude ? ', gratitude written' : ''}`}
                >
                  {hasGratitude && (
                    <span className="gmark" aria-hidden="true">
                      <HeartIcon />
                    </span>
                  )}
                  <div className="daynum">
                    <span>{cell.day}</span>
                    {hasNote && <span className="note-mark">Note</span>}
                  </div>
                  {shifts.length > 0 && (
                    <div className="tags">
                      {shifts.map(({ person, shift }) => (
                        <ShiftTag key={person.id} shift={shift} color={person.color} personName={person.name} />
                      ))}
                    </div>
                  )}
                  {dayEvents.length > 0 && (
                    <div className="chips">
                      {dayEvents.slice(0, MAX_CHIPS).map((e) => (
                        <span
                          key={e.id}
                          className={`chip${e.busy ? ' busy' : ''}${e.countdown ? ' cd' : ''}`}
                          title={e.countdown ? 'Counting down' : undefined}
                          style={{ '--person': whoFor(e)?.color } as React.CSSProperties}
                        >
                          {e.title}
                        </span>
                      ))}
                      {more > 0 && <span className="more">+{more} more</span>}
                    </div>
                  )}
                </button>
              )
            })}
          </div>
        ))}
      </div>

      <section className="section" aria-labelledby="agenda-h">
        <h3 id="agenda-h">Plans in {monthLabel(year, month0)}</h3>
        {monthEvents.length === 0 ? (
          <div className="empty">{copy.noPlans}</div>
        ) : (
          <ul className="agenda">
            {monthEvents.map((e) => {
              const person = whoFor(e)
              return (
                <li key={e.id}>
                  <button type="button" onClick={() => onOpenDay(e.date)} aria-label={`Open ${shortDate(e.date)}`}>
                    <span className="when">
                      {shortDate(e.date)}
                      {e.end_date && e.end_date !== e.date ? <><br />to {shortDate(e.end_date)}</> : null}
                    </span>
                    <span className="what">
                      <span className={`title${e.busy ? ' busy-label' : ''}`}>
                        {e.start_time ? `${formatTime(e.start_time)} ` : ''}
                        {e.title}
                      </span>
                      <span className="meta">
                        <span className="who">
                          <span className="dot" style={{ '--person': person?.color ?? 'var(--muted)' } as React.CSSProperties} aria-hidden="true" />
                          {person ? person.name : 'Everyone'}
                        </span>
                        {e.note ? ` · ${e.note}` : ''}
                        {!e.busy && e.visibility !== 'shared' && e.mine ? ` · ${e.visibility === 'busy' ? 'Busy only' : 'Private'}` : ''}
                      </span>
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      <MonthNotes ym={ym} remote={state.monthNotes[ym] ?? ''} label={monthLabel(year, month0)} locked={!canWrite(state)} />
    </div>
  )
}

function MonthNotes({ ym, remote, label, locked }: { ym: string; remote: string; label: string; locked: boolean }) {
  const save = useCallback((v: string) => saveMonthNote(ym, v), [ym])
  const { text, onChange, flush, status } = useAutosaveText(remote, save)
  return (
    <section className="section" aria-labelledby="mnotes-h">
      <h3 id="mnotes-h">Notes for {label}</h3>
      <textarea
        className="textarea"
        aria-label={`Notes for ${label}`}
        placeholder={locked ? LOCKED_MESSAGE : 'Anything to remember this month: school holidays, bills, who is picking up the kids...'}
        maxLength={8000}
        value={text}
        readOnly={locked}
        aria-readonly={locked || undefined}
        title={locked ? LOCKED_MESSAGE : undefined}
        onChange={(e) => onChange(e.target.value)}
        onBlur={() => void flush()}
      />
      <div className="saving" aria-live="polite">
        {status === 'saving' ? 'Saving...' : status === 'saved' ? 'Saved' : ''}
      </div>
    </section>
  )
}

export function HeartIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
      <path d="M12 21s-7.5-4.6-9.5-9.2C1 7.9 3.6 4.5 7.1 4.5c1.9 0 3.5 1 4.9 2.6 1.4-1.6 3-2.6 4.9-2.6 3.5 0 6.1 3.4 4.6 7.3C19.5 16.4 12 21 12 21z" />
    </svg>
  )
}

export function Chevron({ dir }: { dir: 'left' | 'right' }) {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
      <path
        d={dir === 'left' ? 'M12.5 4l-6 6 6 6' : 'M7.5 4l6 6-6 6'}
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </svg>
  )
}
