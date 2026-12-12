import type { Roster, Shift } from './roster'

export interface Household {
  id: string
  name: string
  invite_code: string
  created_at: string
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
  title: string
  note: string | null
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
  title: string
  note: string | null
}
