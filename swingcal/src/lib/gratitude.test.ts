import { describe, expect, it } from 'vitest'
import {
  backupPromptDue,
  currentStreak,
  groupByMonth,
  localNow,
  longestStreak,
  previousMonth,
  topWords,
  whichSummaryIsDue,
  type GratitudeEntry,
} from './gratitude'

function entry(date: string, item1 = 'coffee', item2 = 'sunshine'): GratitudeEntry {
  return { id: date, user_id: 'u', household_id: 'h', date, item1, item2, created_at: '', updated_at: '' }
}

describe('localNow', () => {
  it('gives the wall clock in the zone, across midnight', () => {
    // 2026-12-31 16:30 UTC is 00:30 on 1 Jan in Perth (UTC+8)
    const now = new Date('2026-12-31T16:30:00Z')
    expect(localNow(now, 'Australia/Perth')).toEqual({ date: '2027-01-01', time: '00:30' })
    expect(localNow(now, 'UTC')).toEqual({ date: '2026-12-31', time: '16:30' })
    // Sydney in summer is UTC+11
    expect(localNow(now, 'Australia/Sydney')).toEqual({ date: '2027-01-01', time: '03:30' })
  })

  it('falls back to a real zone on a bad name', () => {
    const r = localNow(new Date('2026-06-01T10:00:00Z'), 'Not/AZone')
    expect(r.date).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(r.time).toMatch(/^\d{2}:\d{2}$/)
  })
})

describe('backupPromptDue', () => {
  it('shows after the reminder time with no entry', () => {
    expect(backupPromptDue({ date: '2026-12-10', time: '20:00' }, true, '20:00', false)).toBe(true)
    expect(backupPromptDue({ date: '2026-12-10', time: '19:59' }, true, '20:00', false)).toBe(false)
    expect(backupPromptDue({ date: '2026-12-10', time: '23:59' }, true, '20:00', true)).toBe(false)
    expect(backupPromptDue({ date: '2026-12-10', time: '23:59' }, false, '20:00', false)).toBe(false)
  })
})

describe('whichSummaryIsDue', () => {
  const has = (set: string[]) => (ym: string) => set.includes(ym)
  const hasYear = (years: number[]) => (y: number) => years.includes(y)

  it('monthly summary is due on the 1st when the previous month has entries', () => {
    expect(
      whichSummaryIsDue({ todayLocal: '2026-12-01', lastMonthSeen: '2026-10', lastYearSeen: 2025, monthHasEntries: has(['2026-11']), yearHasEntries: hasYear([]) }),
    ).toEqual({ kind: 'month', ym: '2026-11' })
  })

  it('is also due later in the month if not yet seen', () => {
    expect(
      whichSummaryIsDue({ todayLocal: '2026-12-19', lastMonthSeen: null, lastYearSeen: null, monthHasEntries: has(['2026-11']), yearHasEntries: hasYear([]) }),
    ).toEqual({ kind: 'month', ym: '2026-11' })
  })

  it('skips silently when the previous month is empty or already seen', () => {
    expect(
      whichSummaryIsDue({ todayLocal: '2026-12-01', lastMonthSeen: null, lastYearSeen: null, monthHasEntries: has(['2026-10']), yearHasEntries: hasYear([]) }),
    ).toBeNull()
    expect(
      whichSummaryIsDue({ todayLocal: '2026-12-01', lastMonthSeen: '2026-11', lastYearSeen: null, monthHasEntries: has(['2026-11']), yearHasEntries: hasYear([]) }),
    ).toBeNull()
  })

  it('on 1 January the year memory wins over the December summary', () => {
    expect(
      whichSummaryIsDue({ todayLocal: '2027-01-01', lastMonthSeen: '2026-11', lastYearSeen: 2025, monthHasEntries: has(['2026-12']), yearHasEntries: hasYear([2026]) }),
    ).toEqual({ kind: 'year', year: 2026 })
  })

  it('after the year memory is marked seen, December falls through to the monthly summary', () => {
    expect(
      whichSummaryIsDue({ todayLocal: '2027-01-01', lastMonthSeen: '2026-11', lastYearSeen: 2026, monthHasEntries: has(['2026-12']), yearHasEntries: hasYear([2026]) }),
    ).toEqual({ kind: 'month', ym: '2026-12' })
  })

  it('a brand new user on 1 January with no history sees nothing', () => {
    expect(
      whichSummaryIsDue({ todayLocal: '2027-01-01', lastMonthSeen: null, lastYearSeen: null, monthHasEntries: has([]), yearHasEntries: hasYear([]) }),
    ).toBeNull()
  })

  it('uses the local date, so just after midnight on the 1st in Perth counts as the new month', () => {
    const local = localNow(new Date('2026-11-30T16:05:00Z'), 'Australia/Perth') // 00:05 on 1 Dec in Perth
    expect(local.date).toBe('2026-12-01')
    expect(
      whichSummaryIsDue({ todayLocal: local.date, lastMonthSeen: null, lastYearSeen: null, monthHasEntries: has(['2026-11']), yearHasEntries: hasYear([]) }),
    ).toEqual({ kind: 'month', ym: '2026-11' })
    // while in UTC it is still November, so nothing is due yet
    const utc = localNow(new Date('2026-11-30T16:05:00Z'), 'UTC')
    expect(
      whichSummaryIsDue({ todayLocal: utc.date, lastMonthSeen: null, lastYearSeen: null, monthHasEntries: has(['2026-11']), yearHasEntries: hasYear([]) }),
    ).toBeNull()
  })

  it('previousMonth wraps the year', () => {
    expect(previousMonth('2027-01')).toBe('2026-12')
    expect(previousMonth('2026-03')).toBe('2026-02')
  })
})

describe('streaks', () => {
  it('finds the longest run of consecutive days', () => {
    expect(longestStreak(['2026-01-01', '2026-01-02', '2026-01-03', '2026-01-05', '2026-01-06'])).toBe(3)
    expect(longestStreak(['2026-02-27', '2026-02-28', '2026-03-01'])).toBe(3)
    expect(longestStreak([])).toBe(0)
    expect(longestStreak(['2026-01-01', '2026-01-01'])).toBe(1)
  })

  it('current streak counts back from today', () => {
    expect(currentStreak(['2026-01-08', '2026-01-09', '2026-01-10'], '2026-01-10')).toBe(3)
    expect(currentStreak(['2026-01-08', '2026-01-09'], '2026-01-10')).toBe(0)
  })
})

describe('words', () => {
  it('counts words with common ones removed', () => {
    const words = topWords(['The kids and the dog', 'A walk with the dog', 'Dog, coffee and the beach'])
    expect(words[0]).toEqual({ word: 'dog', count: 3 })
    expect(words.find((w) => w.word === 'the')).toBeUndefined()
    expect(words.find((w) => w.word === 'and')).toBeUndefined()
  })

  it('groups entries by month in order', () => {
    const g = groupByMonth([entry('2026-03-02'), entry('2026-01-05'), entry('2026-01-01')])
    expect(g.map((x) => x.ym)).toEqual(['2026-01', '2026-03'])
    expect(g[0].entries.map((e) => e.date)).toEqual(['2026-01-01', '2026-01-05'])
  })
})
