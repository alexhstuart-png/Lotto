import { describe, expect, it } from 'vitest'
import {
  addDays,
  daysBetween,
  formatTime,
  isISODate,
  loadRangeForYear,
  monthGrid,
  parseTimeFromText,
  weekdayMon,
} from './dates'

describe('dates', () => {
  it('adds and subtracts days across month and year ends', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
    expect(addDays('2028-03-01', -1)).toBe('2028-02-29')
  })

  it('counts days between dates in both directions', () => {
    expect(daysBetween('2026-01-01', '2026-01-15')).toBe(14)
    expect(daysBetween('2026-01-15', '2026-01-01')).toBe(-14)
    expect(daysBetween('2026-10-01', '2026-10-05')).toBe(4) // across AU DST start
  })

  it('validates ISO dates strictly', () => {
    expect(isISODate('2026-02-29')).toBe(false)
    expect(isISODate('2028-02-29')).toBe(true)
    expect(isISODate('2026-1-5')).toBe(false)
    expect(isISODate(null)).toBe(false)
  })

  it('builds a Monday-start grid', () => {
    // December 2026 starts on a Tuesday
    const grid = monthGrid(2026, 11)
    expect(grid[0][0].iso).toBe('2026-11-30')
    expect(grid[0][1].iso).toBe('2026-12-01')
    expect(grid[0][1].inMonth).toBe(true)
    expect(grid[0][0].inMonth).toBe(false)
    expect(grid.length).toBe(5)
    expect(grid.every((r) => r.length === 7)).toBe(true)
    expect(weekdayMon('2026-12-07')).toBe(0)
    expect(weekdayMon('2026-12-13')).toBe(6)
  })

  it('loads two months either side of the year', () => {
    expect(loadRangeForYear(2026)).toEqual({ from: '2025-11-01', to: '2027-02-28' })
    expect(loadRangeForYear(2027)).toEqual({ from: '2026-11-01', to: '2028-02-29' })
  })

  it('reads a time out of quick-add text', () => {
    expect(parseTimeFromText('Dinner 6pm')).toEqual({ title: 'Dinner', time: '18:00' })
    expect(parseTimeFromText('Dentist 9:30am')).toEqual({ title: 'Dentist', time: '09:30' })
    expect(parseTimeFromText('Flight at 18:45')).toEqual({ title: 'Flight', time: '18:45' })
    expect(parseTimeFromText('12pm lunch')).toEqual({ title: 'lunch', time: '12:00' })
    expect(parseTimeFromText('Movie 12.15am')).toEqual({ title: 'Movie', time: '00:15' })
    expect(parseTimeFromText('Buy 2 tickets')).toEqual({ title: 'Buy 2 tickets', time: null })
    expect(parseTimeFromText('Swim')).toEqual({ title: 'Swim', time: null })
    expect(parseTimeFromText('6pm')).toEqual({ title: '6pm', time: '18:00' })
  })

  it('formats times for display', () => {
    expect(formatTime('18:00')).toBe('6pm')
    expect(formatTime('18:30')).toBe('6:30pm')
    expect(formatTime('00:15')).toBe('12:15am')
    expect(formatTime('12:00')).toBe('12pm')
    expect(formatTime(null)).toBe('')
  })
})
