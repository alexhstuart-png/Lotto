/**
 * Subscription access rules, mirrored from cal_private.household_active().
 * The database enforces them; this copy drives the UI.
 */

export type SubscriptionStatus =
  | 'trialing' | 'active' | 'past_due' | 'canceled' | 'unpaid' | 'incomplete' | 'incomplete_expired' | 'paused'
  /** set by hand for households that never need to pay; never written by Stripe */
  | 'complimentary'

export interface BillingFields {
  trial_ends_at: string
  subscription_status: SubscriptionStatus | null
  current_period_end: string | null
  billing_owner: string | null
}

export type AccessKind = 'trial' | 'active' | 'grace' | 'locked'

export interface AccessState {
  kind: AccessKind
  /** whole days left in the trial, period or grace window; 0 when locked */
  daysLeft: number
  /** the household may add, edit and delete */
  canWrite: boolean
}

export const GRACE_DAYS = 7
const DAY_MS = 86_400_000

function daysUntil(iso: string, now: Date): number {
  return Math.max(0, Math.ceil((new Date(iso).getTime() - now.getTime()) / DAY_MS))
}

/**
 * - active: a paid or Stripe trialing subscription, or a complimentary household
 * - trial:  no active subscription, inside the 14 day trial
 * - grace:  last payment failed, within 7 days after the period end
 * - locked: none of the above; reads only
 */
export function accessState(h: BillingFields, now: Date = new Date()): AccessState {
  if (h.subscription_status === 'active' || h.subscription_status === 'trialing' || h.subscription_status === 'complimentary') {
    return { kind: 'active', daysLeft: h.current_period_end ? daysUntil(h.current_period_end, now) : 0, canWrite: true }
  }
  if (now.getTime() < new Date(h.trial_ends_at).getTime()) {
    return { kind: 'trial', daysLeft: daysUntil(h.trial_ends_at, now), canWrite: true }
  }
  if (h.subscription_status === 'past_due' && h.current_period_end) {
    const graceEnd = new Date(h.current_period_end).getTime() + GRACE_DAYS * DAY_MS
    if (now.getTime() < graceEnd) {
      return { kind: 'grace', daysLeft: daysUntil(new Date(graceEnd).toISOString(), now), canWrite: true }
    }
  }
  return { kind: 'locked', daysLeft: 0, canWrite: false }
}

export const LOCKED_MESSAGE = 'Subscribe to keep adding to your calendar'

export function isLockedError(message: string): boolean {
  return /row-level security|permission denied|violates row level/i.test(message)
}
