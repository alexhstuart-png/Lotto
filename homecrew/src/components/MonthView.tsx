import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { addDays, formatTime, longDate, monthGrid, monthLabel, shortDate, todayISO, WEEKDAYS_MON, weekdayMon, ymFrom } from '../lib/dates'
import { applyBrush, copyWeek, type Brush, type RosterKind, type ShiftChange } from '../lib/paint'
import { effectiveShift, isManualRoster, overrideKey, type Shift } from '../lib/roster'
import { visibleEvent, type VisibleEvent } from '../lib/visibility'
import type { CalEvent, Person } from '../lib/types'
import { LOCKED_MESSAGE } from '../lib/billing'
import { canWrite, householdCopy, paintApply, paintFinish, paintFlush, paintUndo, saveMonthNote, showWhosHome, viewerPerson, type AppState } from '../state/store'
import { showToast } from '../state/toast'
import { WhosHome } from './WhosHome'
import { CountdownStrip } from './CountdownStrip'
import { GratitudeCard } from './GratitudeCard'
import { PaintBar } from './PaintBar'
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
  /** ask to open paint mode for a person (first run after "No fixed pattern"); nonce makes repeats distinct */
  paintRequest?: { personId: string; nonce: number } | null
}

const MAX_CHIPS = 2

/** Multi-day plans draw as one band in the person's colour: start, middle and end days join up. */
function spanClass(e: Pick<CalEvent, 'date' | 'end_date'>, iso: string): string {
  const end = e.end_date ?? e.date
  if (end === e.date) return ''
  return iso === e.date ? ' span span-start' : iso === end ? ' span span-end' : ' span span-mid'
}

interface Drag {
  startIso: string
  moved: boolean
  touched: Set<string>
}

export function MonthView({ state, year, month0, onMove, onOpenDay, gratitudeDates, promptDate, onWriteGratitude, paintRequest }: Props) {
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

  // ---- Paint mode -------------------------------------------------------
  const rostered = useMemo(() => state.people.filter((p) => p.roster), [state.people])
  const me = viewerPerson(state)
  const [paintFor, setPaintFor] = useState<string | null>(null)
  const [choosing, setChoosing] = useState(false)
  const [brush, setBrush] = useState<Brush>('D')
  const [repeatCursor, setRepeatCursor] = useState<string | null>(null)
  const paintPerson = paintFor ? rostered.find((p) => p.id === paintFor) ?? null : null
  const painting = paintPerson !== null
  const paintKind: RosterKind = isManualRoster(paintPerson?.roster) ? 'manual' : 'pattern'
  const locked = !canWrite(state)
  const dragRef = useRef<Drag | null>(null)
  const suppressClick = useRef(false)
  const gridRef = useRef<HTMLDivElement>(null)

  const firstIso = grid[0][0].iso
  const lastIso = grid[grid.length - 1][6].iso
  const monthStart = `${ym}-01`
  const monthEnd = `${ym}-31`

  function startPaint(personId: string) {
    setChoosing(false)
    setPaintFor(personId)
    setRepeatCursor(null)
  }
  function requestPaint() {
    if (rostered.length === 0) return
    if (rostered.length === 1) startPaint(rostered[0].id)
    else setChoosing(true)
  }
  async function finishPaint() {
    await paintFinish()
    setPaintFor(null)
    setChoosing(false)
  }

  // First run: straight into paint mode for the person who just chose "No fixed pattern".
  // State is adjusted during render (not in an effect) so there is no extra pass.
  const [seenNonce, setSeenNonce] = useState<number | null>(null)
  if (paintRequest && paintRequest.nonce !== seenNonce) {
    setSeenNonce(paintRequest.nonce)
    setPaintFor(paintRequest.personId)
    setChoosing(false)
    setRepeatCursor(null)
  }

  // Pending paint writes go out when the page is hidden or the view unmounts.
  useEffect(() => {
    if (!painting) return
    const onHide = () => {
      if (document.visibilityState === 'hidden') void paintFlush()
    }
    document.addEventListener('visibilitychange', onHide)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      void paintFlush()
    }
  }, [painting])

  const storedShift = (personId: string, iso: string): Shift | null => state.overrides[overrideKey(personId, iso)] ?? null

  /** A tap: toggle semantics, one undo step. */
  function paintTap(iso: string) {
    if (!paintPerson) return
    paintApply([{ personId: paintPerson.id, date: iso, shift: applyBrush(storedShift(paintPerson.id, iso), brush, paintKind) }])
  }
  /** Part of a drag: set semantics, merged into the drag's undo step. */
  function paintDrag(iso: string, first: boolean) {
    if (!paintPerson) return
    paintApply([{ personId: paintPerson.id, date: iso, shift: applyBrush(null, brush, paintKind) }], { merge: !first })
  }

  const isoAt = (x: number, y: number): string | null => {
    const el = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-iso]')
    return el?.dataset.iso ?? null
  }
  function onPointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    if (!painting || e.button !== 0) return
    const iso = (e.target as HTMLElement).closest<HTMLElement>('[data-iso]')?.dataset.iso
    if (!iso) return
    dragRef.current = { startIso: iso, moved: false, touched: new Set([iso]) }
  }
  function onPointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    const d = dragRef.current
    if (!d || !painting) return
    const iso = isoAt(e.clientX, e.clientY)
    if (!iso || d.touched.has(iso)) return
    if (!d.moved) {
      d.moved = true
      // Capture only once a drag is real, so a plain tap still fires the cell's click.
      gridRef.current?.setPointerCapture(e.pointerId)
      paintDrag(d.startIso, true)
    }
    d.touched.add(iso)
    paintDrag(iso, false)
  }
  function onPointerUp(e: ReactPointerEvent<HTMLDivElement>) {
    const d = dragRef.current
    dragRef.current = null
    if (!d) return
    if (d.moved) {
      if (gridRef.current?.hasPointerCapture(e.pointerId)) gridRef.current.releasePointerCapture(e.pointerId)
      suppressClick.current = true
      window.setTimeout(() => {
        suppressClick.current = false
      }, 300)
    }
  }
  function onCellClick(iso: string) {
    if (!painting) {
      onOpenDay(iso)
      return
    }
    if (suppressClick.current) return
    paintTap(iso)
  }

  /** Target week for "Repeat last week": this week when today is on screen, else the first row; then it walks down the month. */
  function repeatTargetMonday(): string {
    if (repeatCursor && repeatCursor >= firstIso && repeatCursor <= lastIso) return repeatCursor
    const inView = today >= firstIso && today <= lastIso
    return inView ? addDays(today, -weekdayMon(today)) : firstIso
  }
  function repeatLastWeek() {
    if (!paintPerson) return
    const toMonday = repeatTargetMonday()
    const fromMonday = addDays(toMonday, -7)
    const ok = window.confirm(`Copy ${paintPerson.name}'s shifts from ${shortDate(fromMonday)} to ${shortDate(addDays(fromMonday, 6))} onto ${shortDate(toMonday)} to ${shortDate(addDays(toMonday, 6))}?`)
    if (!ok) return
    const n = paintApply(copyWeek(state.overrides, paintPerson.id, fromMonday, toMonday))
    if (n === 0) showToast('That week already matches', 'info', 2500)
    const nextMonday = addDays(toMonday, 7)
    setRepeatCursor(nextMonday <= lastIso ? nextMonday : firstIso)
  }
  function clearMonth() {
    if (!paintPerson) return
    const changes: ShiftChange[] = Object.keys(state.overrides)
      .filter((k) => k.startsWith(`${paintPerson.id}|`))
      .map((k) => k.slice(paintPerson.id.length + 1))
      .filter((iso) => iso >= monthStart && iso <= monthEnd)
      .map((date) => ({ personId: paintPerson.id, date, shift: null }))
    if (changes.length === 0) {
      showToast(`${paintPerson.name} has no shifts in ${monthLabel(year, month0)}`, 'info', 2500)
      return
    }
    const ok = window.confirm(`Clear all ${changes.length} of ${paintPerson.name}'s shifts in ${monthLabel(year, month0)}?`)
    if (ok) paintApply(changes)
  }

  /** Manual people with nothing filled in for this month get a nudge. */
  const manualWithoutShifts = useMemo(
    () =>
      state.people.filter(
        (p) => isManualRoster(p.roster) && !Object.keys(state.overrides).some((k) => k.startsWith(`${p.id}|`) && k.slice(p.id.length + 1) >= monthStart && k.slice(p.id.length + 1) <= monthEnd),
      ),
    [state.people, state.overrides, monthStart, monthEnd],
  )

  const move = (y: number, m: number) => {
    // Several months can be filled in one go; pending writes go out between months.
    if (painting) void paintFlush()
    onMove(y, m)
  }
  const prev = () => (month0 === 0 ? move(year - 1, 11) : move(year, month0 - 1))
  const next = () => (month0 === 11 ? move(year + 1, 0) : move(year, month0 + 1))
  const goToday = () => {
    const d = new Date()
    move(d.getFullYear(), d.getMonth())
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
      {!painting && rostered.length > 0 && (
        <div className="fillrow">
          {manualWithoutShifts.length > 0 ? (
            <p className="hint">
              No shifts added for {manualWithoutShifts.map((p) => p.name).join(' or ')} this month yet
            </p>
          ) : (
            <span />
          )}
          <button
            type="button"
            className="btn btn-sm"
            onClick={requestPaint}
            disabled={locked}
            title={locked ? LOCKED_MESSAGE : undefined}
          >
            Fill in shifts
          </button>
        </div>
      )}
      {choosing && !painting && (
        <div className="paint-choose" role="group" aria-label="Whose shifts">
          <span className="small muted">Whose shifts?</span>
          <div className="seg">
            {rostered.map((p) => (
              <button key={p.id} type="button" aria-pressed={p.id === (me?.id ?? rostered[0].id)} onClick={() => startPaint(p.id)} autoFocus={p.id === (me?.id ?? rostered[0].id)}>
                {p.name}
              </button>
            ))}
          </div>
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => setChoosing(false)}>
            Cancel
          </button>
        </div>
      )}
      <div className="weekdays" aria-hidden="true">
        {WEEKDAYS_MON.map((d) => (
          <div key={d}>{d}</div>
        ))}
      </div>
      <div
        className={`grid${painting ? ' painting' : ''}`}
        role="grid"
        aria-label={painting ? `${monthLabel(year, month0)}, filling in ${paintPerson.name}'s shifts` : monthLabel(year, month0)}
        ref={gridRef}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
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
                  data-iso={cell.iso}
                  onClick={() => onCellClick(cell.iso)}
                  aria-label={`${longDate(cell.iso)}${dayEvents.length ? `, ${dayEvents.length} plan${dayEvents.length === 1 ? '' : 's'}` : ''}${hasNote ? ', has a note' : ''}${hasGratitude ? ', gratitude written' : ''}${painting ? `, ${paintPerson.name}: ${shifts.find((s) => s.person.id === paintPerson.id)?.shift ?? 'no shift'}` : ''}`}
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
                        <ShiftTag key={person.id} shift={shift} color={person.color} personName={person.name} dim={painting && person.id !== paintPerson.id} />
                      ))}
                    </div>
                  )}
                  {dayEvents.length > 0 && (
                    <div className="chips">
                      {dayEvents.slice(0, MAX_CHIPS).map((e) => (
                        <span
                          key={e.id}
                          className={`chip${e.busy ? ' busy' : ''}${e.countdown ? ' cd' : ''}${spanClass(e, cell.iso)}`}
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
                        {e.start_time ? `${formatTime(e.start_time)}${e.end_time ? ` to ${formatTime(e.end_time)}` : ''} ` : ''}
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
      {painting && <div className="paint-spacer" aria-hidden="true" />}
      {painting && (
        <PaintBar
          person={paintPerson}
          people={rostered}
          onPerson={startPaint}
          brush={brush}
          onBrush={setBrush}
          stats={state.paint}
          onUndo={paintUndo}
          onRepeatWeek={repeatLastWeek}
          onClearMonth={clearMonth}
          onDone={() => void finishPaint()}
        />
      )}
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
