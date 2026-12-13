import { describe, expect, it } from 'vitest'
import { mondayOf, weekLabel } from './week'

describe('week view helpers', () => {
  it('finds the Monday of any day', () => {
    expect(mondayOf('2026-12-13')).toBe('2026-12-07') // a Sunday
    expect(mondayOf('2026-12-14')).toBe('2026-12-14') // a Monday
    expect(mondayOf('2027-01-01')).toBe('2026-12-28') // across the year end
  })

  it('labels a week inside one month, across a month end and across a year end', () => {
    expect(weekLabel('2026-12-14')).toBe('Mon 14 to Sun 20 Dec 2026')
    expect(weekLabel('2026-11-30')).toBe('Mon 30 Nov to Sun 6 Dec 2026')
    expect(weekLabel('2026-12-28')).toBe('Mon 28 Dec to Sun 3 Jan 2026 to 2027')
  })
})
