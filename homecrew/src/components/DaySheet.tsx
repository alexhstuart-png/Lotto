import { useCallback, useMemo, useState, type FormEvent } from 'react'
import { addDays, longDate, parseTimesFromText, todayISO } from '../lib/dates'
import type { Copy } from '../lib/copy'
import { describeSpan, durationLabel, endTimeInvalid, type Span } from '../lib/duration'
import { effectiveShift, isManualRoster, rosterShift, type Shift } from '../lib/roster'
import { enabledShifts, shiftLabel, type ShiftTypes } from '../lib/shiftTypes'
import { isVisibility, lastVisibility, rememberVisibility, visibleEvent, VISIBILITY_LABEL, type VisibleEvent, type Visibility } from '../lib/visibility'
import type { CalEvent, EventInput, Person } from '../lib/types'
import { LOCKED_MESSAGE } from '../lib/billing'
import { addEvent, canWrite, editEvent, eventsOn, householdCopy, myEntryOn, removeEvent, saveDayNote, setShiftOverride, sharedEntriesOn, shiftTypesOf, type AppState } from '../state/store'
import { GratitudeSheet } from './GratitudeSheet'
import { Sheet } from './Sheet'
import { ShiftTag } from './ShiftTag'
import { useAutosaveText } from './useAutosave'

interface Props {
  state: AppState
  iso: string
  onClose: () => void
}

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
  const [adding, setAdding] = useState(false)
  const mine = myEntryOn(state, iso)
  const shared = sharedEntriesOn(state, iso)
  const peopleByUser = useMemo(() => new Map(state.people.filter((p) => p.user_id).map((p) => [p.user_id as string, p])), [state.people])
  // Read only household: every write control is disabled and says why.
  const locked = !canWrite(state)
  const types = shiftTypesOf(state)

  return (
    <Sheet title={longDate(iso)} onClose={onClose}>
      {locked && (
        <p className="hint locked-hint" role="status">
          Read only. {LOCKED_MESSAGE}.
        </p>
      )}
      {/* The day as a list, like a diary page: every shift, plan and the
          note on its own row. A tap on a row opens its editor; nothing is
          editable until then. */}
      <ul className="daylist" aria-label={`What is on ${longDate(iso)}`}>
        {state.people.length === 0 && <li className="drow hint">{copy.noPeople}</li>}
        {state.people.map((p) => (
          <PersonShiftRow key={p.id} person={p} iso={iso} overrides={overrides} locked={locked} types={types} />
        ))}
        {events.map((e) => (
          <li className={`drow plan${e.editable ? '' : ' readonly'}`} key={e.id}>
            {editing === e.id ? (
              <PlanForm
                people={state.people}
                copy={copy}
                initial={e}
                onCancel={() => setEditing(null)}
                viewer={viewerId}
                onDelete={async () => {
                  await removeEvent(e.id)
                  setEditing(null)
                }}
                onSave={async (input) => {
                  await editEvent(e.id, input)
                  setEditing(null)
                }}
              />
            ) : (
              <button
                type="button"
                className="drow-btn"
                onClick={() => setEditing(e.id)}
                disabled={!e.editable || locked}
                title={locked ? LOCKED_MESSAGE : undefined}
                aria-label={`${e.title}, ${describeSpan(e)}${e.editable && !locked ? '. Tap to edit' : ''}`}
              >
                <span
                  className="dot big"
                  style={{ '--person': ((e.person_id && peopleById.get(e.person_id)?.color) || (e.owner_id && peopleByUser.get(e.owner_id)?.color)) || 'var(--muted)' } as React.CSSProperties}
                  aria-hidden="true"
                />
                <span className="dmain">
                  <span className={`dtitle${e.busy ? ' busy-label' : ''}`}>
                    {e.countdown && <HourglassIcon />}
                    {e.title}
                  </span>
                  <span className="dsub">
                    {describeSpan(e)}
                    {' · '}
                    {e.person_id ? peopleById.get(e.person_id)?.name ?? 'Someone' : e.owner_id && e.busy ? peopleByUser.get(e.owner_id)?.name ?? copy.otherPerson : 'Everyone'}
                    {!e.busy && e.visibility !== 'shared' ? ` · ${VISIBILITY_LABEL[e.visibility]}` : ''}
                  </span>
                  {e.note && <span className="dnote">{e.note}</span>}
                </span>
                <span className="dright">{durationLabel(e)}</span>
                {e.editable && !locked && <Chevron />}
              </button>
            )}
          </li>
        ))}
        <DayNote iso={iso} remote={state.dayNotes[iso] ?? ''} locked={locked} />
      </ul>

      {adding ? (
        <QuickAdd iso={iso} people={state.people} copy={copy} locked={locked} onDone={() => setAdding(false)} />
      ) : (
        <button type="button" className="btn dadd" onClick={() => setAdding(true)} disabled={locked} title={locked ? LOCKED_MESSAGE : undefined}>
          <span aria-hidden="true">+</span> Add a plan
        </button>
      )}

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

function PersonShiftRow({ person, iso, overrides, locked, types }: { person: Person; iso: string; overrides: Map<string, Shift>; locked: boolean; types: ShiftTypes }) {
  const [open, setOpen] = useState(false)
  const current = effectiveShift(person, iso, overrides)
  const choices = enabledShifts(types)
  const fromRoster = person.roster ? rosterShift(person.roster, iso) : null
  const isOverridden = overrides.has(`${person.id}|${iso}`)
  const manual = isManualRoster(person.roster)
  const status = manual ? (current ? shiftLabel(types, current) : shiftLabel(types, 'O')) : current ? shiftLabel(types, current) : 'No shift set'
  const source = manual ? '' : isOverridden ? ' · changed by hand' : person.roster ? ' · from the roster' : ''
  return (
    <li className="drow shift">
      <button type="button" className="drow-btn" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label={`${person.name}: ${status}. Tap to change`}>
        {current ? <ShiftTag shift={current} large /> : <span className="tag-empty" aria-hidden="true" />}
        <span className="dmain">
          <span className="dtitle">
            <span className="dot" style={{ '--person': person.color } as React.CSSProperties} aria-hidden="true" />
            {person.name}
          </span>
          <span className="dsub">
            {status}
            {source}
          </span>
        </span>
        <Chevron down={open} />
      </button>
      {open && (
        <div className="dedit">
          {manual ? (
            // No pattern: the stored row is simply the shift. Off means no shift at all.
            <div className="seg" role="group" aria-label={`${person.name}'s shift`} title={locked ? LOCKED_MESSAGE : undefined}>
              {choices.filter((s) => s !== 'O').map((s) => (
                <button key={s} type="button" disabled={locked} aria-pressed={current === s} onClick={() => void setShiftOverride(person.id, iso, current === s ? null : s)}>
                  {shiftLabel(types, s)}
                </button>
              ))}
              <button type="button" disabled={locked} aria-pressed={current === null || current === 'O'} onClick={() => void setShiftOverride(person.id, iso, null)}>
                {shiftLabel(types, 'O')}
              </button>
            </div>
          ) : (
            <div className="seg" role="group" aria-label={`${person.name}'s shift`} title={locked ? LOCKED_MESSAGE : undefined}>
              {person.roster && (
                <button
                  type="button"
                  disabled={locked}
                  aria-pressed={!isOverridden}
                  onClick={() => void setShiftOverride(person.id, iso, null)}
                  title={fromRoster ? `Roster says ${shiftLabel(types, fromRoster)}` : undefined}
                >
                  Roster
                </button>
              )}
              {choices.map((s) => (
                <button key={s} type="button" disabled={locked} aria-pressed={isOverridden && current === s} onClick={() => void setShiftOverride(person.id, iso, s)}>
                  {shiftLabel(types, s)}
                </button>
              ))}
              {!person.roster && isOverridden && (
                <button type="button" aria-pressed={false} disabled={locked} onClick={() => void setShiftOverride(person.id, iso, null)}>
                  Clear
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </li>
  )
}

function Chevron({ down = false }: { down?: boolean }) {
  return (
    <svg className={`drow-chev${down ? ' down' : ''}`} width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 6l6 6-6 6" />
    </svg>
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

function QuickAdd({ iso, people, copy, locked, onDone }: { iso: string; people: Person[]; copy: Copy; locked: boolean; onDone: () => void }) {
  const [text, setText] = useState('')
  const [who, setWho] = useState<string>('')
  const [visibility, setVisibility] = useState<Visibility>(() => lastVisibility())
  const [countdown, setCountdown] = useState(false)
  const [showNote, setShowNote] = useState(false)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  // Times come from the text ("Dinner 6pm", "Training 7.30am-2.30pm") or
  // the Starts and Ends boxes; a box that has been typed in wins over the
  // text. An end at or before the start means the plan runs overnight.
  const [startTime, setStartTime] = useState('')
  const [endTime, setEndTime] = useState('')
  const parsed = parseTimesFromText(text)
  const start = startTime || parsed.time
  const end = endTime || parsed.endTime
  const span: Span = {
    start_time: start,
    end_date: start && end && end <= start ? addDays(iso, 1) : null,
    end_time: start && end ? end : null,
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
      setStartTime('')
      setEndTime('')
      onDone()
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
        <button type="button" className="btn" onClick={onDone} disabled={busy}>
          Cancel
        </button>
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
        <label className="timebox">
          <span className="small muted">Starts</span>
          <input className="input" type="time" aria-label="Starts at" value={start ?? ''} onChange={(e) => setStartTime(e.target.value)} />
        </label>
        <label className="timebox">
          <span className="small muted">Ends</span>
          <input className="input" type="time" aria-label="Ends at" value={end ?? ''} disabled={!start} onChange={(e) => setEndTime(e.target.value)} />
        </label>
        {span.end_date && <span className="small muted span-hint">{describeSpan({ date: iso, ...span })}</span>}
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
  onDelete,
}: {
  people: Person[]
  copy: Copy
  initial: CalEvent
  viewer: string | null
  onSave: (input: Partial<EventInput>) => Promise<void>
  onCancel: () => void
  onDelete: () => Promise<void>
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
        <button
          type="button"
          className="btn"
          style={{ color: 'var(--danger)' }}
          aria-label={`Delete ${initial.title}`}
          disabled={busy}
          onClick={() => {
            setBusy(true)
            void onDelete()
          }}
        >
          Delete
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
  const [open, setOpen] = useState(false)
  return (
    <li className="drow note">
      <button type="button" className="drow-btn" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label={text.trim() ? `Day note: ${text.trim()}. Tap to edit` : 'Add a note for this day'}>
        <NoteIcon />
        <span className="dmain">
          <span className="dtitle">Note</span>
          <span className="dsub">{text.trim() || (locked ? LOCKED_MESSAGE : 'Anything to remember about this day')}</span>
        </span>
        <Chevron down={open} />
      </button>
      {open && (
        <div className="dedit">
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
            data-autofocus
          />
          <div className="saving" aria-live="polite">
            {status === 'saving' ? 'Saving...' : status === 'saved' ? 'Saved' : ''}
          </div>
        </div>
      )}
    </li>
  )
}

function NoteIcon() {
  return (
    <span className="tag-icon" aria-hidden="true">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 4h12l4 4v12H4z M8 12h8M8 16h5" />
      </svg>
    </span>
  )
}
