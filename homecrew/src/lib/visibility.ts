/** Plan visibility rules, mirrored from the database policies. */

export type Visibility = 'shared' | 'busy' | 'private'

export const VISIBILITY_LABEL: Record<Visibility, string> = {
  shared: 'Shared',
  busy: 'Busy only',
  private: 'Private',
}

export const VISIBILITY_HINT: Record<Visibility, string> = {
  shared: 'Everyone sees the title and note',
  busy: 'Others see "Busy", the time and whose it is',
  private: 'Only you see it',
}

export interface EventLike {
  id: string
  household_id: string
  person_id: string | null
  date: string
  end_date: string | null
  start_time: string | null
  title: string
  note: string | null
  visibility: Visibility
  owner_id: string | null
  created_at: string
}

export interface VisibleEvent extends EventLike {
  /** true when the viewer only gets "Busy" with no title or note */
  busy: boolean
  /** true when the viewer may edit or delete it */
  editable: boolean
  /** true when the viewer owns it (or it has no owner) */
  mine: boolean
}

/**
 * What a viewer is allowed to see of a plan, or null when nothing at all.
 *  - owner (or a legacy plan with no owner): everything, editable
 *  - shared: everything, editable by anyone in the household
 *  - busy, viewed by someone else: "Busy" with the date, time and person, read only
 *  - private, viewed by someone else: null
 */
export function visibleEvent<T extends EventLike>(event: T, viewerId: string | null): (T & VisibleEvent) | null {
  const mine = event.owner_id === null || (viewerId !== null && event.owner_id === viewerId)
  if (mine || event.visibility === 'shared') {
    return { ...event, busy: false, editable: true, mine }
  }
  if (event.visibility === 'busy') {
    return { ...event, title: 'Busy', note: null, busy: true, editable: false, mine: false }
  }
  return null
}

// Legacy internal key: kept as "swingcal" so the remembered choice survives the rename.
const LAST_CHOICE_KEY = 'swingcal.visibility'

export function isVisibility(x: unknown): x is Visibility {
  return x === 'shared' || x === 'busy' || x === 'private'
}

/** Remember each user's last visibility choice on this device. */
export function rememberVisibility(v: Visibility): void {
  try {
    localStorage.setItem(LAST_CHOICE_KEY, v)
  } catch {
    /* storage unavailable */
  }
}

export function lastVisibility(): Visibility {
  try {
    const v = localStorage.getItem(LAST_CHOICE_KEY)
    return isVisibility(v) ? v : 'shared'
  } catch {
    return 'shared'
  }
}
