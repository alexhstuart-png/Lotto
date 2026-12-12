import { brushesFor, brushLabel, paintSummary, type Brush } from '../lib/paint'
import type { ShiftTypes } from '../lib/shiftTypes'
import type { Person } from '../lib/types'
import type { PaintStats } from '../state/store'

interface Props {
  types: ShiftTypes
  person: Person
  people: Person[]
  onPerson: (id: string) => void
  brush: Brush
  onBrush: (b: Brush) => void
  stats: PaintStats
  onUndo: () => void
  onRepeatWeek: () => void
  onClearMonth: () => void
  onDone: () => void
}

/** Pinned above the tab bar while painting: brush picker, count, helpers, Done. */
export function PaintBar({ types, person, people, onPerson, brush, onBrush, stats, onUndo, onRepeatWeek, onClearMonth, onDone }: Props) {
  return (
    <div className="paintbar" role="region" aria-label="Fill in shifts">
      <div className="paintbar-row">
        <div className="seg paint-brushes" role="group" aria-label="Brush">
          {brushesFor(types).map((b) => (
            <button key={b} type="button" aria-pressed={brush === b} className={b === 'clear' ? '' : `brush-${b}`} onClick={() => onBrush(b)}>
              {brushLabel(types, b)}
            </button>
          ))}
        </div>
        <span className="paint-count small" aria-live="polite">
          {paintSummary(stats.added, stats.cleared)}
        </span>
      </div>
      <div className="paintbar-row">
        {people.length > 1 ? (
          <label className="paint-who small">
            <span className="visually-hidden">Whose shifts</span>
            <select className="select" value={person.id} onChange={(e) => onPerson(e.target.value)} aria-label="Whose shifts">
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <span className="paint-who small muted">{person.name}'s shifts</span>
        )}
        <button type="button" className="btn btn-sm btn-ghost" onClick={onUndo} disabled={stats.undoDepth === 0}>
          Undo
        </button>
        <button type="button" className="btn btn-sm btn-ghost" onClick={onRepeatWeek}>
          Repeat last week
        </button>
        <button type="button" className="btn btn-sm btn-ghost" onClick={onClearMonth}>
          Clear this month
        </button>
        <button type="button" className="btn btn-sm btn-primary" onClick={onDone}>
          Done
        </button>
      </div>
    </div>
  )
}
