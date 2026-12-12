import { useMemo } from 'react'
import { addDays, eachDay, parseISO, todayISO, WEEKDAYS_MON, weekdayMon } from '../lib/dates'
import { effectiveShift, SHIFT_LABEL } from '../lib/roster'
import { householdCopy, type AppState } from '../state/store'

interface Props {
  state: AppState
  onOpenDay: (iso: string) => void
}

const DAYS = 14

/**
 * A two week strip, one row per rostered person, so you can see at a glance
 * who is on days, nights, off or on leave. Scrolls sideways on its own.
 */
export function WhosHome({ state, onOpenDay }: Props) {
  const copy = householdCopy(state)
  const rostered = state.people.filter((p) => p.roster)
  const today = todayISO()
  const days = useMemo(() => eachDay(today, addDays(today, DAYS - 1)), [today])
  const overrides = useMemo(() => new Map(Object.entries(state.overrides)), [state.overrides])
  if (rostered.length === 0) return null

  return (
    <section className="whoshome" aria-label={copy.whosHomeLabel}>
      <div className="whoshome-title">{copy.whosHomeLabel}</div>
      <div className="whoshome-scroll">
        <table className="whoshome-table">
          <thead>
            <tr>
              <th scope="col" className="whoshome-name">
                <span className="visually-hidden">Person</span>
              </th>
              {days.map((iso) => {
                const d = parseISO(iso)
                return (
                  <th scope="col" key={iso} className={iso === today ? 'today' : ''}>
                    <span className="wd">{WEEKDAYS_MON[weekdayMon(iso)]}</span>
                    <span className="dn">{d.getDate()}</span>
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {rostered.map((p) => (
              <tr key={p.id}>
                <th scope="row" className="whoshome-name">
                  <span className="dot" style={{ '--person': p.color } as React.CSSProperties} aria-hidden="true" />
                  <span>{p.name}</span>
                </th>
                {days.map((iso) => {
                  const s = effectiveShift(p, iso, overrides)
                  return (
                    <td key={iso}>
                      <button
                        type="button"
                        className={`whoshome-cell${s ? ` s-${s}` : ''}`}
                        onClick={() => onOpenDay(iso)}
                        aria-label={`${p.name}, ${WEEKDAYS_MON[weekdayMon(iso)]} ${parseISO(iso).getDate()}: ${s ? SHIFT_LABEL[s] : 'no shift'}`}
                      >
                        {s ?? ''}
                      </button>
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
