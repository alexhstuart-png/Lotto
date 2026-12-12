/**
 * Paint mode: pure rules for filling in shifts by tapping days.
 * Nothing here touches the store or the network.
 */
import { addDays } from './dates'
import { overrideKey, type Shift } from './roster'
import { enabledShifts, shiftLabel, type ShiftTypes } from './shiftTypes'

/** What the brush picker offers. 'clear' removes whatever is stored. */
export type Brush = Shift | 'clear'

/** Enabled shift types, Off last so it sits next to Clear, then Clear. */
export function brushesFor(types: ShiftTypes): Brush[] {
  const on = enabledShifts(types)
  return [...on.filter((s) => s !== 'O'), ...on.filter((s) => s === 'O'), 'clear']
}

export function brushLabel(types: ShiftTypes, b: Brush): string {
  return b === 'clear' ? 'Clear' : shiftLabel(types, b)
}

/** 'manual' = no fixed pattern (every shift is a stored row); 'pattern' = repeating roster with overrides. */
export type RosterKind = 'manual' | 'pattern'

/**
 * The value to store for a day after applying a brush, or null to remove the
 * stored row.
 *
 * - Tapping a day that already holds the same shift clears it (one tap undo).
 * - Clear always removes the row.
 * - For a manual person, Off also removes the row: with no pattern, no row
 *   simply means no shift.
 * - For a pattern person, Off stores an Off override so the pattern is hidden
 *   for that day; Clear removes the override so the pattern shows again.
 */
export function applyBrush(currentShift: Shift | null, brush: Brush, rosterKind: RosterKind): Shift | null {
  if (brush === 'clear') return null
  if (brush === 'O' && rosterKind === 'manual') return null
  if (currentShift === brush) return null
  return brush
}

/** One stored change: null shift = remove the row. */
export interface ShiftChange {
  personId: string
  date: string
  shift: Shift | null
}

/**
 * Copy one person's Monday to Sunday shifts from the week starting
 * `fromMonday` onto the week starting `toMonday`. Every target day gets a
 * change: the source shift, or null (remove) where the source week has none,
 * so the target week ends up as an exact copy.
 */
export function copyWeek(overrides: ReadonlyMap<string, Shift> | Readonly<Record<string, Shift>>, personId: string, fromMonday: string, toMonday: string): ShiftChange[] {
  const get = (key: string): Shift | undefined => (overrides instanceof Map ? overrides.get(key) : (overrides as Record<string, Shift>)[key])
  const out: ShiftChange[] = []
  for (let i = 0; i < 7; i++) {
    const src = addDays(fromMonday, i)
    const dst = addDays(toMonday, i)
    out.push({ personId, date: dst, shift: get(overrideKey(personId, src)) ?? null })
  }
  return out
}

/** Word the running count: "7 shifts added", "7 shifts added, 2 cleared". */
export function paintSummary(added: number, cleared: number): string {
  const a = `${added} ${added === 1 ? 'shift' : 'shifts'} added`
  return cleared ? `${a}, ${cleared} cleared` : a
}
