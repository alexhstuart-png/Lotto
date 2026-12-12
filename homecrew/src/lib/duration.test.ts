import { describe, expect, it } from 'vitest'
import { applyDuration, describeSpan, describeTimes, durationKeyOf, DURATION_OPTIONS, endTimeInvalid, isTimedDuration } from './duration'

describe('applyDuration', () => {
  it('leaves a plan open ended for an empty or unknown key', () => {
    expect(applyDuration('2027-04-23', '18:00', '')).toEqual({ start_time: '18:00', end_date: null, end_time: null })
    expect(applyDuration('2027-04-23', null, 'nope')).toEqual({ start_time: null, end_date: null, end_time: null })
  })

  it('adds an end time to a timed plan on the same day', () => {
    expect(applyDuration('2027-04-23', '18:00', '2h')).toEqual({ start_time: '18:00', end_date: null, end_time: '20:00' })
    expect(applyDuration('2027-04-23', '09:15', '1h30')).toEqual({ start_time: '09:15', end_date: null, end_time: '10:45' })
  })

  it('starts at 9am when a timed duration has no start time', () => {
    expect(applyDuration('2027-04-23', null, '1h')).toEqual({ start_time: '09:00', end_date: null, end_time: '10:00' })
  })

  it('rolls past midnight onto the next date', () => {
    expect(applyDuration('2027-04-23', '22:00', '4h')).toEqual({ start_time: '22:00', end_date: '2027-04-24', end_time: '02:00' })
    expect(applyDuration('2027-12-31', '23:30', '30m')).toEqual({ start_time: '23:30', end_date: '2028-01-01', end_time: '00:00' })
  })

  it('turns day durations into an end date and keeps the start time', () => {
    expect(applyDuration('2027-04-23', null, '1d')).toEqual({ start_time: null, end_date: null, end_time: null })
    expect(applyDuration('2027-04-23', '18:00', '1d')).toEqual({ start_time: null, end_date: null, end_time: null })
    expect(applyDuration('2027-04-23', null, '3d')).toEqual({ start_time: null, end_date: '2027-04-25', end_time: null })
    expect(applyDuration('2027-04-23', '07:00', '1w')).toEqual({ start_time: '07:00', end_date: '2027-04-29', end_time: null })
    expect(applyDuration('2027-04-30', null, '2d')).toEqual({ start_time: null, end_date: '2027-05-01', end_time: null })
  })

  it('knows which keys are timed', () => {
    expect(isTimedDuration('2h')).toBe(true)
    expect(isTimedDuration('2d')).toBe(false)
    expect(isTimedDuration('')).toBe(false)
  })
})

describe('durationKeyOf', () => {
  it('round trips every option except All day, which is the same as no end', () => {
    for (const o of DURATION_OPTIONS.filter((o) => o.key !== '1d')) {
      const span = applyDuration('2027-04-23', '21:00', o.key)
      expect(durationKeyOf({ date: '2027-04-23', ...span })).toBe(o.key)
    }
  })

  it('is empty for open ended or custom spans', () => {
    expect(durationKeyOf({ date: '2027-04-23', start_time: '18:00', end_date: null, end_time: null })).toBe('')
    expect(durationKeyOf({ date: '2027-04-23', start_time: '18:00', end_date: null, end_time: '18:45' })).toBe('')
    expect(durationKeyOf({ date: '2027-04-23', start_time: null, end_date: '2027-05-10', end_time: null })).toBe('')
  })
})

describe('endTimeInvalid', () => {
  it('rejects an end time without a start, or not after it on the same day', () => {
    expect(endTimeInvalid({ date: '2027-04-23', start_time: null, end_date: null, end_time: '10:00' })).toBe(true)
    expect(endTimeInvalid({ date: '2027-04-23', start_time: '10:00', end_date: null, end_time: '10:00' })).toBe(true)
    expect(endTimeInvalid({ date: '2027-04-23', start_time: '10:00', end_date: null, end_time: '09:00' })).toBe(true)
    expect(endTimeInvalid({ date: '2027-04-23', start_time: '10:00', end_date: null, end_time: '11:00' })).toBe(false)
    expect(endTimeInvalid({ date: '2027-04-23', start_time: '22:00', end_date: '2027-04-24', end_time: '02:00' })).toBe(false)
    expect(endTimeInvalid({ date: '2027-04-23', start_time: '10:00', end_date: null, end_time: null })).toBe(false)
  })
})

describe('describeSpan', () => {
  it('describes each shape of plan', () => {
    expect(describeSpan({ date: '2027-04-23', start_time: null, end_date: null, end_time: null })).toBe('All day')
    expect(describeSpan({ date: '2027-04-23', start_time: '18:00', end_date: null, end_time: null })).toBe('6pm')
    expect(describeSpan({ date: '2027-04-23', start_time: '18:00', end_date: null, end_time: '20:00' })).toBe('6pm to 8pm')
    expect(describeSpan({ date: '2027-04-23', start_time: '22:00', end_date: '2027-04-24', end_time: '02:00' })).toBe('10pm to 2am Sat 24 Apr')
    expect(describeSpan({ date: '2027-04-23', start_time: null, end_date: '2027-04-25', end_time: null })).toBe('Fri 23 Apr to Sun 25 Apr')
  })
})

describe('describeTimes', () => {
  it('gives only the clock part', () => {
    expect(describeTimes({ start_time: null, end_time: null })).toBe('All day')
    expect(describeTimes({ start_time: '07:30', end_time: null })).toBe('7:30am')
    expect(describeTimes({ start_time: '07:30', end_time: '14:30' })).toBe('7:30am to 2:30pm')
  })
})
