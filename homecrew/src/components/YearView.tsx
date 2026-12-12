import { useMemo, useState } from 'react'
import { daysInMonth, firstOfMonth, MONTHS, todayISO, weekdayMon } from '../lib/dates'
import { effectiveShift, type Shift } from '../lib/roster'
import { enabledShifts, shiftLabel } from '../lib/shiftTypes'
import type { Person } from '../lib/types'
import { householdCopy, type AppState, shiftTypesOf } from '../state/store'
import { Chevron } from './MonthView'
import { ShiftTag } from './ShiftTag'

interface Props {
  state: AppState
  year: number
  onYear: (year: number) => void
  onOpenMonth: (year: number, month0: number) => void
}

export function YearView({ state, year, onYear, onOpenMonth }: Props) {
  const types = shiftTypesOf(state)
  const rostered = useMemo(() => state.people.filter((p) => p.roster), [state.people])
  const [personId, setPersonId] = useState<string | null>(null)
  // Fall back to the first rostered person when none is chosen or the chosen one lost their roster.
  const person = rostered.find((p) => p.id === personId) ?? rostered[0] ?? null
  const overrides = useMemo(() => new Map(Object.entries(state.overrides)), [state.overrides])
  const today = todayISO()

  return (
    <div>
      <div className="year-head">
        <button type="button" className="btn btn-ghost btn-icon" onClick={() => onYear(year - 1)} aria-label="Previous year">
          <Chevron dir="left" />
        </button>
        <h2 aria-live="polite">{year}</h2>
        <button type="button" className="btn btn-ghost btn-icon" onClick={() => onYear(year + 1)} aria-label="Next year">
          <Chevron dir="right" />
        </button>
      </div>
      {rostered.length > 1 && (
        <div className="seg-wrap" style={{ marginBottom: 10 }}>
          <div className="seg" role="group" aria-label="Show roster for">
            {rostered.map((p) => (
              <button key={p.id} type="button" aria-pressed={p.id === person?.id} onClick={() => setPersonId(p.id)}>
                {p.name}
              </button>
            ))}
          </div>
        </div>
      )}
      {rostered.length === 0 && <p className="hint">{householdCopy(state).noRosters}</p>}
      {person && (
        <div className="legend" aria-label="Legend">
          <span className="who">
            <span className="dot" style={{ '--person': person.color } as React.CSSProperties} aria-hidden="true" /> {person.name}
          </span>
          {enabledShifts(types).map((s) => (
            <span key={s} className="who">
              <ShiftTag shift={s} /> {shiftLabel(types, s)}
            </span>
          ))}
        </div>
      )}
      <div className="year-grid">
        {MONTHS.map((name, m) => (
          <MiniMonth key={m} year={year} month0={m} name={name} person={person} overrides={overrides} today={today} onOpen={() => onOpenMonth(year, m)} />
        ))}
      </div>
    </div>
  )
}

function MiniMonth({
  year,
  month0,
  name,
  person,
  overrides,
  today,
  onOpen,
}: {
  year: number
  month0: number
  name: string
  person: Person | null
  overrides: Map<string, Shift>
  today: string
  onOpen: () => void
}) {
  const lead = weekdayMon(firstOfMonth(year, month0))
  const n = daysInMonth(year, month0)
  const cells: (string | null)[] = []
  for (let i = 0; i < lead; i++) cells.push(null)
  for (let d = 1; d <= n; d++) cells.push(`${year}-${String(month0 + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`)
  return (
    <button type="button" className="mini" onClick={onOpen} aria-label={`Open ${name} ${year}`}>
      <h4>{name}</h4>
      <div className="mini-grid" aria-hidden="true">
        {cells.map((iso, i) => {
          if (!iso) return <span key={`e${i}`} className="empty-day" />
          const s = person ? effectiveShift(person, iso, overrides) : null
          return (
            <span key={iso} className={`${s ? `s-${s}` : ''}${iso === today ? ' today' : ''}`}>
              {Number(iso.slice(8))}
            </span>
          )
        })}
      </div>
    </button>
  )
}
