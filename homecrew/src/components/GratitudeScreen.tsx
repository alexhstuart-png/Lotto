import { useEffect, useState } from 'react'
import { MONTHS } from '../lib/dates'
import { localNow } from '../lib/gratitude'
import { effectiveSettings, loadMyEntries, loadMyGratitudeDates, myEntryOn, type AppState, type DueSummaryWithEntries } from '../state/store'
import { showToast } from '../state/toast'
import { GratitudeSheet } from './GratitudeSheet'
import { SummaryScreen } from './SummaryScreen'

interface Props {
  state: AppState
}

/** History screen: reopen any month summary or year memory. */
export function GratitudeScreen({ state }: Props) {
  const [dates, setDates] = useState<string[] | null>(null)
  const [open, setOpen] = useState<DueSummaryWithEntries | null>(null)
  const [writing, setWriting] = useState(false)
  const settings = effectiveSettings(state)
  const [today] = useState(() => localNow(new Date(), settings.timezone).date)
  const todays = myEntryOn(state, today)

  useEffect(() => {
    let alive = true
    loadMyGratitudeDates()
      .then((d) => alive && setDates(d))
      .catch((e: unknown) => showToast(e instanceof Error ? e.message : 'Could not load history'))
    return () => {
      alive = false
    }
  }, [state.version])

  const months = new Map<string, number>()
  const years = new Map<number, number>()
  for (const d of dates ?? []) {
    const ym = d.slice(0, 7)
    months.set(ym, (months.get(ym) ?? 0) + 1)
    const y = Number(d.slice(0, 4))
    years.set(y, (years.get(y) ?? 0) + 1)
  }
  const monthList = Array.from(months).sort((a, b) => b[0].localeCompare(a[0]))
  const yearList = Array.from(years).sort((a, b) => b[0] - a[0])

  async function openMonth(ym: string) {
    try {
      const entries = await loadMyEntries(`${ym}-01`, `${ym}-31`)
      setOpen({ kind: 'month', ym, entries })
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Could not load that month')
    }
  }
  async function openYear(year: number) {
    try {
      const entries = await loadMyEntries(`${year}-01-01`, `${year}-12-31`)
      setOpen({ kind: 'year', year, entries })
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Could not load that year')
    }
  }

  return (
    <div>
      <section className="card" aria-labelledby="gtoday-h">
        <h2 id="gtoday-h">Today</h2>
        {todays ? (
          <>
            <ol className="todays">
              <li>{todays.item1}</li>
              <li>{todays.item2}</li>
            </ol>
            <button type="button" className="btn btn-sm" onClick={() => setWriting(true)}>
              Edit today's entry
            </button>
          </>
        ) : (
          <>
            <p className="hint">What are 2 things you were grateful for today?</p>
            <button type="button" className="btn btn-primary" onClick={() => setWriting(true)}>
              Write them
            </button>
          </>
        )}
      </section>

      <section className="card" aria-labelledby="gmonths-h">
        <h2 id="gmonths-h">Month summaries</h2>
        {dates === null && <p className="hint">Loading...</p>}
        {dates !== null && monthList.length === 0 && <p className="hint">Your first summary appears once you have written in a month.</p>}
        <ul className="history">
          {monthList.map(([ym, n]) => {
            const [y, m] = ym.split('-').map(Number)
            return (
              <li key={ym}>
                <button type="button" onClick={() => void openMonth(ym)}>
                  <span>
                    {MONTHS[m - 1]} {y}
                  </span>
                  <span className="muted small">
                    {n} {n === 1 ? 'day' : 'days'}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      </section>

      <section className="card" aria-labelledby="gyears-h">
        <h2 id="gyears-h">Year memories</h2>
        {dates !== null && yearList.length === 0 && <p className="hint">Your year in gratitude appears here after your first entry.</p>}
        <ul className="history">
          {yearList.map(([y, n]) => (
            <li key={y}>
              <button type="button" onClick={() => void openYear(y)}>
                <span>{y}</span>
                <span className="muted small">
                  {n} {n === 1 ? 'day' : 'days'}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      {open && <SummaryScreen {...open} onClose={() => setOpen(null)} />}
      {writing && <GratitudeSheet date={today} existing={todays} onClose={() => setWriting(false)} />}
    </div>
  )
}
