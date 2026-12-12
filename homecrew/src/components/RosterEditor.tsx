import { useMemo, useState, type FormEvent } from 'react'
import { addDays, eachDay, isISODate, todayISO } from '../lib/dates'
import { isManualRoster, isPatternRoster, MANUAL_ROSTER, ROSTER_MODE_LABEL, ROSTER_MODES, rosterShift, splitDefault, type PatternMode, type PatternRoster } from '../lib/roster'
import type { Person } from '../lib/types'
import { LOCKED_MESSAGE } from '../lib/billing'
import { canWrite, getState, updatePerson } from '../state/store'
import { Sheet } from './Sheet'
import { ShiftTag } from './ShiftTag'

interface Props {
  person: Person
  onClose: () => void
  /** Called after "No fixed pattern" is saved, so the app can open paint mode straight away. */
  onManualSaved?: (personId: string) => void
}

type WorkType = 'pattern' | 'manual'

export function RosterEditor({ person, onClose, onManualSaved }: Props) {
  const r = isPatternRoster(person.roster) ? person.roster : null
  const [workType, setWorkType] = useState<WorkType>(isManualRoster(person.roster) ? 'manual' : 'pattern')
  const [start, setStart] = useState(r?.start ?? todayISO())
  const [on, setOn] = useState(String(r?.on ?? 8))
  const [off, setOff] = useState(String(r?.off ?? 6))
  const [mode, setMode] = useState<PatternMode>(r?.mode ?? 'days')
  const [split, setSplit] = useState(String(r?.split ?? splitDefault(r?.on ?? 8)))
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const locked = !canWrite(getState())

  const draft = useMemo((): PatternRoster | null => {
    const onN = Number(on)
    const offN = Number(off)
    if (!isISODate(start) || !Number.isInteger(onN) || onN < 1 || onN > 365) return null
    if (!Number.isInteger(offN) || offN < 0 || offN > 365) return null
    const d: PatternRoster = { start, on: onN, off: offN, mode }
    if (mode === 'split') {
      const s = Number(split)
      if (!Number.isInteger(s) || s < 0 || s > onN) return null
      d.split = s
    }
    return d
  }, [start, on, off, mode, split])

  const preview = useMemo(() => {
    if (!draft) return []
    return eachDay(draft.start, addDays(draft.start, Math.min(27, (draft.on + draft.off) * 2 - 1))).map((d) => rosterShift(draft, d) ?? 'O')
  }, [draft])

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (workType === 'manual') {
      setBusy(true)
      const wasManual = isManualRoster(person.roster)
      const ok = await updatePerson(person.id, { roster: MANUAL_ROSTER })
      setBusy(false)
      if (ok) {
        onClose()
        if (!wasManual) onManualSaved?.(person.id)
      }
      return
    }
    if (!draft) {
      setError('Check the start date and the on and off days')
      return
    }
    setBusy(true)
    const ok = await updatePerson(person.id, { roster: draft })
    setBusy(false)
    if (ok) onClose()
  }

  async function clear() {
    setBusy(true)
    const ok = await updatePerson(person.id, { roster: null })
    setBusy(false)
    if (ok) onClose()
  }

  const canSave = !busy && !locked && (workType === 'manual' || draft !== null)

  return (
    <Sheet title={`${person.name}'s roster`} onClose={onClose}>
      <form onSubmit={submit} noValidate>
        <div className="label" style={{ marginBottom: 6 }}>
          How does {person.name} work?
        </div>
        <div className="typepick" role="group" aria-label="Work type">
          <button type="button" aria-pressed={workType === 'pattern'} onClick={() => setWorkType('pattern')} data-autofocus>
            Repeating roster
            <span>Swings that repeat, like 8 on 6 off or 7 days then 7 nights</span>
          </button>
          <button type="button" aria-pressed={workType === 'manual'} onClick={() => setWorkType('manual')}>
            No fixed pattern, I'll pick my days
            <span>Contractors and casuals: fill in shifts on the calendar as you get them</span>
          </button>
        </div>
        {workType === 'pattern' && (
          <>
            <div className="field">
              <label htmlFor="r-start">First day of a swing</label>
              <input id="r-start" className="input" type="date" value={start} onChange={(e) => setStart(e.target.value)} />
              <span className="small muted">Pick any day that is the first day on. The pattern repeats forwards and backwards from here.</span>
            </div>
            <div className="row">
              <div className="field grow">
                <label htmlFor="r-on">Days on</label>
                <input id="r-on" className="input" type="number" inputMode="numeric" min={1} max={365} value={on} onChange={(e) => setOn(e.target.value)} />
              </div>
              <div className="field grow">
                <label htmlFor="r-off">Days off</label>
                <input id="r-off" className="input" type="number" inputMode="numeric" min={0} max={365} value={off} onChange={(e) => setOff(e.target.value)} />
              </div>
            </div>
            <div className="field">
              <label htmlFor="r-mode">Pattern</label>
              <select id="r-mode" className="select" value={mode} onChange={(e) => setMode(e.target.value as PatternMode)}>
                {ROSTER_MODES.map((m) => (
                  <option key={m} value={m}>
                    {ROSTER_MODE_LABEL[m]}
                  </option>
                ))}
              </select>
            </div>
            {mode === 'split' && (
              <div className="field">
                <label htmlFor="r-split">Day shifts at the start of each swing</label>
                <input id="r-split" className="input" type="number" inputMode="numeric" min={0} max={Number(on) || 365} value={split} onChange={(e) => setSplit(e.target.value)} />
                <span className="small muted">The rest of the swing is nights.</span>
              </div>
            )}
            <div className="label">Preview from the start date</div>
            <div className="preview" aria-label="Roster preview">
              {preview.map((s, i) => (
                <ShiftTag key={i} shift={s} />
              ))}
            </div>
          </>
        )}
        {workType === 'manual' && (
          <p className="hint">
            {person.name} will show on the calendar like everyone else, with shifts only on the days you fill in. Use "Fill in shifts" above the month to paint days, nights and leave in a few taps.
          </p>
        )}
        {error && (
          <p className="error-text" role="alert">
            {error}
          </p>
        )}
        <div className="row" style={{ marginTop: 14 }}>
          {person.roster && (
            <button type="button" className="btn btn-danger" onClick={() => void clear()} disabled={busy || locked} title={locked ? LOCKED_MESSAGE : undefined}>
              Remove roster
            </button>
          )}
          <button type="submit" className="btn btn-primary grow" disabled={!canSave} title={locked ? LOCKED_MESSAGE : undefined}>
            {workType === 'manual' ? (isManualRoster(person.roster) ? 'Save' : 'Save and fill in shifts') : 'Save roster'}
          </button>
        </div>
      </form>
    </Sheet>
  )
}
