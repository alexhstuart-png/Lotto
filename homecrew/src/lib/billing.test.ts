import { describe, expect, it } from 'vitest'
import { accessState, type BillingFields } from './billing'

const now = new Date('2026-12-12T10:00:00Z')
const base: BillingFields = {
  trial_ends_at: '2026-12-26T10:00:00Z',
  subscription_status: null,
  current_period_end: null,
  billing_owner: null,
}

describe('accessState', () => {
  it('trial with days left', () => {
    expect(accessState(base, now)).toEqual({ kind: 'trial', daysLeft: 14, canWrite: true })
    expect(accessState({ ...base, trial_ends_at: '2026-12-12T10:00:01Z' }, now)).toMatchObject({ kind: 'trial', daysLeft: 1 })
  })

  it('trial boundary: locked the instant the trial ends', () => {
    expect(accessState({ ...base, trial_ends_at: '2026-12-12T10:00:00Z' }, now)).toEqual({ kind: 'locked', daysLeft: 0, canWrite: false })
    expect(accessState({ ...base, trial_ends_at: '2026-12-01T00:00:00Z' }, now).kind).toBe('locked')
  })

  it('active and trialing subscriptions can write even after the trial', () => {
    const expired = { ...base, trial_ends_at: '2026-01-01T00:00:00Z' }
    expect(accessState({ ...expired, subscription_status: 'active', current_period_end: '2027-01-12T10:00:00Z' }, now)).toEqual({ kind: 'active', daysLeft: 31, canWrite: true })
    expect(accessState({ ...expired, subscription_status: 'trialing', current_period_end: null }, now)).toMatchObject({ kind: 'active', canWrite: true })
  })

  it('complimentary households are active for good, with no period end', () => {
    const a = accessState({ ...base, trial_ends_at: '2026-01-01T00:00:00Z', subscription_status: 'complimentary', current_period_end: null }, now)
    expect(a).toEqual({ kind: 'active', daysLeft: 0, canWrite: true })
  })

  it('grace: past_due within 7 days of the period end', () => {
    const expired = { ...base, trial_ends_at: '2026-01-01T00:00:00Z', subscription_status: 'past_due' as const }
    expect(accessState({ ...expired, current_period_end: '2026-12-10T10:00:00Z' }, now)).toEqual({ kind: 'grace', daysLeft: 5, canWrite: true })
    // boundary: exactly 7 days after the period end is locked
    expect(accessState({ ...expired, current_period_end: '2026-12-05T10:00:00Z' }, now).kind).toBe('locked')
    expect(accessState({ ...expired, current_period_end: '2026-12-05T10:00:01Z' }, now)).toMatchObject({ kind: 'grace', daysLeft: 1 })
  })

  it('canceled, unpaid or missing subscriptions after the trial are locked', () => {
    const expired = { ...base, trial_ends_at: '2026-01-01T00:00:00Z' }
    for (const status of ['canceled', 'unpaid', 'incomplete', 'incomplete_expired', 'paused', null] as const) {
      expect(accessState({ ...expired, subscription_status: status, current_period_end: '2027-01-01T00:00:00Z' }, now).canWrite).toBe(false)
    }
  })

  it('a still running trial wins over a canceled subscription', () => {
    expect(accessState({ ...base, subscription_status: 'canceled' }, now).kind).toBe('trial')
  })
})
