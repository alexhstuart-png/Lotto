import { daysBetween, isISODate } from './dates'

/** D = day shift, N = night shift, O = off, L = leave, E = event (training, courses, one offs) */
export type Shift = 'D' | 'N' | 'O' | 'L' | 'E'

/** Default labels; households can rename them (see shiftTypes.ts). */
export const SHIFT_LABEL: Record<Shift, string> = {
  D: 'Day',
  N: 'Night',
  O: 'Off',
  L: 'Leave',
  E: 'Event',
}

/** Repeating pattern modes. 'manual' is a roster with no pattern at all. */
export type PatternMode = 'days' | 'nights' | 'alt' | 'split'
export type RosterMode = PatternMode | 'manual'

export const ROSTER_MODE_LABEL: Record<PatternMode, string> = {
  days: 'Days only',
  nights: 'Nights only',
  alt: 'Alternate day and night swings',
  split: 'Split swing (days then nights)',
}

export interface PatternRoster {
  /** First day of the first swing, YYYY-MM-DD */
  start: string
  /** Days on per swing */
  on: number
  /** Days off after each swing */
  off: number
  mode: PatternMode
  /** For split mode: how many of the "on" days are day shifts. Defaults to half, rounded up. */
  split?: number
}

/**
 * No fixed pattern (contractors, casuals): the person counts as rostered,
 * but every shift comes from cal_shift_overrides, which the UI calls
 * "shifts" for them. Stored as {"mode":"manual"} in cal_people.roster.
 */
export interface ManualRoster {
  mode: 'manual'
}

export type Roster = PatternRoster | ManualRoster

export const MANUAL_ROSTER: ManualRoster = { mode: 'manual' }

export const ROSTER_MODES: PatternMode[] = ['days', 'nights', 'alt', 'split']

export function isManualRoster(r: Roster | null | undefined): r is ManualRoster {
  return !!r && r.mode === 'manual'
}

export function isPatternRoster(r: Roster | null | undefined): r is PatternRoster {
  return !!r && r.mode !== 'manual'
}

export function isRoster(x: unknown): x is Roster {
  if (!x || typeof x !== 'object') return false
  const r = x as Record<string, unknown>
  if (r.mode === 'manual') return true
  if (!isISODate(r.start)) return false
  if (!Number.isInteger(r.on) || (r.on as number) < 1 || (r.on as number) > 365) return false
  if (!Number.isInteger(r.off) || (r.off as number) < 0 || (r.off as number) > 365) return false
  if (!ROSTER_MODES.includes(r.mode as PatternMode)) return false
  if (r.split !== undefined && (!Number.isInteger(r.split) || (r.split as number) < 0)) return false
  return true
}

/** Normalise a roster read from the database; returns null when unusable. */
export function normaliseRoster(x: unknown): Roster | null {
  if (!isRoster(x)) return null
  if (x.mode === 'manual') return { mode: 'manual' }
  const r: PatternRoster = { start: x.start, on: x.on, off: x.off, mode: x.mode }
  if (x.mode === 'split') r.split = Math.min(x.split ?? splitDefault(x.on), x.on)
  return r
}

export function splitDefault(on: number): number {
  return Math.ceil(on / 2)
}

/**
 * Shift the roster puts a person on for a date, with no overrides applied.
 * A manual roster has no pattern, so it answers null for every date.
 *
 * The cycle is `on` days of work followed by `off` days off, repeated
 * forwards and backwards from `start` (dates before the start follow the
 * same pattern extrapolated back). Modes:
 *  - days:   every swing is day shift
 *  - nights: every swing is night shift
 *  - alt:    swings alternate day, night, day, night ... starting with days
 *  - split:  the first `split` days of each swing are days, the rest nights
 */
export function rosterShift(roster: Roster, iso: string): Shift | null {
  if (roster.mode === 'manual') return null
  const cycle = roster.on + roster.off
  if (cycle <= 0) return 'O'
  const diff = daysBetween(roster.start, iso)
  const swing = Math.floor(diff / cycle)
  const pos = diff - swing * cycle // 0 .. cycle-1, always non-negative
  if (pos >= roster.on) return 'O'
  switch (roster.mode) {
    case 'days':
      return 'D'
    case 'nights':
      return 'N'
    case 'alt':
      return swing % 2 === 0 ? 'D' : 'N'
    case 'split': {
      const split = roster.split ?? splitDefault(roster.on)
      return pos < split ? 'D' : 'N'
    }
  }
}

export interface RosteredPerson {
  id: string
  roster: Roster | null
}

/** Overrides keyed by `${personId}|${iso}` */
export type OverrideMap = ReadonlyMap<string, Shift>

export function overrideKey(personId: string, iso: string): string {
  return `${personId}|${iso}`
}

/**
 * The shift shown for a person on a date: a manual override beats the
 * roster, and a person with no roster and no override has no shift.
 */
export function effectiveShift(
  person: RosteredPerson,
  iso: string,
  overrides: OverrideMap,
): Shift | null {
  const o = overrides.get(overrideKey(person.id, iso))
  if (o) return o
  if (person.roster) return rosterShift(person.roster, iso)
  return null
}

/** Number of days in a full cycle; 0 for a manual roster. */
export function cycleLength(roster: Roster): number {
  return roster.mode === 'manual' ? 0 : roster.on + roster.off
}

/** Human summary like "8 on, 6 off, alternate day and night swings". */
export function describeRoster(roster: Roster): string {
  if (roster.mode === 'manual') return 'No fixed pattern, picks their own days'
  const base = `${roster.on} on, ${roster.off} off`
  switch (roster.mode) {
    case 'days':
      return `${base}, days`
    case 'nights':
      return `${base}, nights`
    case 'alt':
      return `${base}, alternating days and nights`
    case 'split': {
      const s = roster.split ?? splitDefault(roster.on)
      return `${base}, ${s} days then ${roster.on - s} nights`
    }
  }
}
