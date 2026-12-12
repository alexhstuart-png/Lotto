import { useCallback, useMemo, useState, type FormEvent } from 'react'
import { addDays, formatTime, longDate, parseTimesFromText, shortDate, todayISO } from '../lib/dates'
import type { Copy } from '../lib/copy'
import { applyDuration, DEFAULT_START, describeSpan, durationKeyOf, DURATION_OPTIONS, endTimeInvalid, isTimedDuration, type Span } from '../lib/duration'
import { effectiveShift, isManualRoster, rosterShift, SHIFT_LABEL, type Shift } from '../lib/roster'
import { isVisibility, lastVisibility, rememberVisibility, visibleEvent, VISIBILITY_LABEL, type VisibleEvent, type Visibility } from '../lib/visibility'
import type { CalEvent, EventInput, Person } from '../lib/types'
import { LOCKED_MESSAGE } from '../lib/billing'
import { addEvent, canWrite, editEvent, eventsOn, householdCopy, myEntryOn, removeEvent, saveDayNote, setShiftOverride, sharedEntriesOn, type AppState } from '../state/store'
import { GratitudeSheet } from './GratitudeSheet'
import { Sheet } from './Sheet'
import { ShiftTag } from './ShiftTag'
import { useAutosaveText } from './useAutosave'

interface Props {
  state: AppState
  iso: string
  onClose: () => void
}

const SHIFT_CHOICES: Shift[] = ['D', 'N', 'O', 'L']

export function DaySheet({ state, iso, onClose }: Props) {
  const overrides = useMemo(() => new Map(Object.entries(state.overrides)), [state.overrides])
  const viewerId = state.user?.id ?? null
  const events = useMemo(
    () => eventsOn(state.events, iso).map((e) => visibleEvent(e, viewerId)).filter((e): e is CalEvent & VisibleEvent => e !== null),
    [state.events, iso, viewerId],
  )
  const peopleById = useMemo(() => new Map(state.people.map((p) => [p.id, p])), [state.people])
  const copy = householdCopy(state)
  const [editing, setEditing] = useState<string | null>(null)
  const [writing, setWriting] = useState(false)
  const mine = myEntryOn(state, iso)
  const shared = sharedEntriesOn(state, iso)
  const peopleByUser = useMemo(() => new Map(state.people.filter((p) => p.user_id).map((p) => [p.user_id as string, p])), [state.people])
  // Read only household: every write control is disabled and says why.
  const locked = !canWrite(state)

  return (
    <Sheet title={longDate(iso)} onClose={onClose}>
      {locked && (
        <p className="hint locked-hint" role="status">
          Read only. {LOCKED_MESSAGE}.
        </p>
      )}
      <section aria-labelledby="shifts-h">
        <h3 id="shifts-h" className="label">
          Shifts
        </h3>
        {state.people.length === 0 && <p className="hint">{copy.noPeople}</p>}
        {state.people.map((p) => (
          <PersonShiftRow key={p.id} person={p} iso={iso} overrides={overrides} locked={locked} />
        ))}
      </section>

      <section className="section" aria-labelledby="plans-h">
        <h3 id="plans-h" className="label">
          Plans
        </h3>
        {events.length === 0 && <p className="hint">No plans yet for this day.</p>}
        {events.map((e) =>
          editing === e.id ? (
            <PlanForm
              key={e.id}
              people={state.people}
              copy={copy}
              initial={e}
              onCancel={() => setEditing(null)}
              viewer={viewerId}
              onSave={async (input) => {
                await editEvent(e.id, input)
                setEditing(null)
              }}
            />
          ) : (
            <div className="plan" key={e.id}>
              <div className="time">
                {e.start_time ? formatTime(e.start_time) : 'All day'}
                {e.end_time && <span className="until">to {formatTime(e.end_time)}</span>}
              </div>
              <div className="body">
                <div className={`title${e.busy ? ' busy-label' : ''}`}>{e.title}</div>
                <div className="who">
                  <span
                    className="dot"
                    style={{ '--person': ((e.person_id && peopleById.get(e.person_id)?.color) || (e.owner_id && peopleByUser.get(e.owner_id)?.color)) || 'var(--muted)' } as React.CSSProperties}
                    aria-hidden="true"
                  />
                  {e.person_id ? peopleById.get(e.person_id)?.name ?? 'Someone' : e.owner_id && e.busy ? peopleByUser.get(e.owner_id)?.name ?? copy.otherPerson : 'Everyone'}
                  {e.end_date && e.end_date !== e.date ? ` · ${shortDate(e.date)} to ${shortDate(e.end_date)}` : ''}
                  {!e.busy && e.visibility !== 'shared' ? ` · ${VISIBILITY_LABEL[e.visibility]}` : ''}
                </div>
                {e.note && <div className="note">{e.note}</div>}
              </div>
              {e.editable && (
              <div className="actions">
                <CountdownToggle event={e} onChange={(on) => void editEvent(e.id, { countdown: on })} locked={locked} />
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(e.id)} aria-label={`Edit ${e.title}`} disabled={locked} title={locked ? LOCKED_MESSAGE : undefined}>
                  Edit
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ color: 'var(--danger)' }}
                  onClick={() => void removeEvent(e.id)}
                  aria-label={`Delete ${e.title}`}
                  disabled={locked}
                  title={locked ? LOCKED_MESSAGE : undefined}
                >
                  Delete
                </button>
              </div>
              )}
            </div>
          ),
        )}
        <QuickAdd iso={iso} people={state.people} copy={copy} locked={locked} />
      </section>

      <DayNote iso={iso} remote={state.dayNotes[iso] ?? ''} locked={locked} />

      <section className="section" aria-labelledby="grat-h">
        <h3 id="grat-h" className="label">
          Gratitude
        </h3>
        {mine ? (
          <div className="gday">
            <div className="gwho">You</div>
            <ol>
              <li>{mine.item1}</li>
              <li>{mine.item2}</li>
            </ol>
            <button type="button" className="link" onClick={() => setWriting(true)} disabled={locked} title={locked ? LOCKED_MESSAGE : undefined}>
              Edit
            </button>
          </div>
        ) : (
          <div className="gday">
            <button type="button" className="btn btn-sm" onClick={() => setWriting(true)} disabled={locked} title={locked ? LOCKED_MESSAGE : undefined}>
              Write two things for this day
            </button>
          </div>
        )}
        {shared.map((g) => (
          <div className="gday" key={g.id}>
            <div className="gwho">
              <span className="dot" style={{ '--person': peopleByUser.get(g.user_id)?.color ?? 'var(--muted)' } as React.CSSProperties} aria-hidden="true" />
              {peopleByUser.get(g.user_id)?.name ?? copy.otherPerson}
            </div>
            <ol>
              <li>{g.item1}</li>
              <li>{g.item2}</li>
            </ol>
          </div>
        ))}
      </section>
      {writing && <GratitudeSheet date={iso} existing={mine} onClose={() => setWriting(false)} />}
    </Sheet>
  )
}

function PersonShiftRow({ person, iso, overrides, locked }: { person: Person; iso: string; overrides: Map<string, Shift>; locked: boolean }) {
  const current = effectiveShift(person, iso, overrides)
  const fromRoster = person.roster ? rosterShift(person.roster, iso) : null
  const isOverridden = overrides.has(`${person.id}|${iso}`)
  const manual = isManualRoster(person.roster)
  if (manual) {
    // No pattern: the stored row is simply the shift. Off means no shift at all.
    return (
      <div className="person-shift">
        <span className="name">
          <span className="dot" style={{ '--person': person.color } as React.CSSProperties} aria-hidden="true" />
          {person.name}
          {current && <ShiftTag shift={current} large />}
        </span>
        <div className="seg" role="group" aria-label={`${person.name}'s shift`} title={locked ? LOCKED_MESSAGE : undefined}>
          {(['D', 'N', 'L'] as Shift[]).map((s) => (
            <button key={s} type="button" disabled={locked} aria-pressed={current === s} onClick={() => void setShiftOverride(person.id, iso, current === s ? null : s)}>
              {SHIFT_LABEL[s]}
            </button>
          ))}
          <button type="button" disabled={locked} aria-pressed={current === null || current === 'O'} onClick={() => void setShiftOverride(person.id, iso, null)}>
            Off
          </button>
        </div>
      </div>
    )
  }
  return (
    <div className="person-shift">
      <span className="name">
        <span className="dot" style={{ '--person': person.color } as React.CSSProperties} aria-hidden="true" />
        {person.name}
        {current && <ShiftTag shift={current} large />}
      </span>
      <div className="seg" role="group" aria-label={`${person.name}'s shift`} title={locked ? LOCKED_MESSAGE : undefined}>
        {person.roster && (
          <button
            type="button"
            disabled={locked}
            aria-pressed={!isOverridden}
            onClick={() => void setShiftOverride(person.id, iso, null)}
            title={fromRoster ? `Roster says ${SHIFT_LABEL[fromRoster]}` : undefined}
          >
            Roster
          </button>
        )}
        {SHIFT_CHOICES.map((s) => (
          <button
            key={s}
            type="button"
            disabled={locked}
            aria-pressed={isOverridden && current === s}
            onClick={() => void setShiftOverride(person.id, iso, s)}
          >
            {SHIFT_LABEL[s]}
          </button>
        ))}
        {!person.roster && isOverridden && (
          <button type="button" aria-pressed={false} disabled={locked} onClick={() => void setShiftOverride(person.id, iso, null)}>
            Clear
          </button>
        )}
      </div>
    </div>
  )
}

/** "Count down to this": one tap on, one tap off. Past plans cannot be turned on. */
function CountdownToggle({ event, onChange, value, locked = false }: { event: Pick<CalEvent, 'date' | 'end_date' | 'countdown'>; onChange: (on: boolean) => void; value?: boolean; locked?: boolean }) {
  const on = value ?? event.countdown
  const past = (event.end_date ?? event.date) < todayISO()
  return (
    <button
      type="button"
      className="cdtoggle"
      aria-pressed={on}
      disabled={locked || (past && !on)}
      title={locked ? LOCKED_MESSAGE : past && !on ? 'This plan has passed' : undefined}
      onClick={() => onChange(!on)}
    >
      <HourglassIcon />
      {on ? 'Counting down' : 'Count down to this'}
    </button>
  )
}

function HourglassIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M6 2h12M6 22h12M7 2c0 6 5 7 5 10s-5 4-5 10M17 2c0 6-5 7-5 10s5 4 5 10" />
    </svg>
  )
}

function VisibilityPicker({ id, value, onChange, copy }: { id: string; value: Visibility; onChange: (v: Visibility) => void; copy: Copy }) {
  return (
    <div className="field" style={{ marginBottom: 0 }}>
      <label htmlFor={id}>Who can see it</label>
      <select id={id} className="select" style={{ width: 'auto', minHeight: 36 }} value={value} onChange={(e) => isVisibility(e.target.value) && onChange(e.target.value)}>
        <option value="shared">Shared with everyone</option>
        <option value="busy">Busy only</option>
        <option value="private">Private, just me</option>
      </select>
      <span className="vis-hint">{value === 'shared' ? 'Everyone sees the title and note' : value === 'busy' ? copy.busyHint : 'Only you see it'}</span>
    </div>
  )
}

function QuickAdd({ iso, people, copy, locked }: { iso: string; people: Person[]; copy: Copy; locked: boolean }) {
  const [text, setText] = useState('')
  const [who, setWho] = useState<string>('')
  const [visibility, setVisibility] = useState<Visibility>(() => lastVisibility())
  const [countdown, setCountdown] = useState(false)
  const [showNote, setShowNote] = useState(false)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  // "How long": fills the end time or end date from the start. A timed
  // duration needs a start; it comes from the text ("Dinner 6pm") or the
  // time box that appears when the text has none.
  const [durationKey, setDurationKey] = useState('')
  const [startTime, setStartTime] = useState('')
  const parsed = parseTimesFromText(text)
  const start = parsed.time ?? (isTimedDuration(durationKey) && startTime ? startTime : null)
  // A typed range ("Training 7.30am-2.30pm") sets the end directly; a
  // picked duration wins over it. An end before the start means overnight.
  const span: Span =
    !durationKey && parsed.endTime && start
      ? { start_time: start, end_date: parsed.endTime <= start ? addDays(iso, 1) : null, end_time: parsed.endTime }
      : applyDuration(iso, start, durationKey)
  const needsStart = isTimedDuration(durationKey) && !parsed.time

  function pickDuration(key: string) {
    setDurationKey(key)
    if (isTimedDuration(key) && !parsed.time && !startTime) setStartTime(DEFAULT_START)
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!parsed.title.trim() || busy || locked) return
    setBusy(true)
    const ok = await addEvent({
      person_id: who || null,
      date: iso,
      end_date: span.end_date,
      start_time: span.start_time,
      end_time: span.end_time,
      title: parsed.title.trim().slice(0, 140),
      note: note.trim() ? note.trim().slice(0, 2000) : null,
      visibility,
      countdown: countdown && iso >= todayISO(),
    })
    setBusy(false)
    if (ok) {
      setCountdown(false)
      rememberVisibility(visibility)
      setText('')
      setNote('')
      setShowNote(false)
      setDurationKey('')
      setStartTime('')
    }
  }

  return (
    <form onSubmit={submit} className="plan-form" aria-label="Add a plan">
      <div className="quick">
        <input
          className="input"
          aria-label="New plan"
          placeholder={locked ? LOCKED_MESSAGE : 'Add a plan, e.g. Dinner 6pm'}
          maxLength={160}
          value={text}
          onChange={(e) => setText(e.target.value)}
          disabled={locked}
          title={locked ? LOCKED_MESSAGE : undefined}
          data-autofocus={locked ? undefined : true}
        />
        <button type="submit" className="btn btn-primary" disabled={locked || !parsed.title.trim() || busy} title={locked ? LOCKED_MESSAGE : undefined}>
          Add
        </button>
      </div>
      {!locked && (
      <div className="row row-wrap" style={{ marginTop: 8 }}>
        <label className="visually-hidden" htmlFor={`who-${iso}`}>
          Who is this for
        </label>
        <select id={`who-${iso}`} className="select" style={{ width: 'auto', minHeight: 36 }} value={who} onChange={(e) => setWho(e.target.value)}>
          <option value="">Everyone</option>
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <label className="visually-hidden" htmlFor={`dur-${iso}`}>
          How long
        </label>
        <select id={`dur-${iso}`} className="select" style={{ width: 'auto', minHeight: 36 }} value={durationKey} onChange={(e) => pickDuration(e.target.value)}>
          <option value="">{parsed.endTime ? 'As typed' : 'How long?'}</option>
          {DURATION_OPTIONS.map((o) => (
            <option key={o.key} value={o.key}>
              {o.label}
            </option>
          ))}
        </select>
        {needsStart && (
          <>
            <label className="visually-hidden" htmlFor={`st-${iso}`}>
              Starts at
            </label>
            <input id={`st-${iso}`} className="input" type="time" style={{ width: 'auto', minHeight: 36 }} value={startTime} onChange={(e) => setStartTime(e.target.value)} />
          </>
        )}
        {(span.start_time || span.end_date) && (
          <span className="small muted span-hint">{describeSpan({ date: iso, ...span })}</span>
        )}
        <VisibilityPicker id={`vis-${iso}`} value={visibility} onChange={setVisibility} copy={copy} />
        <CountdownToggle event={{ date: iso, end_date: null, countdown }} value={countdown} onChange={setCountdown} />
        {!showNote && (
          <button type="button" className="link" onClick={() => setShowNote(true)}>
            Add a note
          </button>
        )}
      </div>
      )}
      {showNote && !locked && (
        <div className="field" style={{ marginTop: 8, marginBottom: 0 }}>
          <label htmlFor={`qnote-${iso}`}>Note</label>
          <textarea id={`qnote-${iso}`} className="textarea" style={{ minHeight: 64 }} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
      )}
    </form>
  )
}

function PlanForm({
  people,
  copy,
  initial,
  viewer,
  onSave,
  onCancel,
}: {
  people: Person[]
  copy: Copy
  initial: CalEvent
  viewer: string | null
  onSave: (input: Partial<EventInput>) => Promise<void>
  onCancel: () => void
}) {
  const [title, setTitle] = useState(initial.title)
  const [time, setTime] = useState(initial.start_time ?? '')
  const [who, setWho] = useState(initial.person_id ?? '')
  const [endDate, setEndDate] = useState(initial.end_date ?? '')
  const [endTime, setEndTime] = useState(initial.end_time ?? '')
  const [note, setNote] = useState(initial.note ?? '')
  const [visibility, setVisibility] = useState<Visibility>(initial.visibility)
  const [countdown, setCountdown] = useState(initial.countdown)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Only the owner can change who sees a plan; legacy plans with no owner stay shared.
  const canChangeVisibility = initial.owner_id !== null && initial.owner_id === viewer
  const current = { date: initial.date, start_time: time || null, end_date: endDate || null, end_time: endTime || null }
  // The picker reflects the fields; choosing an option fills them in.
  const durationKey = durationKeyOf(current)

  function pickDuration(key: string) {
    const next = applyDuration(initial.date, time || null, key)
    if (!key) {
      setEndTime('')
      setEndDate('')
      return
    }
    setTime(next.start_time ?? '')
    setEndDate(next.end_date ?? '')
    setEndTime(next.end_time ?? '')
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!title.trim()) {
      setError('Give the plan a title')
      return
    }
    if (endDate && endDate < initial.date) {
      setError('The end date cannot be before the start')
      return
    }
    if (endTime && !time) {
      setError('Add a start time to go with the end time')
      return
    }
    if (endTimeInvalid(current)) {
      setError('The end time must be after the start time')
      return
    }
    setBusy(true)
    await onSave({
      person_id: who || null,
      date: initial.date,
      end_date: endDate || null,
      start_time: time || null,
      end_time: endTime || null,
      title: title.trim().slice(0, 140),
      note: note.trim() ? note.trim().slice(0, 2000) : null,
      ...(canChangeVisibility ? { visibility } : {}),
      countdown,
    })
    if (canChangeVisibility) rememberVisibility(visibility)
    setBusy(false)
  }

  return (
    <form className="plan-form" onSubmit={submit} aria-label={`Edit ${initial.title}`}>
      <div className="field">
        <label htmlFor={`t-${initial.id}`}>Title</label>
        <input id={`t-${initial.id}`} className="input" maxLength={140} value={title} onChange={(e) => setTitle(e.target.value)} data-autofocus />
      </div>
      <div className="row row-wrap">
        <div className="field grow">
          <label htmlFor={`tm-${initial.id}`}>Starts</label>
          <input id={`tm-${initial.id}`} className="input" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
        </div>
        <div className="field grow">
          <label htmlFor={`et-${initial.id}`}>Ends</label>
          <input id={`et-${initial.id}`} className="input" type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} />
        </div>
      </div>
      <div className="row row-wrap">
        <div className="field grow">
          <label htmlFor={`dur-${initial.id}`}>How long</label>
          <select id={`dur-${initial.id}`} className="select" value={durationKey} onChange={(e) => pickDuration(e.target.value)}>
            <option value="">{endTime || (endDate && endDate !== initial.date) ? 'Custom' : 'No end'}</option>
            {DURATION_OPTIONS.map((o) => (
              <option key={o.key} value={o.key}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
        <div className="field grow">
          <label htmlFor={`w-${initial.id}`}>Who</label>
          <select id={`w-${initial.id}`} className="select" value={who} onChange={(e) => setWho(e.target.value)}>
            <option value="">Everyone</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="field">
        <label htmlFor={`ed-${initial.id}`}>Ends on (for trips, leave and plans past midnight)</label>
        <input id={`ed-${initial.id}`} className="input" type="date" min={initial.date} value={endDate} onChange={(e) => setEndDate(e.target.value)} />
      </div>
      {canChangeVisibility && (
        <div style={{ marginBottom: 10 }}>
          <VisibilityPicker id={`evis-${initial.id}`} value={visibility} onChange={setVisibility} copy={copy} />
        </div>
      )}
      <div style={{ marginBottom: 10 }}>
        <CountdownToggle event={{ date: initial.date, end_date: endDate || null, countdown }} value={countdown} onChange={setCountdown} />
      </div>
      <div className="field">
        <label htmlFor={`n-${initial.id}`}>Note</label>
        <textarea id={`n-${initial.id}`} className="textarea" style={{ minHeight: 64 }} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}
      <div className="row">
        <button type="button" className="btn" onClick={onCancel} disabled={busy}>
          Cancel
        </button>
        <button type="submit" className="btn btn-primary grow" disabled={busy}>
          Save
        </button>
      </div>
    </form>
  )
}

function DayNote({ iso, remote, locked }: { iso: string; remote: string; locked: boolean }) {
  const save = useCallback((v: string) => saveDayNote(iso, v), [iso])
  const { text, onChange, flush, status } = useAutosaveText(remote, save)
  return (
    <section className="section" aria-labelledby="dnote-h">
      <h3 id="dnote-h" className="label">
        Day note
      </h3>
      <textarea
        className="textarea"
        aria-label="Day note"
        placeholder={locked ? LOCKED_MESSAGE : 'Anything to remember about this day'}
        maxLength={4000}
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
