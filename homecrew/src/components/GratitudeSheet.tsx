import { useState, type FormEvent } from 'react'
import { longDate } from '../lib/dates'
import type { GratitudeEntry } from '../lib/gratitude'
import { LOCKED_MESSAGE } from '../lib/billing'
import { canWrite, getState, removeGratitude, saveGratitude } from '../state/store'
import { Sheet } from './Sheet'

interface Props {
  date: string
  existing?: GratitudeEntry
  onClose: () => void
}

/** Entry sheet: two short things, Save. */
export function GratitudeSheet({ date, existing, onClose }: Props) {
  const [item1, setItem1] = useState(existing?.item1 ?? '')
  const [item2, setItem2] = useState(existing?.item2 ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const locked = !canWrite(getState())

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (locked) return
    if (!item1.trim() || !item2.trim()) {
      setError('Write two things, even small ones count')
      return
    }
    setBusy(true)
    const ok = await saveGratitude(date, item1.slice(0, 280), item2.slice(0, 280))
    setBusy(false)
    if (ok) onClose()
  }

  return (
    <Sheet title="Two things I was grateful for" onClose={onClose}>
      <p className="hint">{longDate(date)}</p>
      {locked && (
        <p className="hint locked-hint" role="status">
          Read only. {LOCKED_MESSAGE}.
        </p>
      )}
      <form onSubmit={submit} noValidate>
        <div className="field">
          <label htmlFor="g1">1.</label>
          <input id="g1" className="input" maxLength={280} value={item1} readOnly={locked} onChange={(e) => setItem1(e.target.value)} placeholder="e.g. Coffee on the back step" data-autofocus />
        </div>
        <div className="field">
          <label htmlFor="g2">2.</label>
          <input id="g2" className="input" maxLength={280} value={item2} readOnly={locked} onChange={(e) => setItem2(e.target.value)} placeholder="e.g. The kids laughing at dinner" />
        </div>
        {error && (
          <p className="error-text" role="alert">
            {error}
          </p>
        )}
        <div className="row" style={{ marginTop: 6 }}>
          {existing && (
            <button type="button" className="btn btn-danger" disabled={busy || locked} title={locked ? LOCKED_MESSAGE : undefined} onClick={() => void removeGratitude(existing.id).then((ok) => ok && onClose())}>
              Delete
            </button>
          )}
          <button type="submit" className="btn btn-primary grow" disabled={busy || locked} title={locked ? LOCKED_MESSAGE : undefined}>
            Save
          </button>
        </div>
      </form>
    </Sheet>
  )
}
