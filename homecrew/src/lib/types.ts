import type { SubscriptionStatus } from './billing'
import type { HouseholdType } from './copy'
import type { Roster, Shift } from './roster'
import type { Visibility } from './visibility'

export interface Household {
  id: string
  name: string
  type: HouseholdType
  invite_code: string
  created_at: string
  /** labels, colours and on/off per shift type; null = defaults (see shiftTypes.ts) */
  shift_types: unknown | null
  /** billing columns, written only by the Stripe webhook */
  trial_ends_at: string
  stripe_customer_id: string | null
  stripe_subscription_id: string | null
  subscription_status: SubscriptionStatus | null
  current_period_end: string | null
  billing_owner: string | null
}

export interface Person {
  id: string
  household_id: string
  user_id: string | null
  name: string
  color: string
  roster: Roster | null
  sort: number
  created_at: string
}

export interface CalEvent {
  id: string
  household_id: string
  /** null = everyone */
  person_id: string | null
  date: string
  end_date: string | null
  /** HH:MM or null */
  start_time: string | null
  /** HH:MM or null; needs a start time, and ends on end_date when that is set */
  end_time: string | null
  title: string
  note: string | null
  visibility: Visibility
  /** null on plans made before ownership existed: shared and editable by anyone */
  owner_id: string | null
  /** show in the countdown strip until the date passes */
  countdown: boolean
  created_at: string
}

export interface DayNote {
  household_id: string
  date: string
  note: string
}

export interface MonthNote {
  household_id: string
  ym: string
  note: string
}

export interface ShiftOverride {
  person_id: string
  household_id: string
  date: string
  shift: Shift
}

export type EventInput = {
  person_id: string | null
  date: string
  end_date: string | null
  start_time: string | null
  end_time: string | null
  title: string
  note: string | null
  visibility: Visibility
  countdown: boolean
}

export interface UserSettings {
  user_id: string
  reminders_on: boolean
  /** HH:MM */
  reminder_time: string
  /** IANA zone */
  timezone: string
  share_gratitude: boolean
  last_notified_date: string | null
  /** YYYY-MM */
  last_month_summary_seen: string | null
  last_year_memory_seen: number | null
  /** null = default for the household type */
  show_whos_home: boolean | null
  /** the automatic "days off in N days" card */
  show_roster_countdown: boolean
}

export type UserSettingsPatch = Partial<Omit<UserSettings, 'user_id'>>

export interface PushSubscriptionRow {
  id: string
  user_id: string
  endpoint: string
  p256dh: string
  auth: string
}
