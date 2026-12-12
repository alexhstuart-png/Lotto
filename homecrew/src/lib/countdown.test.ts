import { describe, expect, it } from 'vitest'
import { addMonths, nextRosterChange, rosterChangeLabel, shiftsToGo, timeLeft } from './countdown'
import { overrideKey, type Roster, type Shift } from './roster'

describe('timeLeft', () => {
  it('today and tomorrow', () => {
    expect(timeLeft('2026-12-12', '2026-12-12')).toMatchObject({ label: 'Today', days: 0, daysLabel: '0 days' })
    expect(timeLeft('2026-12-12', '2026-12-13')).toMatchObject({ label: 'Tomorrow', days: 1, daysLabel: '1 day' })
  })

  it('plain days up to 13, weeks from 14', () => {
    expect(timeLeft('2026-12-12', '2026-12-25')).toMatchObject({ label: '13 days', days: 13 })
    expect(timeLeft('2026-12-12', '2026-12-26')).toMatchObject({ label: '2 weeks', days: 14 })
    expect(timeLeft('2026-12-12', '2026-12-27')).toMatchObject({ label: '2 weeks 1 day', days: 15 })
    expect(timeLeft('2026-12-12', '2027-01-04')).toMatchObject({ label: '3 weeks 2 days', days: 23 })
  })

  it('months and weeks past 8 weeks, with the exact day count', () => {
    expect(timeLeft('2026-12-12', '2027-02-06')).toMatchObject({ label: '8 weeks', days: 56 })
    expect(timeLeft('2026-12-12', '2027-02-07')).toMatchObject({ label: '1 month 3 weeks', days: 57 })
    expect(timeLeft('2026-12-12', '2027-04-19')).toMatchObject({ label: '4 months 1 week', days: 128, daysLabel: '128 days' })
    expect(timeLeft('2026-12-12', '2027-12-12')).toMatchObject({ label: '12 months', days: 365 })
  })

  it('month rollover counts calendar months, clamping short months', () => {
    expect(addMonths('2027-01-31', 1)).toBe('2027-02-28')
    expect(addMonths('2028-01-31', 1)).toBe('2028-02-29')
    // 31 Jan to 30 Apr: the third clamped month lands exactly on 30 Apr
    expect(timeLeft('2027-01-31', '2027-04-30')).toMatchObject({ label: '3 months', days: 89 })
    // 31 Jan to 29 Apr: two months land on 31 Mar, then 29 days = 4 weeks
    expect(timeLeft('2027-01-31', '2027-04-29')).toMatchObject({ label: '2 months 4 weeks', days: 88 })
    // 30 Nov to 1 Mar crosses the year end
    expect(timeLeft('2026-11-30', '2027-03-01')).toMatchObject({ label: '3 months', days: 91 })
  })

  it('leap year day counts are exact', () => {
    expect(timeLeft('2028-02-01', '2028-03-01')).toMatchObject({ label: '4 weeks 1 day', days: 29 })
    expect(timeLeft('2027-02-01', '2027-03-01')).toMatchObject({ label: '4 weeks', days: 28 })
    expect(timeLeft('2028-01-01', '2029-01-01')?.days).toBe(366)
  })

  it('a multi day plan under way says which day it is, and drops off after the end', () => {
    expect(timeLeft('2026-12-11', '2026-12-10', '2026-12-14')).toMatchObject({ label: 'On now, day 2 of 5', onNow: { day: 2, of: 5 } })
    expect(timeLeft('2026-12-14', '2026-12-10', '2026-12-14')?.onNow).toEqual({ day: 5, of: 5 })
    expect(timeLeft('2026-12-15', '2026-12-10', '2026-12-14')).toBeNull()
    expect(timeLeft('2026-12-11', '2026-12-10', null)).toBeNull()
  })
})

const alt: Roster = { start: '2026-12-07', on: 7, off: 7, mode: 'alt' }
const person = { id: 'p1', roster: alt }

describe('shiftsToGo', () => {
  it('counts day and night shifts between tomorrow and the day before, with overrides and no leave', () => {
    // swing 7 to 13 Dec days, 14 to 20 off, 21 to 27 nights
    expect(shiftsToGo(person, new Map(), '2026-12-10', '2026-12-24')).toBe(6) // 11,12,13 (D) + 21,22,23 (N)
    const overrides = new Map<string, Shift>([
      [overrideKey('p1', '2026-12-12'), 'L'], // leave inside the day swing
      [overrideKey('p1', '2026-12-16'), 'D'], // extra shift on a day off
    ])
    expect(shiftsToGo(person, overrides, '2026-12-10', '2026-12-24')).toBe(6)
    expect(shiftsToGo(person, new Map(), '2026-12-10', '2026-12-11')).toBe(0)
  })

  it('is null for a person with no roster', () => {
    expect(shiftsToGo({ id: 'p2', roster: null }, new Map(), '2026-12-10', '2026-12-24')).toBeNull()
    expect(shiftsToGo(null, new Map(), '2026-12-10', '2026-12-24')).toBeNull()
  })
})

describe('nextRosterChange', () => {
  it('while working, counts to the next day off with shifts to go', () => {
    const c = nextRosterChange(person, new Map(), '2026-12-10')
    expect(c).toEqual({ kind: 'off', date: '2026-12-14', days: 4, shiftsToGo: 3 })
    expect(rosterChangeLabel(c!)).toBe('Days off in 4 days')
  })

  it('while off, counts to the next shift', () => {
    const c = nextRosterChange(person, new Map(), '2026-12-17')
    expect(c).toEqual({ kind: 'work', date: '2026-12-21', days: 4, shiftsToGo: 0 })
    expect(rosterChangeLabel(c!)).toBe('Back to work in 4 days')
    expect(rosterChangeLabel(nextRosterChange(person, new Map(), '2026-12-20')!)).toBe('Back to work tomorrow')
  })

  it('leave counts as off, and an override can bring the change forward', () => {
    const overrides = new Map<string, Shift>([[overrideKey('p1', '2026-12-12'), 'L']])
    expect(nextRosterChange(person, overrides, '2026-12-10')).toEqual({ kind: 'off', date: '2026-12-12', days: 2, shiftsToGo: 1 })
    // on leave today counts as off, so the next change is back to work
    expect(nextRosterChange(person, overrides, '2026-12-12')?.kind).toBe('work')
  })

  it('is null with no roster', () => {
    expect(nextRosterChange({ id: 'p2', roster: null }, new Map(), '2026-12-10')).toBeNull()
  })
})
