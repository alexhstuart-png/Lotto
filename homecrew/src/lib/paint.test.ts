import { describe, expect, it } from 'vitest'
import { applyBrush, copyWeek, paintSummary } from './paint'
import { overrideKey, type Shift } from './roster'

describe('applyBrush', () => {
  it('tapping the same brush again clears the day', () => {
    expect(applyBrush('D', 'D', 'manual')).toBeNull()
    expect(applyBrush('N', 'N', 'pattern')).toBeNull()
    expect(applyBrush('L', 'L', 'manual')).toBeNull()
    expect(applyBrush('O', 'O', 'pattern')).toBeNull()
  })

  it('each brush on a manual person', () => {
    expect(applyBrush(null, 'D', 'manual')).toBe('D')
    expect(applyBrush(null, 'N', 'manual')).toBe('N')
    expect(applyBrush(null, 'L', 'manual')).toBe('L')
    expect(applyBrush('D', 'N', 'manual')).toBe('N')
    // Off and Clear both remove the shift for a manual person
    expect(applyBrush('D', 'O', 'manual')).toBeNull()
    expect(applyBrush(null, 'O', 'manual')).toBeNull()
    expect(applyBrush('N', 'clear', 'manual')).toBeNull()
  })

  it('Off versus Clear on a pattern person', () => {
    // Off stores an override so the pattern is hidden that day
    expect(applyBrush(null, 'O', 'pattern')).toBe('O')
    expect(applyBrush('D', 'O', 'pattern')).toBe('O')
    // Clear removes the override so the pattern shows again
    expect(applyBrush('O', 'clear', 'pattern')).toBeNull()
    expect(applyBrush('D', 'clear', 'pattern')).toBeNull()
    expect(applyBrush(null, 'clear', 'pattern')).toBeNull()
    expect(applyBrush(null, 'L', 'pattern')).toBe('L')
  })
})

describe('copyWeek', () => {
  it('copies a week across a month boundary, clearing days the source week lacks', () => {
    const o = new Map<string, Shift>([
      [overrideKey('p1', '2026-01-26'), 'D'],
      [overrideKey('p1', '2026-01-27'), 'D'],
      [overrideKey('p1', '2026-01-29'), 'N'],
      [overrideKey('p1', '2026-02-01'), 'L'],
      [overrideKey('p2', '2026-01-28'), 'D'], // someone else, ignored
    ])
    const out = copyWeek(o, 'p1', '2026-01-26', '2026-02-02')
    expect(out).toEqual([
      { personId: 'p1', date: '2026-02-02', shift: 'D' },
      { personId: 'p1', date: '2026-02-03', shift: 'D' },
      { personId: 'p1', date: '2026-02-04', shift: null },
      { personId: 'p1', date: '2026-02-05', shift: 'N' },
      { personId: 'p1', date: '2026-02-06', shift: null },
      { personId: 'p1', date: '2026-02-07', shift: null },
      { personId: 'p1', date: '2026-02-08', shift: 'L' },
    ])
  })

  it('accepts the plain object form the store keeps', () => {
    const out = copyWeek({ [overrideKey('p1', '2026-12-07')]: 'N' }, 'p1', '2026-12-07', '2026-12-14')
    expect(out[0]).toEqual({ personId: 'p1', date: '2026-12-14', shift: 'N' })
    expect(out.filter((c) => c.shift === null)).toHaveLength(6)
  })
})

describe('paintSummary', () => {
  it('words the count', () => {
    expect(paintSummary(1, 0)).toBe('1 shift added')
    expect(paintSummary(7, 0)).toBe('7 shifts added')
    expect(paintSummary(7, 2)).toBe('7 shifts added, 2 cleared')
  })
})
