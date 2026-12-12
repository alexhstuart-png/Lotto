import { describe, expect, it } from 'vitest'
import { addDays, eachDay } from './dates'
import {
  effectiveShift,
  isManualRoster,
  normaliseRoster,
  overrideKey,
  rosterShift,
  type PatternRoster,
  type Roster,
  type Shift,
} from './roster'

function pattern(roster: Roster, from: string, days: number): string {
  return eachDay(from, addDays(from, days - 1)).map((d) => rosterShift(roster, d)).join('')
}

describe('rosterShift', () => {
  it('8 on 6 off, all days', () => {
    const r: Roster = { start: '2026-01-05', on: 8, off: 6, mode: 'days' }
    expect(pattern(r, '2026-01-05', 28)).toBe('DDDDDDDDOOOOOO'.repeat(2))
  })

  it('alternates day and night swings', () => {
    const r: Roster = { start: '2026-01-05', on: 7, off: 7, mode: 'alt' }
    expect(pattern(r, '2026-01-05', 28)).toBe('DDDDDDDOOOOOOO' + 'NNNNNNNOOOOOOO')
    // third swing goes back to days
    expect(rosterShift(r, addDays('2026-01-05', 28))).toBe('D')
  })

  it('split swing: days first then nights, default split is half rounded up', () => {
    const r: Roster = { start: '2026-01-05', on: 14, off: 7, mode: 'split' }
    expect(pattern(r, '2026-01-05', 21)).toBe('DDDDDDD' + 'NNNNNNN' + 'OOOOOOO')
    const r2: Roster = { ...r, split: 4 }
    expect(pattern(r2, '2026-01-05', 21)).toBe('DDDD' + 'NNNNNNNNNN' + 'OOOOOOO')
    const odd: Roster = { start: '2026-01-05', on: 5, off: 2, mode: 'split' }
    expect(pattern(odd, '2026-01-05', 7)).toBe('DDDNNOO')
  })

  it('dates before the start follow the pattern backwards', () => {
    const r: Roster = { start: '2026-01-15', on: 8, off: 6, mode: 'days' }
    // the 6 days before start are the previous swing's days off
    expect(pattern(r, '2026-01-09', 6)).toBe('OOOOOO')
    // and before that, 8 days on
    expect(pattern(r, '2026-01-01', 8)).toBe('DDDDDDDD')
    // a year earlier still lands on a valid cycle position
    expect(['D', 'O']).toContain(rosterShift(r, '2025-01-01'))
  })

  it('alternating swings also alternate going backwards', () => {
    const r: Roster = { start: '2026-01-15', on: 7, off: 7, mode: 'alt' }
    // swing before the start is nights, the one before that is days
    expect(rosterShift(r, '2026-01-01')).toBe('N')
    expect(rosterShift(r, '2025-12-18')).toBe('D')
    expect(rosterShift(r, '2026-01-15')).toBe('D')
  })

  it('nights only', () => {
    const r: Roster = { start: '2026-02-02', on: 4, off: 4, mode: 'nights' }
    expect(pattern(r, '2026-02-02', 8)).toBe('NNNNOOOO')
  })

  it('zero days off means always on', () => {
    const r: Roster = { start: '2026-02-02', on: 5, off: 0, mode: 'days' }
    expect(pattern(r, '2026-01-20', 10)).toBe('DDDDDDDDDD')
  })
})

describe('effectiveShift', () => {
  const person = { id: 'p1', roster: { start: '2026-01-05', on: 8, off: 6, mode: 'days' } as Roster }

  it('override beats the roster', () => {
    const overrides = new Map<string, Shift>([[overrideKey('p1', '2026-01-05'), 'L']])
    expect(effectiveShift(person, '2026-01-05', overrides)).toBe('L')
    expect(effectiveShift(person, '2026-01-06', overrides)).toBe('D')
    expect(effectiveShift(person, '2026-01-13', overrides)).toBe('O')
  })

  it('override on a day off can make it a work day', () => {
    const overrides = new Map<string, Shift>([[overrideKey('p1', '2026-01-13'), 'N']])
    expect(effectiveShift(person, '2026-01-13', overrides)).toBe('N')
  })

  it('no roster and no override gives no shift, but an override still shows', () => {
    const noRoster = { id: 'p2', roster: null }
    expect(effectiveShift(noRoster, '2026-01-05', new Map())).toBeNull()
    const overrides = new Map<string, Shift>([[overrideKey('p2', '2026-01-05'), 'O']])
    expect(effectiveShift(noRoster, '2026-01-05', overrides)).toBe('O')
  })

  it('overrides for another person do not leak', () => {
    const overrides = new Map<string, Shift>([[overrideKey('p9', '2026-01-05'), 'L']])
    expect(effectiveShift(person, '2026-01-05', overrides)).toBe('D')
  })
})

describe('manual roster', () => {
  const manual = { id: 'm1', roster: { mode: 'manual' as const } }
  it('has no pattern shift on any date and never throws', () => {
    expect(rosterShift({ mode: 'manual' }, '2026-01-05')).toBeNull()
    expect(rosterShift({ mode: 'manual' }, '1999-12-31')).toBeNull()
    expect(effectiveShift(manual, '2026-01-05', new Map())).toBeNull()
  })
  it('takes every shift from overrides', () => {
    const overrides = new Map([[overrideKey('m1', '2026-01-05'), 'N' as const]])
    expect(effectiveShift(manual, '2026-01-05', overrides)).toBe('N')
    expect(effectiveShift(manual, '2026-01-06', overrides)).toBeNull()
  })
  it('round trips through normaliseRoster without a start date', () => {
    expect(normaliseRoster({ mode: 'manual' })).toEqual({ mode: 'manual' })
    expect(normaliseRoster({ mode: 'manual', start: 'junk' })).toEqual({ mode: 'manual' })
    expect(isManualRoster(normaliseRoster({ mode: 'manual' }))).toBe(true)
    expect(isManualRoster(normaliseRoster({ start: '2026-01-05', on: 8, off: 6, mode: 'days' }))).toBe(false)
  })
})

describe('normaliseRoster', () => {
  it('accepts a valid roster and rejects junk', () => {
    expect(normaliseRoster({ start: '2026-01-05', on: 8, off: 6, mode: 'days' })).toEqual({
      start: '2026-01-05', on: 8, off: 6, mode: 'days',
    })
    expect(normaliseRoster(null)).toBeNull()
    expect(normaliseRoster({ start: '2026-13-05', on: 8, off: 6, mode: 'days' })).toBeNull()
    expect(normaliseRoster({ start: '2026-01-05', on: 0, off: 6, mode: 'days' })).toBeNull()
    expect(normaliseRoster({ start: '2026-01-05', on: 8, off: 6, mode: 'weird' })).toBeNull()
  })

  it('fills and clamps the split', () => {
    expect((normaliseRoster({ start: '2026-01-05', on: 7, off: 7, mode: 'split' }) as PatternRoster | null)?.split).toBe(4)
    expect((normaliseRoster({ start: '2026-01-05', on: 7, off: 7, mode: 'split', split: 20 }) as PatternRoster | null)?.split).toBe(7)
  })
})
