import { useEffect, useRef } from 'react'
import { MONTHS, parseISO, shortDate } from '../lib/dates'
import { groupByMonth, yearStats, type GratitudeEntry } from '../lib/gratitude'

type Props =
  | { kind: 'month'; ym: string; entries: GratitudeEntry[]; onClose: () => void }
  | { kind: 'year'; year: number; entries: GratitudeEntry[]; onClose: () => void }

function monthName(ym: string): string {
  const [y, m] = ym.split('-').map(Number)
  return `${MONTHS[m - 1]} ${y}`
}

/** Full screen month summary or year memory. */
export function SummaryScreen(props: Props) {
  const { onClose } = props
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null
    ref.current?.querySelector<HTMLElement>('button')?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = prevOverflow
      prev?.focus?.()
    }
  }, [onClose])

  const title = props.kind === 'month' ? `Your ${monthName(props.ym)} in gratitude` : 'Your year in gratitude'
  const days = new Set(props.entries.map((e) => e.date)).size

  return (
    <div className="fullscreen" role="dialog" aria-modal="true" aria-labelledby="summary-h" ref={ref}>
      <div className="fullscreen-inner">
        <div className="sheet-head">
          <h2 id="summary-h">{title}</h2>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Done
          </button>
        </div>
        {props.kind === 'month' ? (
          <>
            <p className="big-stat">
              <strong>{days}</strong> {days === 1 ? 'day' : 'days'} written in {monthName(props.ym).split(' ')[0]}
            </p>
            <EntryList entries={props.entries} />
          </>
        ) : (
          <YearBody year={props.year} entries={props.entries} />
        )}
        <button type="button" className="btn btn-primary btn-block" style={{ marginTop: 18 }} onClick={onClose}>
          Done
        </button>
      </div>
    </div>
  )
}

function YearBody({ year, entries }: { year: number; entries: GratitudeEntry[] }) {
  const stats = yearStats(entries)
  const groups = groupByMonth(entries)
  return (
    <>
      <div className="stats">
        <div className="stat">
          <strong>{stats.days}</strong>
          <span>{stats.days === 1 ? 'day' : 'days'} written in {year}</span>
        </div>
        <div className="stat">
          <strong>{stats.longestStreak}</strong>
          <span>{stats.longestStreak === 1 ? 'day' : 'days'} longest streak</span>
        </div>
      </div>
      {stats.words.length > 0 && (
        <section className="section" aria-labelledby="words-h">
          <h3 id="words-h">The words that came up most</h3>
          <div className="words">
            {stats.words.map((w) => (
              <span key={w.word} className="word">
                {w.word} <span className="muted">{w.count}</span>
              </span>
            ))}
          </div>
        </section>
      )}
      {groups.map((g) => (
        <section className="section" key={g.ym} aria-label={monthName(g.ym)}>
          <h3>{monthName(g.ym)}</h3>
          <EntryList entries={g.entries} />
        </section>
      ))}
    </>
  )
}

export function EntryList({ entries }: { entries: GratitudeEntry[] }) {
  if (entries.length === 0) return <div className="empty">Nothing written.</div>
  return (
    <ul className="entries">
      {[...entries]
        .sort((a, b) => a.date.localeCompare(b.date))
        .map((e) => (
          <li key={e.id}>
            <div className="when">
              {shortDate(e.date)} {parseISO(e.date).getFullYear()}
            </div>
            <ol>
              <li>{e.item1}</li>
              <li>{e.item2}</li>
            </ol>
          </li>
        ))}
    </ul>
  )
}
