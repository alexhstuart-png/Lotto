import { describe, expect, it } from 'vitest'
import { describeSpan, describeTimes, durationLabel, endTimeInvalid } from './duration'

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

describe('durationLabel', () => {
  it('gives hours and minutes, days for trips, nothing otherwise', () => {
    expect(durationLabel({ date: '2027-04-23', start_time: '09:00', end_date: null, end_time: '17:00' })).toBe('8h')
    expect(durationLabel({ date: '2027-04-23', start_time: '17:15', end_date: null, end_time: '18:45' })).toBe('1h 30m')
    expect(durationLabel({ date: '2027-04-23', start_time: '17:15', end_date: null, end_time: '18:00' })).toBe('45m')
    expect(durationLabel({ date: '2027-04-23', start_time: '22:00', end_date: '2027-04-24', end_time: '02:00' })).toBe('4h')
    expect(durationLabel({ date: '2027-04-23', start_time: null, end_date: '2027-04-25', end_time: null })).toBe('3 days')
    expect(durationLabel({ date: '2027-04-23', start_time: '18:00', end_date: null, end_time: null })).toBe('')
    expect(durationLabel({ date: '2027-04-23', start_time: null, end_date: null, end_time: null })).toBe('')
  })
})
