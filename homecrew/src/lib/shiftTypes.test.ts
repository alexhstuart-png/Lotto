import { describe, expect, it } from 'vitest'
import { compactShiftTypes, DEFAULT_SHIFT_TYPES, enabledShifts, inkFor, isShift, normaliseShiftTypes, shiftCssVars, shiftLetter } from './shiftTypes'

describe('normaliseShiftTypes', () => {
  it('returns the defaults for null, junk or empty input', () => {
    expect(normaliseShiftTypes(null)).toEqual(DEFAULT_SHIFT_TYPES)
    expect(normaliseShiftTypes('nope')).toEqual(DEFAULT_SHIFT_TYPES)
    expect(normaliseShiftTypes({})).toEqual(DEFAULT_SHIFT_TYPES)
  })

  it('keeps valid overrides and fixes bad ones', () => {
    const t = normaliseShiftTypes({ L: { enabled: false }, E: { label: '  Training  ', color: '#FF0000' }, D: { color: 'red', label: '' } })
    expect(t.L).toEqual({ label: 'Leave', color: '#b57ad6', enabled: false })
    expect(t.E).toEqual({ label: 'Training', color: '#ff0000', enabled: true })
    expect(t.D).toEqual(DEFAULT_SHIFT_TYPES.D)
  })

  it('never lets Day, Night or Off be switched off', () => {
    const t = normaliseShiftTypes({ D: { enabled: false }, O: { enabled: false } })
    expect(t.D.enabled).toBe(true)
    expect(t.O.enabled).toBe(true)
  })

  it('clips long labels', () => {
    expect(normaliseShiftTypes({ E: { label: 'A very long label indeed' } }).E.label).toBe('A very long labe')
  })
})

describe('enabledShifts and letters', () => {
  it('lists enabled types in order', () => {
    expect(enabledShifts(DEFAULT_SHIFT_TYPES)).toEqual(['D', 'N', 'O', 'L', 'E'])
    expect(enabledShifts(normaliseShiftTypes({ L: { enabled: false }, E: { enabled: false } }))).toEqual(['D', 'N', 'O'])
  })

  it('uses the first letter of the label on tags', () => {
    expect(shiftLetter(DEFAULT_SHIFT_TYPES, 'L')).toBe('L')
    expect(shiftLetter(normaliseShiftTypes({ E: { label: 'training' } }), 'E')).toBe('T')
  })

  it('recognises shift codes', () => {
    expect(isShift('E')).toBe(true)
    expect(isShift('X')).toBe(false)
  })
})

describe('colours', () => {
  it('picks dark ink on light colours and white on dark ones', () => {
    expect(inkFor('#f2b53a')).not.toBe('#ffffff')
    expect(inkFor('#5566d6')).toBe('#ffffff')
    expect(inkFor('#3a3f4a')).toBe('#ffffff')
  })

  it('emits one colour and one ink variable per type', () => {
    const vars = shiftCssVars(DEFAULT_SHIFT_TYPES)
    expect(vars['--shift-d']).toBe('#f2b53a')
    expect(vars['--shift-e']).toBe('#e0646e')
    expect(Object.keys(vars)).toHaveLength(10)
  })
})

describe('compactShiftTypes', () => {
  it('stores nothing when everything is default', () => {
    expect(compactShiftTypes(DEFAULT_SHIFT_TYPES)).toBeNull()
    expect(compactShiftTypes(normaliseShiftTypes({ L: { enabled: false } }))).not.toBeNull()
  })
})
