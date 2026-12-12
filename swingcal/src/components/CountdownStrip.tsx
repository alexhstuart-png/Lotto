import { useMemo } from 'react'
import { nextRosterChange, rosterChangeLabel, shiftsToGo, shiftsToGoLabel, timeLeft } from '../lib/countdown'
import { shortDate, todayISO } from '../lib/dates'
import type { Person } from '../lib/types'
import { visibleEvent, type VisibleEvent } from '../lib/visibility'
import { effectiveSettings, viewerPerson, type AppState } from '../state/store'
import type { CalEvent } from '../lib/types'

interface Props {
  state: AppState
  onOpenDay: (iso: string) => void
}

interface Card {
  key: string
  date: string
  title: string
  label: string
  daysLabel: string
  shifts: string | null
  color: string | undefined
  busy: boolean
  auto: boolean
}

/**
 * Upcoming countdowns, soonest first, as sideways scrolling cards. The first
 * card is the viewer's automatic roster countdown when they have one.
 */
export function CountdownStrip({ state, onOpenDay }: Props) {
  const today = todayISO()
  const viewerId = state.user?.id ?? null
  const me = viewerPerson(state)
  const settings = effectiveSettings(state)
  const overrides = useMemo(() => new Map(Object.entries(state.overrides)), [state.overrides])
  const peopleById = useMemo(() => new Map(state.people.map((p) => [p.id, p])), [state.people])
  const peopleByUser = useMemo(() => new Map(state.people.filter((p) => p.user_id).map((p) => [p.user_id as string, p])), [state.people])

  const cards = useMemo((): Card[] => {
    const out: Card[] = []
    if (me?.roster && settings.show_roster_countdown) {
      const change = nextRosterChange(me, overrides, today)
      if (change) {
        out.push({
          key: 'roster',
          date: change.date,
          title: rosterChangeLabel(change),
          label: shortDate(change.date),
          daysLabel: `${change.days} ${change.days === 1 ? 'day' : 'days'}`,
          shifts: change.kind === 'off' ? shiftsToGoLabel(change.shiftsToGo) : null,
          color: me.color,
          busy: false,
          auto: true,
        })
      }
    }
    const seen = new Set<string>()
    const plans: (CalEvent & VisibleEvent)[] = []
    for (const e of state.events) {
      if (!e.countdown || seen.has(e.id)) continue
      seen.add(e.id)
      const v = visibleEvent(e, viewerId)
      if (v) plans.push(v)
    }
    plans.sort((a, b) => a.date.localeCompare(b.date) || (a.start_time ?? '99').localeCompare(b.start_time ?? '99'))
    for (const e of plans) {
      const tl = timeLeft(today, e.date, e.end_date)
      if (!tl) continue
      const who: Person | undefined = (e.person_id ? peopleById.get(e.person_id) : undefined) ?? (e.owner_id ? peopleByUser.get(e.owner_id) : undefined)
      const n = tl.onNow || !me?.roster ? null : shiftsToGo(me, overrides, today, e.date)
      out.push({
        key: e.id,
        date: e.date,
        title: e.title,
        label: tl.label,
        daysLabel: tl.daysLabel,
        shifts: n === null ? null : shiftsToGoLabel(n),
        color: who?.color,
        busy: e.busy,
        auto: false,
      })
    }
    return out
  }, [state.events, me, settings.show_roster_countdown, overrides, today, viewerId, peopleById, peopleByUser])

  if (cards.length === 0) return null

  return (
    <section className="countdowns" aria-label="Countdowns">
      <div className="countdowns-scroll">
        {cards.map((c) => (
          <button
            type="button"
            key={c.key}
            className={`cdcard${c.auto ? ' auto' : ''}`}
            style={{ '--person': c.color } as React.CSSProperties}
            onClick={() => onOpenDay(c.date)}
            aria-label={`${c.title}: ${c.label}${c.daysLabel ? `, ${c.daysLabel}` : ''}${c.shifts ? `, ${c.shifts}` : ''}. Open ${shortDate(c.date)}`}
          >
            <span className={`cd-title${c.busy ? ' busy-label' : ''}`}>{c.title}</span>
            <span className="cd-label">{c.label}</span>
            {c.daysLabel && <span className="cd-days">{c.daysLabel}</span>}
            {c.shifts && <span className="cd-days">{c.shifts}</span>}
          </button>
        ))}
      </div>
    </section>
  )
}
